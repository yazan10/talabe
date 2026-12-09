import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { useAuthStore } from '@/stores/authStore'
import type { UserRole, VehicleType, User } from '@/types'
import { VEHICLE_TYPES } from '@/types'
import { User as UserIcon, Phone, Mail, Lock, Building2, Truck, Upload, Camera, MapPin } from 'lucide-react'
import { clsx } from 'clsx'
import { readJsonResponse } from '@/lib/apiResponse'

type LocationOption = { id: string; name: string; nameEn?: string }
type RegisterResponse = { user?: User; error?: string }

const roles: { id: UserRole; label: string; icon: React.ReactNode; desc: string }[] = [
  { id: 'user', label: 'عميل', icon: <UserIcon className="h-5 w-5" />, desc: 'اطلب من المتاجر بسهولة' },
  { id: 'driver', label: 'سائق', icon: <Truck className="h-5 w-5" />, desc: 'استقبل طلبات التوصيل' },
  { id: 'company', label: 'متجر / شركة', icon: <Building2 className="h-5 w-5" />, desc: 'أدر نشاطك وطلباتك' },
]

const companyTypes = [
  { id: 'restaurant', label: 'مطعم' },
  { id: 'supermarket', label: 'سوبرماركت' },
  { id: 'shop', label: 'متجر' },
  { id: 'car_dealership', label: 'معرض سيارات' },
  { id: 'other', label: 'نشاط آخر' },
]

