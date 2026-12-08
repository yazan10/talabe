export async function readJsonResponse<T>(response: Response): Promise<T> {
  const raw = await response.text()
  if (!raw.trim()) {
    throw new Error(
      response.ok
        ? 'الخادم لم يُرجع بيانات. حاول مرة أخرى.'
        : `الخادم لم يُرجع استجابة (HTTP ${response.status}).`
    )
  }

  try {
    return JSON.parse(raw) as T
  } catch {
    const contentType = response.headers.get('content-type') || ''
    if (response.status === 404) {
      throw new Error('خدمة تسجيل الدخول غير متاحة حالياً. تحقق من نشر واجهة API على Vercel.')
    }
    if (!contentType.includes('application/json')) {
      throw new Error('وصلت صفحة من الخادم بدلاً من بيانات API. تحقق من إعدادات نشر Vercel.')
    }
    throw new Error('استجابة الخادم غير صالحة. حاول مرة أخرى بعد قليل.')
  }
}
