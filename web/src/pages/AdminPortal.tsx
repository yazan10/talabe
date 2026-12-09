import { useCallback, useEffect, useState } from 'react'
import { Activity, Bell, CheckCircle2, ChevronLeft, ClipboardList, Globe2, LayoutDashboard, LogOut, Search, ShieldCheck, Truck, Users, Wallet, XCircle } from 'lucide-react'

type Admin = { id: string; name: string; email: string; role: string }
type Section = 'overview' | 'users' | 'drivers' | 'orders' | 'announcements' | 'website' | 'audit'

async function api<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch('/api/' + path, {
    credentials: 'same-origin',
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init.headers || {}) },
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error || 'تعذر تنفيذ الطلب')
  return data as T
}

const nav: { id: Section; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: 'نظرة عامة', icon: LayoutDashboard },
  { id: 'users', label: 'المستخدمون', icon: Users },
  { id: 'drivers', label: 'السائقون', icon: Truck },
  { id: 'orders', label: 'الطلبات', icon: ClipboardList },
  { id: 'announcements', label: 'الإشعارات والإعلانات', icon: Bell },
  { id: 'website', label: 'إدارة الموقع', icon: Globe2 },
  { id: 'audit', label: 'سجل الإدارة', icon: Activity },
]

export function AdminPortal() {
  const [admin, setAdmin] = useState<Admin | null>(null)
  const [checking, setChecking] = useState(true)
  const [section, setSection] = useState<Section>('overview')
  const [data, setData] = useState<any>(null)
  const [query, setQuery] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [passwordChange, setPasswordChange] = useState(false)
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [announcement, setAnnouncement] = useState({ title: '', body: '', audience: 'all', isPublished: true })
  const [setting, setSetting] = useState({ key: 'homepage.notice', value: '{ "enabled": true, "text": "مرحباً بكم في طلبي" }' })

  const load = useCallback(async (target: Section = section, search = query) => {
    const paths: Record<Section, string> = {
      overview: 'admin/overview',
      users: 'admin/users?q=' + encodeURIComponent(search),
      drivers: 'admin/users?role=driver&q=' + encodeURIComponent(search),
      orders: 'admin/orders',
      announcements: 'admin/announcements',
      website: 'admin/site-settings',
      audit: 'admin/audit',
    }
    const result = await api(paths[target])
    setData(result)
  }, [section, query])

  useEffect(() => {
    let alive = true
    api<{ admin: Admin }>('admin/auth/me').then(result => {
      if (alive) { setAdmin(result.admin); setChecking(false) }
    }).catch(() => { if (alive) setChecking(false) })
    return () => { alive = false }
  }, [])

  useEffect(() => {
    if (!admin) return
    load(section).catch(error => setNotice(error.message))
  }, [admin, section, load])

  async function login(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true); setNotice('')
    try {
      const result = await api<{ admin: Admin }>('admin/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) })
      setAdmin(result.admin); setPassword(''); setSection('overview')
    } catch (error) { setNotice(error instanceof Error ? error.message : 'تعذر تسجيل الدخول') }
    finally { setBusy(false) }
  }


  async function changePassword(event: React.FormEvent) {
    event.preventDefault(); setBusy(true)
    try {
      await api('admin/auth/password', { method: 'PATCH', body: JSON.stringify({ currentPassword, newPassword }) })
      setCurrentPassword(''); setNewPassword(''); setPasswordChange(false)
      setNotice('تم تغيير كلمة المرور وإبطال الجلسات الأخرى')
    } catch (error) { setNotice(error instanceof Error ? error.message : 'تعذر تغيير كلمة المرور') }
    finally { setBusy(false) }
  }

  async function logout() {
    await api('admin/auth/logout', { method: 'POST', body: '{}' }).catch(() => undefined)
    setAdmin(null); setData(null)
  }

  async function updateUser(id: string, active: boolean) {
    try { await api('admin/users/' + id + '/active', { method: 'PATCH', body: JSON.stringify({ active }) }); await load() }
    catch (error) { setNotice(error instanceof Error ? error.message : 'تعذر تحديث الحساب') }
  }

  async function verifyDriver(id: string, verified: boolean) {
    try { await api('admin/drivers/' + id + '/verify', { method: 'PATCH', body: JSON.stringify({ verified }) }); await load() }
    catch (error) { setNotice(error instanceof Error ? error.message : 'تعذر تحديث التوثيق') }
  }

  async function updateOrderStatus(id: string, status: string) {
    try { await api('admin/orders/' + id + '/status', { method: 'PATCH', body: JSON.stringify({ status }) }); await load(); setNotice('تم تحديث حالة الطلب وإرسال إشعار داخل التطبيق') }
    catch (error) { setNotice(error instanceof Error ? error.message : 'تعذر تحديث الطلب') }
  }

  async function createAnnouncement(event: React.FormEvent) {
    event.preventDefault(); setBusy(true)
    try {
      await api('admin/announcements', { method: 'POST', body: JSON.stringify(announcement) })
      setAnnouncement({ title: '', body: '', audience: 'all', isPublished: true }); await load()
      setNotice('تم حفظ الإعلان')
    } catch (error) { setNotice(error instanceof Error ? error.message : 'تعذر حفظ الإعلان') }
    finally { setBusy(false) }
  }

  async function saveSetting(event: React.FormEvent) {
    event.preventDefault(); setBusy(true)
    try {
      const value = JSON.parse(setting.value)
      await api('admin/site-settings', { method: 'PATCH', body: JSON.stringify({ key: setting.key, value }) })
      await load(); setNotice('تم حفظ إعداد الموقع')
    } catch (error) { setNotice(error instanceof Error ? error.message : 'تأكد من صحة JSON') }
    finally { setBusy(false) }
  }

  if (checking) return <div className="min-h-screen grid place-items-center bg-[#100b14] text-white">جارٍ التحقق من جلسة الإدارة…</div>

  if (!admin) return (
    <main dir="rtl" className="min-h-screen bg-[#100b14] px-4 py-10 text-white flex items-center justify-center">
      <div className="w-full max-w-md rounded-[28px] border border-white/10 bg-[#1c1421] p-7 shadow-2xl">
        <div className="mb-8 flex items-center gap-3">
          <div className="grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-orange-400 to-orange-600 text-2xl font-black">ط</div>
          <div><p className="text-2xl font-black">إدارة طلبي</p><p className="text-sm text-white/50">مركز التحكم الآمن</p></div>
        </div>
        <h1 className="mb-2 text-xl font-bold">تسجيل دخول الإدارة</h1>
        <p className="mb-6 text-sm text-white/50">استخدم حساب الإدارة المصرّح له فقط.</p>
        <form onSubmit={login} className="space-y-4">
          <label className="block text-sm font-semibold">البريد الإلكتروني<input required type="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} className="mt-2 h-12 w-full rounded-xl border border-white/10 bg-black/20 px-4 outline-none focus:border-orange-400" /></label>
          <label className="block text-sm font-semibold">كلمة المرور<input required type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} className="mt-2 h-12 w-full rounded-xl border border-white/10 bg-black/20 px-4 outline-none focus:border-orange-400" /></label>
          {notice && <p role="alert" className="rounded-xl bg-red-500/10 p-3 text-sm text-red-300">{notice}</p>}
          <button disabled={busy} className="h-12 w-full rounded-xl bg-orange-500 font-bold text-white transition hover:bg-orange-400 disabled:opacity-50">{busy ? 'جارٍ الدخول…' : 'دخول لوحة الإدارة'}</button>
        </form>
        <p className="mt-6 text-center text-xs text-white/30">جلسة مشفّرة • صلاحيات خادم • طلبي © 2026</p>
      </div>
    </main>
  )

  const title = nav.find(item => item.id === section)?.label || 'نظرة عامة'
  const Stat = ({ label, value, icon: Icon, tint }: any) => <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-5"><div className="mb-4 flex items-center justify-between"><span className="text-sm text-white/55">{label}</span><span className={'rounded-xl p-2 ' + tint}><Icon size={19} /></span></div><strong className="text-3xl font-black tabular-nums">{value ?? '—'}</strong></div>

  return (
    <div dir="rtl" className="min-h-screen bg-[#100b14] text-white">
      <aside className="fixed inset-y-0 right-0 z-20 hidden w-64 border-l border-white/10 bg-[#17101c] p-5 lg:block">
        <div className="mb-10 flex items-center gap-3"><div className="grid h-11 w-11 place-items-center rounded-2xl bg-orange-500 text-xl font-black">ط</div><div><p className="font-black">طلبي</p><p className="text-xs text-white/40">لوحة التحكم</p></div></div>
        <nav className="space-y-1">{nav.map(item => <button key={item.id} onClick={() => { setSection(item.id); setNotice('') }} className={'flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-right text-sm font-semibold transition ' + (section === item.id ? 'bg-orange-500 text-white' : 'text-white/60 hover:bg-white/5 hover:text-white')}><item.icon size={18} />{item.label}</button>)}</nav>
        <div className="absolute bottom-5 right-5 left-5 rounded-2xl bg-white/[0.04] p-4"><p className="font-bold">{admin.name}</p><p className="mt-1 truncate text-xs text-white/40">{admin.email}</p><button onClick={() => setPasswordChange(true)} className="mt-4 flex items-center gap-2 text-sm text-orange-200"><ShieldCheck size={16} /> تغيير كلمة المرور</button><button onClick={logout} className="mt-3 flex items-center gap-2 text-sm text-red-300"><LogOut size={16} /> تسجيل الخروج</button></div>
      </aside>
      <div className="lg:mr-64">
        <header className="sticky top-0 z-10 flex min-h-20 items-center justify-between border-b border-white/10 bg-[#100b14]/90 px-4 backdrop-blur-xl md:px-8">
          <div><p className="text-xs text-white/40">مركز إدارة المنصة</p><h1 className="text-xl font-black">{title}</h1></div>
          <div className="flex items-center gap-2"><button onClick={() => setPasswordChange(true)} className="rounded-xl border border-white/10 px-3 py-2 text-xs font-semibold text-orange-200 hover:bg-white/5">تغيير كلمة المرور</button><span className="hidden rounded-full border border-emerald-400/20 bg-emerald-400/10 px-3 py-2 text-xs text-emerald-300 sm:inline-flex"><ShieldCheck size={14} className="ml-2" /> مشرف رئيسي</span><button onClick={logout} className="rounded-xl border border-white/10 p-3 text-white/60 hover:text-white lg:hidden" aria-label="تسجيل الخروج"><LogOut size={18} /></button></div>
        </header>
        <main className="p-4 md:p-8">
          {notice && <div className="mb-5 flex items-center justify-between rounded-xl border border-orange-400/20 bg-orange-400/10 p-3 text-sm text-orange-100"><span>{notice}</span><button onClick={() => setNotice('')} aria-label="إغلاق"><XCircle size={17} /></button></div>}
          {section === 'overview' && <><div className="mb-7"><h2 className="text-2xl font-black">أهلاً، {admin.name}</h2><p className="mt-1 text-sm text-white/45">ملخص مباشر لحالة تطبيق طلبي وموقعه.</p></div><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><Stat label="إجمالي المستخدمين" value={data?.users?.total} icon={Users} tint="bg-sky-400/10 text-sky-300" /><Stat label="السائقون المتصلون" value={data?.drivers?.online} icon={Truck} tint="bg-orange-400/10 text-orange-300" /><Stat label="كل الطلبات" value={data?.orders?.total} icon={ClipboardList} tint="bg-violet-400/10 text-violet-300" /><Stat label="طلبات اليوم" value={data?.today?.total} icon={Activity} tint="bg-emerald-400/10 text-emerald-300" /></div><div className="mt-5 grid gap-4 md:grid-cols-2"><div className="rounded-2xl border border-white/10 bg-white/[0.04] p-5"><h3 className="mb-4 font-bold">حالة الحسابات</h3><p className="flex justify-between border-b border-white/5 py-3 text-sm"><span className="text-white/50">حسابات نشطة</span><b>{data?.users?.active ?? '—'}</b></p><p className="flex justify-between py-3 text-sm"><span className="text-white/50">سائقون موثقون</span><b>{data?.drivers?.verified ?? '—'}</b></p></div><div className="rounded-2xl border border-white/10 bg-white/[0.04] p-5"><h3 className="mb-4 font-bold">حالة الطلبات</h3><p className="flex justify-between border-b border-white/5 py-3 text-sm"><span className="text-white/50">بانتظار التنفيذ</span><b>{data?.orders?.pending ?? '—'}</b></p><p className="flex justify-between py-3 text-sm"><span className="text-white/50">تم التوصيل</span><b>{data?.orders?.delivered ?? '—'}</b></p></div></div></>}
          {(section === 'users' || section === 'drivers') && <><div className="mb-5 flex flex-col gap-3 sm:flex-row"><div className="relative flex-1"><Search size={17} className="absolute right-4 top-3.5 text-white/30" /><input value={query} onChange={e => setQuery(e.target.value)} onKeyDown={e => e.key === 'Enter' && load(section, query)} placeholder="ابحث بالاسم أو البريد أو الهاتف" className="h-12 w-full rounded-xl border border-white/10 bg-white/[0.04] pr-11 pl-4 outline-none focus:border-orange-400" /></div><button onClick={() => load(section, query)} className="rounded-xl bg-orange-500 px-5 font-bold">بحث</button></div><div className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03]"><div className="overflow-x-auto"><table className="w-full min-w-[760px] text-right text-sm"><thead className="bg-white/[0.04] text-white/50"><tr>{['الاسم','البريد / الهاتف','النوع','الحالة',...(section === 'drivers' ? ['التوثيق'] : []),'إجراء'].map(x => <th key={x} className="p-4 font-semibold">{x}</th>)}</tr></thead><tbody>{(data?.users || []).map((u: any) => <tr key={u.id} className="border-t border-white/5"><td className="p-4 font-bold">{u.name}</td><td className="p-4 text-white/55">{u.email || u.phone || '—'}</td><td className="p-4">{u.role}</td><td className="p-4">{u.is_active ? <span className="text-emerald-300">نشط</span> : <span className="text-red-300">موقوف</span>}</td>{section === 'drivers' && <td className="p-4"><button onClick={() => verifyDriver(u.id, !u.license_verified)} className="rounded-lg border border-white/10 px-3 py-2">{u.license_verified ? 'إلغاء التوثيق' : 'توثيق السائق'}</button></td>}<td className="p-4"><button onClick={() => updateUser(u.id, !u.is_active)} className="rounded-lg border border-white/10 px-3 py-2">{u.is_active ? 'إيقاف الحساب' : 'تفعيل الحساب'}</button></td></tr>)}{!data?.users?.length && <tr><td colSpan={6} className="p-8 text-center text-white/40">لا توجد نتائج.</td></tr>}</tbody></table></div></div></>}
          {section === 'orders' && <div className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03]"><div className="overflow-x-auto"><table className="w-full min-w-[700px] text-right text-sm"><thead className="bg-white/[0.04] text-white/50"><tr>{['رقم الطلب','العميل','السائق','الحالة','الإجمالي','التاريخ'].map(x => <th key={x} className="p-4">{x}</th>)}</tr></thead><tbody>{(data?.orders || []).map((o: any) => <tr key={o.id} className="border-t border-white/5"><td className="p-4 font-mono text-xs">{o.id.slice(0, 8)}</td><td className="p-4">{o.customer_name}</td><td className="p-4">{o.driver_name || 'غير معيّن'}</td><td className="p-4"><select value={o.status} onChange={e => updateOrderStatus(o.id, e.target.value)} className="rounded-lg border border-white/10 bg-[#211827] px-2 py-2 text-xs"><option value="pending">pending</option><option value="accepted">accepted</option><option value="picked_up">picked_up</option><option value="on_the_way">on_the_way</option><option value="delivered">delivered</option><option value="cancelled">cancelled</option></select></td><td className="p-4">{o.total_amount ?? '—'} ₪</td><td className="p-4">{new Date(o.created_at).toLocaleDateString('ar')}</td></tr>)}</tbody></table></div></div>}
          {section === 'announcements' && <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]"><form onSubmit={createAnnouncement} className="space-y-4 rounded-2xl border border-white/10 bg-white/[0.03] p-5"><h2 className="text-lg font-bold">إنشاء إعلان جديد</h2><label className="block text-sm">عنوان الإعلان<input required value={announcement.title} onChange={e => setAnnouncement({ ...announcement, title: e.target.value })} className="mt-2 h-11 w-full rounded-xl border border-white/10 bg-black/20 px-3" /></label><label className="block text-sm">نص الإعلان<textarea required rows={4} value={announcement.body} onChange={e => setAnnouncement({ ...announcement, body: e.target.value })} className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 p-3" /></label><label className="block text-sm">الجمهور<select value={announcement.audience} onChange={e => setAnnouncement({ ...announcement, audience: e.target.value })} className="mt-2 h-11 w-full rounded-xl border border-white/10 bg-[#211827] px-3"><option value="all">الجميع</option><option value="customers">العملاء</option><option value="drivers">السائقون</option><option value="companies">الشركات</option></select></label><button disabled={busy} className="h-11 rounded-xl bg-orange-500 px-5 font-bold">حفظ الإعلان</button></form><div className="space-y-3">{(data?.announcements || []).map((a: any) => <div key={a.id} className="rounded-2xl border border-white/10 bg-white/[0.03] p-4"><div className="flex justify-between gap-3"><b>{a.title}</b><span className="text-xs text-white/40">{a.is_published ? 'منشور' : 'مسودة'}</span></div><p className="mt-2 text-sm text-white/55">{a.body}</p></div>)}</div></div>}
          {section === 'website' && <div className="grid gap-5 lg:grid-cols-2"><form onSubmit={saveSetting} className="space-y-4 rounded-2xl border border-white/10 bg-white/[0.03] p-5"><h2 className="text-lg font-bold">إعدادات ومحتوى الموقع</h2><p className="text-sm text-white/45">احفظ إعدادات الموقع كقيم JSON قابلة للقراءة من واجهة الموقع العامة.</p><label className="block text-sm">مفتاح الإعداد<input value={setting.key} onChange={e => setSetting({ ...setting, key: e.target.value })} className="mt-2 h-11 w-full rounded-xl border border-white/10 bg-black/20 px-3" /></label><label className="block text-sm">القيمة (JSON)<textarea rows={7} value={setting.value} onChange={e => setSetting({ ...setting, value: e.target.value })} className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 p-3 font-mono text-xs" /></label><button disabled={busy} className="h-11 rounded-xl bg-orange-500 px-5 font-bold">حفظ الإعداد</button></form><div className="space-y-3">{(data?.settings || []).map((s: any) => <div key={s.key} className="rounded-xl border border-white/10 bg-white/[0.03] p-4"><b className="text-sm">{s.key}</b><pre className="mt-2 overflow-auto text-xs text-white/50">{JSON.stringify(s.value, null, 2)}</pre></div>)}</div></div>}
          {section === 'audit' && <div className="space-y-3">{(data?.logs || []).map((log: any) => <div key={log.id} className="flex flex-col justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-4 sm:flex-row"><div><b>{log.action}</b><p className="mt-1 text-xs text-white/45">{log.admin_name || 'مشرف'} · {log.target_type || '—'} · {log.target_id || '—'}</p></div><time className="text-xs text-white/40">{new Date(log.created_at).toLocaleString('ar')}</time></div>)}</div>}
          <div className="mt-10 border-t border-white/10 pt-5 text-center text-xs text-white/25">طلبي © 2026 — لوحة الإدارة محمية بجلسة خادم مستقلة</div>
        </main>
        <nav className="fixed inset-x-0 bottom-0 z-20 flex justify-around border-t border-white/10 bg-[#17101c]/95 px-1 py-2 backdrop-blur-xl lg:hidden">{nav.map(item => <button key={item.id} onClick={() => setSection(item.id)} aria-label={item.label} className={'flex min-w-0 flex-col items-center gap-1 rounded-lg px-2 py-1 text-[10px] ' + (section === item.id ? 'text-orange-300' : 'text-white/45')}><item.icon size={18} /><span className="max-w-14 truncate">{item.label}</span></button>)}</nav>
      </div>
      
      {passwordChange && <div className="fixed inset-0 z-40 grid place-items-center bg-black/70 p-4"><form onSubmit={changePassword} className="w-full max-w-md space-y-4 rounded-2xl border border-white/10 bg-[#211827] p-6 shadow-2xl"><div className="flex items-center justify-between"><h2 className="text-lg font-black">تغيير كلمة مرور الإدارة</h2><button type="button" onClick={() => setPasswordChange(false)} aria-label="إغلاق"><XCircle /></button></div><label className="block text-sm">كلمة المرور الحالية<input required type="password" value={currentPassword} onChange={e => setCurrentPassword(e.target.value)} className="mt-2 h-11 w-full rounded-xl border border-white/10 bg-black/20 px-3" /></label><label className="block text-sm">كلمة المرور الجديدة (12 حرفاً على الأقل)<input required minLength={12} type="password" value={newPassword} onChange={e => setNewPassword(e.target.value)} className="mt-2 h-11 w-full rounded-xl border border-white/10 bg-black/20 px-3" /></label><div className="flex gap-2"><button disabled={busy} className="h-11 flex-1 rounded-xl bg-orange-500 font-bold">حفظ</button><button type="button" onClick={() => setPasswordChange(false)} className="h-11 rounded-xl border border-white/10 px-4">إلغاء</button></div></form></div>}

    </div>
  )
}