export function Register() {
  const [searchParams] = useSearchParams()
  const requestedRole = searchParams.get('role')
  const initialRole: UserRole = requestedRole === 'driver' || requestedRole === 'company' ? requestedRole : 'user'

  const [role, setRole] = useState<UserRole>(initialRole)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [governorateId, setGovernorateId] = useState('')
  const [localityId, setLocalityId] = useState('')
  const [governorates, setGovernorates] = useState<LocationOption[]>([])
  const [localities, setLocalities] = useState<LocationOption[]>([])
  const [locationsLoading, setLocationsLoading] = useState(true)
  const [localitiesLoading, setLocalitiesLoading] = useState(false)
  const [vehicleType, setVehicleType] = useState<VehicleType | null>(null)
  const [licensePreview, setLicensePreview] = useState<string | null>(null)
  const [companyType, setCompanyType] = useState('restaurant')
  const [address, setAddress] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const login = useAuthStore((s) => s.login)
  const navigate = useNavigate()

  useEffect(() => {
    let active = true
    fetch('/api/locations/governorates?countryCode=PS')
      .then(async (response) => {
        const data = await readJsonResponse<{ governorates?: LocationOption[]; error?: string }>(response)
        if (!response.ok) throw new Error(data.error || 'تعذر تحميل المحافظات')
        if (active) setGovernorates(data.governorates || [])
      })
      .catch((err) => { if (active) setError(err instanceof Error ? err.message : 'تعذر تحميل المحافظات') })
      .finally(() => { if (active) setLocationsLoading(false) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!governorateId) { setLocalities([]); setLocalityId(''); return }
    let active = true
    setLocalitiesLoading(true)
    setLocalityId('')
    fetch(`/api/locations/localities?countryCode=PS&governorateId=${encodeURIComponent(governorateId)}`)
      .then(async (response) => {
        const data = await readJsonResponse<{ localities?: LocationOption[]; error?: string }>(response)
        if (!response.ok) throw new Error(data.error || 'تعذر تحميل المدن والبلدات')
        if (active) setLocalities(data.localities || [])
      })
      .catch((err) => { if (active) setError(err instanceof Error ? err.message : 'تعذر تحميل المدن والبلدات') })
      .finally(() => { if (active) setLocalitiesLoading(false) })
    return () => { active = false }
  }, [governorateId])

  const handleLicenseChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > 5 * 1024 * 1024) { setError('حجم صورة الرخصة يجب ألا يتجاوز 5 ميغابايت'); e.target.value = ''; return }
    if (!file.type.startsWith('image/')) { setError('يرجى اختيار صورة صالحة'); e.target.value = ''; return }
    setError('')
    const reader = new FileReader()
    reader.onload = () => setLicensePreview(reader.result as string)
    reader.onerror = () => setError('تعذرت قراءة الصورة، حاول مرة أخرى')
    reader.readAsDataURL(file)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!email.trim() && !phone.trim()) { setError('أدخل البريد الإلكتروني أو رقم الجوال على الأقل'); return }
    if (password.length < 8) { setError('كلمة المرور يجب أن تتكون من 8 أحرف على الأقل'); return }
    if (!governorateId || !localityId) { setError('اختر المحافظة والمدينة أو البلدة'); return }
    if (role === 'driver' && (!vehicleType || !licensePreview)) { setError('اختر نوع المركبة وارفع صورة رخصة القيادة'); return }

    setLoading(true)
    setError('')
    try {
      const response = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          name: name.trim(), email: email.trim().toLowerCase() || null, phone: phone.trim() || null,
          password, role, countryCode: 'PS', governorateId, localityId,
          vehicleType, licenseImageUrl: licensePreview,
          companyType: role === 'company' ? companyType : undefined,
          address: role === 'company' ? address.trim() : undefined,
        }),
      })
      const data = await readJsonResponse<RegisterResponse>(response)
      if (!response.ok) throw new Error(data.error || 'تعذر إنشاء الحساب')
      if (!data.user) throw new Error('تم الاتصال بالخادم لكن بيانات الحساب غير مكتملة.')
      login(data.user)
      navigate(`/dashboard/${data.user.role}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إنشاء الحساب')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex min-h-[calc(100vh-4rem)] items-center justify-center px-4 py-10">
      <div className="w-full max-w-xl">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-500 text-2xl font-bold text-white shadow-brand">ط</div>
          <h1 className="text-2xl font-bold text-surface-900">إنشاء حساب جديد</h1>
          <p className="mt-2 text-surface-500">أنشئ حسابك على طلبي بخطوات بسيطة</p>
        </div>

        <div className="mb-6 grid grid-cols-3 gap-2 sm:gap-3">
          {roles.map((item) => (
            <button key={item.id} type="button" aria-pressed={role === item.id} onClick={() => setRole(item.id)}
              className={clsx('flex min-h-28 flex-col items-center justify-center gap-2 rounded-2xl border-2 p-3 text-center transition-all', role === item.id ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-surface-200 bg-white text-surface-600 hover:border-brand-200')}>
              {item.icon}<span className="text-sm font-bold">{item.label}</span><span className="text-[11px] leading-tight opacity-80">{item.desc}</span>
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="card space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label={role === 'company' ? 'اسم المتجر أو الشركة' : 'الاسم الكامل'} placeholder={role === 'company' ? 'اسم نشاطك التجاري' : 'الاسم كما تحب أن يظهر'} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required />
            <Input label="البريد الإلكتروني" type="email" placeholder="name@example.com" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" icon={<Mail className="h-4 w-4" />} />
          </div>
          <Input label="رقم الجوال (اختياري إذا أدخلت الإيميل)" type="tel" inputMode="tel" placeholder="05XXXXXXXX" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" icon={<Phone className="h-4 w-4" />} />
          <Input label="كلمة المرور" type="password" placeholder="8 أحرف على الأقل" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" minLength={8} icon={<Lock className="h-4 w-4" />} required />

          <div className="rounded-2xl border border-surface-200 p-4">
            <div className="mb-3 flex items-center gap-2 text-sm font-bold text-surface-800"><MapPin className="h-4 w-4 text-brand-600" /> موقعك في فلسطين</div>
            <p className="mb-3 text-xs text-surface-500">اختر المحافظة ثم المدينة أو البلدة لتحديد نطاق الخدمات والطلبات.</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <div><label htmlFor="governorate" className="mb-1.5 block text-sm font-medium text-surface-700">المحافظة</label><select id="governorate" value={governorateId} onChange={(e) => setGovernorateId(e.target.value)} className="input-field" required disabled={locationsLoading}><option value="">{locationsLoading ? 'جارٍ تحميل المحافظات...' : 'اختر المحافظة'}</option>{governorates.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></div>
              <div><label htmlFor="locality" className="mb-1.5 block text-sm font-medium text-surface-700">المدينة / البلدة / القرية</label><select id="locality" value={localityId} onChange={(e) => setLocalityId(e.target.value)} className="input-field" required disabled={!governorateId || localitiesLoading}><option value="">{localitiesLoading ? 'جارٍ تحميل المناطق...' : 'اختر المنطقة'}</option>{localities.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></div>
            </div>
          </div>

          {role === 'company' && <div className="space-y-4 rounded-2xl border border-surface-200 p-4"><h2 className="text-sm font-bold text-surface-800">معلومات النشاط التجاري</h2><div><label htmlFor="companyType" className="mb-1.5 block text-sm font-medium text-surface-700">نوع النشاط</label><select id="companyType" value={companyType} onChange={(e) => setCompanyType(e.target.value)} className="input-field">{companyTypes.map((type) => <option key={type.id} value={type.id}>{type.label}</option>)}</select></div><Input label="العنوان (اختياري)" placeholder="الشارع أو وصف موقع المتجر" value={address} onChange={(e) => setAddress(e.target.value)} /></div>}

          {role === 'driver' && <div className="space-y-4 rounded-2xl border border-surface-200 p-4"><h2 className="text-sm font-bold text-surface-800">معلومات السائق والتوثيق</h2><div><label className="mb-2 block text-sm font-medium text-surface-700">نوع المركبة</label><div className="grid grid-cols-2 gap-2">{VEHICLE_TYPES.map((v) => <button key={v.id} type="button" aria-pressed={vehicleType === v.id} onClick={() => setVehicleType(v.id)} className={clsx('flex min-h-12 items-center gap-2 rounded-xl border-2 px-3 py-2 text-sm transition', vehicleType === v.id ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-surface-200 bg-white hover:border-brand-200')}><span className="text-lg">{v.icon}</span><span className="font-medium">{v.label}</span></button>)}</div></div><div><label className="mb-2 block text-sm font-medium text-surface-700">صورة رخصة القيادة</label><label className="flex min-h-32 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-surface-200 bg-surface-50 px-4 py-5 transition hover:border-brand-300 hover:bg-brand-50">{licensePreview ? <img src={licensePreview} alt="معاينة رخصة القيادة" className="mb-2 max-h-36 max-w-full rounded-xl object-contain" /> : <><Camera className="mb-2 h-8 w-8 text-surface-400" /><span className="text-sm text-surface-600">اضغط لالتقاط صورة أو اختيارها</span></>}<input type="file" accept="image/*" capture="environment" className="sr-only" onChange={handleLicenseChange} /><span className="mt-2 flex items-center gap-1 text-xs text-brand-600"><Upload className="h-3 w-3" /> {licensePreview ? 'تغيير الصورة' : 'الحد الأقصى 5 ميغابايت'}</span></label><p className="mt-2 text-xs text-surface-500">تُراجع الرخصة من فريق طلبي قبل تفعيل استقبال الطلبات.</p></div></div>}

          {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
          <Button type="submit" className="w-full" loading={loading} disabled={locationsLoading || localitiesLoading}>إنشاء الحساب</Button>
          <p className="text-center text-sm text-surface-500">عندك حساب؟ <Link to="/login" className="font-bold text-brand-600 hover:underline">سجّل دخول</Link></p>
          <p className="text-center text-xs text-surface-400">بإنشاء الحساب، أنت توافق على شروط الاستخدام وسياسة الخصوصية.</p>
        </form>
      </div>
    </div>
  )
}
