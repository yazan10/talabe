import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, MessageCircle, Send, Truck, RefreshCw } from 'lucide-react'
import { useAuthStore } from '@/stores/authStore'

type Conversation = { orderId: string; status: string; address: string; otherName: string; lastMessage?: string | null }
type Message = { id: string; senderId: string; body: string; createdAt: string }
const statusLabel: Record<string,string> = { pending:'قيد الانتظار', accepted:'تم القبول', picked_up:'تم استلام الطلب', on_the_way:'قيد التوصيل', delivered:'تم التوصيل' }

export function Chat() {
  const user = useAuthStore(s => s.user)
  const [conversations,setConversations] = useState<Conversation[]>([])
  const [selected,setSelected] = useState<Conversation|null>(null)
  const [messages,setMessages] = useState<Message[]>([])
  const [draft,setDraft] = useState('')
  const [loading,setLoading] = useState(true)
  const [sending,setSending] = useState(false)
  const [error,setError] = useState('')
  const endRef = useRef<HTMLDivElement>(null)

  const loadConversations = useCallback(async () => {
    try {
      const r = await fetch('/api/chat/conversations',{credentials:'include'})
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || 'تعذر تحميل المحادثات')
      setConversations(d.conversations || [])
      setError('')
    } catch(e) { setError(e instanceof Error ? e.message : 'تعذر تحميل المحادثات') }
    finally { setLoading(false) }
  },[])
  const loadMessages = useCallback(async (orderId:string) => {
    try {
      const r = await fetch(`/api/chat/${orderId}/messages`,{credentials:'include'})
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || 'تعذر تحميل الرسائل')
      setMessages(d.messages || [])
    } catch(e) { setError(e instanceof Error ? e.message : 'تعذر تحميل الرسائل') }
  },[])
  useEffect(()=>{ void loadConversations(); const t=window.setInterval(()=>void loadConversations(),12000); return ()=>window.clearInterval(t) },[loadConversations])
  useEffect(()=>{ if(!selected)return; void loadMessages(selected.orderId); const t=window.setInterval(()=>void loadMessages(selected.orderId),4000); return ()=>window.clearInterval(t) },[selected,loadMessages])
  useEffect(()=>{ endRef.current?.scrollIntoView({behavior:'smooth'}) },[messages])
  const send = async () => {
    const message=draft.trim()
    if(!message || !selected || sending)return
    setSending(true); setError('')
    try {
      const r=await fetch(`/api/chat/${selected.orderId}/messages`,{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify({message})})
      const d=await r.json()
      if(!r.ok)throw new Error(d.error||'تعذر إرسال الرسالة')
      setDraft('')
      await loadMessages(selected.orderId)
      await loadConversations()
    } catch(e) { setError(e instanceof Error?e.message:'تعذر إرسال الرسالة') }
    finally { setSending(false) }
  }

  return <div className="mx-auto max-w-6xl px-4 py-6 pb-28" dir="rtl">
    <div className="mb-5 flex items-center justify-between"><div><h1 className="text-2xl font-extrabold">الدردشة</h1><p className="mt-1 text-sm text-surface-500">تواصل مع سائق طلبك مباشرة</p></div><button onClick={()=>void loadConversations()} className="rounded-xl border border-surface-200 bg-white p-3 text-surface-600"><RefreshCw className="h-4 w-4"/></button></div>
    {error && <div className="mb-4 rounded-xl bg-red-50 p-3 text-sm text-red-600">{error}</div>}
    <div className="grid min-h-[62vh] gap-4 md:grid-cols-[320px_1fr]">
      <section className={`card !p-3 ${selected?'hidden md:block':''}`}>
        <h2 className="mb-3 px-2 font-bold">محادثات الطلبات</h2>
        {loading ? <p className="p-6 text-center text-sm text-surface-400">جارٍ التحميل...</p> : conversations.length===0 ? <div className="px-3 py-10 text-center"><MessageCircle className="mx-auto mb-3 h-10 w-10 text-surface-300"/><p className="font-semibold">ما عندك محادثات حالياً</p><p className="mt-2 text-xs leading-6 text-surface-400">بتظهر المحادثة هون بعد تعيين سائق لطلبك.</p><Link to="/orders" className="mt-4 inline-block text-sm font-bold text-brand-600">عرض طلباتي</Link></div> : <div className="space-y-1">{conversations.map(c=><button key={c.orderId} onClick={()=>{setSelected(c);setMessages([])}} className={`flex w-full items-center gap-3 rounded-2xl p-3 text-right transition ${selected?.orderId===c.orderId?'bg-brand-50':'hover:bg-surface-50'}`}><div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-brand-100 text-brand-600"><Truck/></div><div className="min-w-0 flex-1"><div className="font-bold">{c.otherName||'السائق'}</div><div className="truncate text-xs text-surface-500">{c.lastMessage||c.address||'محادثة الطلب'}</div><div className="mt-1 text-[11px] text-brand-600">طلب • {statusLabel[c.status]||c.status}</div></div></button>)}</div>}
      </section>
      <section className={`card flex min-h-[62vh] flex-col !p-0 ${!selected?'hidden md:flex':''}`}>
        {selected ? <>
          <div className="flex items-center gap-3 border-b border-surface-100 p-4"><button onClick={()=>setSelected(null)} className="rounded-xl p-2 hover:bg-surface-100 md:hidden"><ArrowRight/></button><div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-100 text-brand-600"><Truck/></div><div className="min-w-0"><h2 className="font-bold">{selected.otherName||'السائق'}</h2><p className="truncate text-xs text-surface-500">طلب #{selected.orderId.slice(0,8)} · {selected.address}</p></div></div>
          <div className="flex-1 space-y-3 overflow-y-auto bg-surface-50/70 p-4">{messages.length===0?<p className="py-12 text-center text-sm text-surface-400">ابدأ المحادثة مع السائق</p>:messages.map(m=>{const mine=m.senderId===user?.id;return <div key={m.id} className={`flex ${mine?'justify-start':'justify-end'}`}><div className={`max-w-[82%] rounded-2xl px-4 py-3 text-sm shadow-sm ${mine?'rounded-tr-md bg-brand-500 text-white':'rounded-tl-md border border-surface-100 bg-white text-surface-800'}`}><p className="whitespace-pre-wrap break-words">{m.body}</p><p className={`mt-1 text-[10px] ${mine?'text-white/70':'text-surface-400'}`}>{new Date(m.createdAt).toLocaleTimeString('ar-PS',{hour:'2-digit',minute:'2-digit'})}</p></div></div>})}<div ref={endRef}/></div>
          <form onSubmit={e=>{e.preventDefault();void send()}} className="flex gap-2 border-t border-surface-100 p-3"><input value={draft} onChange={e=>setDraft(e.target.value)} maxLength={2000} placeholder="اكتب رسالتك..." className="input-field min-w-0 flex-1 !rounded-full !py-3"/><button disabled={!draft.trim()||sending} className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-brand-500 text-white shadow-brand disabled:opacity-50"><Send className="h-5 w-5"/></button></form>
        </> : <div className="flex flex-1 flex-col items-center justify-center p-8 text-center"><MessageCircle className="mb-4 h-14 w-14 text-surface-200"/><h2 className="font-bold">محادثاتك مع الدلفري</h2><p className="mt-2 max-w-sm text-sm leading-6 text-surface-400">اختر محادثة من القائمة، أو ستظهر لك تلقائياً عند تعيين سائق لأحد طلباتك.</p></div>}
      </section>
    </div>
  </div>
}
