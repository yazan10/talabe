import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Heart, ShoppingBasket, Trash2, Plus, Store, ArrowRight } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { useAuthStore } from '@/stores/authStore'

type Row = { name:string; address?:string; localityName?:string }
export function QuickList({kind}:{kind:'cart'|'favorites'}) {
  const user=useAuthStore(s=>s.user)
  const [rows,setRows]=useState<Row[]>([])
  const [name,setName]=useState('')
  const key=`talabe_${kind}_${user?.id||'guest'}`
  useEffect(()=>{try{const raw=localStorage.getItem(key);setRows(raw?JSON.parse(raw):[])}catch{setRows([])}},[key])
  const save=(next:Row[])=>{setRows(next);localStorage.setItem(key,JSON.stringify(next))}
  const add=()=>{const value=name.trim();if(!value)return;save([...rows,{name:value}]);setName('')}
  const cart=kind==='cart'
  return <div className="mx-auto max-w-3xl px-4 py-6 pb-28" dir="rtl">
    <div className="mb-6 flex items-center gap-3"><Link to="/dashboard/user" className="rounded-xl border border-surface-200 bg-white p-2"><ArrowRight className="h-5 w-5"/></Link><div><h1 className="text-2xl font-extrabold">{cart?'سلتي':'المفضلة'}</h1><p className="mt-1 text-sm text-surface-500">{cart?'اجمع العناصر التي تريد طلبها':'الأماكن التي حفظتها للرجوع إليها'}</p></div></div>
    {cart&&<form onSubmit={e=>{e.preventDefault();add()}} className="card mb-4 !p-3"><label className="mb-2 block text-sm font-semibold">إضافة عنصر للسلة</label><div className="flex gap-2"><input value={name} onChange={e=>setName(e.target.value)} placeholder="اسم المنتج أو الطلب" className="input-field min-w-0 flex-1"/><Button type="submit" disabled={!name.trim()}><Plus className="h-4 w-4"/>إضافة</Button></div></form>}
    {rows.length===0?<div className="card py-14 text-center"><div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-3xl bg-brand-50 text-brand-500">{cart?<ShoppingBasket className="h-8 w-8"/>:<Heart className="h-8 w-8"/>}</div><h2 className="font-bold">{cart?'سلتك فارغة حالياً':'ما أضفت أماكن للمفضلة بعد'}</h2><p className="mt-2 text-sm text-surface-400">{cart?'أضف العناصر التي تريد جمعها هنا.':'احفظ المحلات من صفحات الأقسام لتظهر هنا.'}</p><Link to="/destination"><Button className="mt-5" variant="secondary"><Store className="h-4 w-4"/>استكشف الأماكن</Button></Link></div>:<div className="space-y-3">{rows.map((row,i)=><div key={i} className="card flex items-center gap-3 !p-4"><div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-brand-50 text-brand-600"><Store/></div><div className="min-w-0 flex-1"><p className="font-bold">{row.name}</p>{(row.address||row.localityName)&&<p className="mt-1 truncate text-xs text-surface-500">{[row.address,row.localityName].filter(Boolean).join(' · ')}</p>}</div><button onClick={()=>save(rows.filter((_,index)=>index!==i))} aria-label="حذف" className="rounded-xl p-2 text-red-500 hover:bg-red-50"><Trash2 className="h-5 w-5"/></button></div>)}</div>}
    <p className="mt-6 text-center text-xs text-surface-400">هذه القائمة محفوظة محلياً على هذا المتصفح.</p>
  </div>
}
