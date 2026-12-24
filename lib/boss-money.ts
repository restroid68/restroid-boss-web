/**
 * Tutar parse / format — panel CurrencyInput ile aynı fikir:
 * yazarken ham metin, blur/kayıtta sayı.
 */

/** "1.611,16 ₺" / "1611.16" / 1611 → number */
export function parseMoneyTR(v: unknown): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0
  if (v == null) return 0
  let s = String(v).trim()
  if (!s) return 0
  s = s.replace(/[^\d.,\-]/g, '')
  if (!s || s === '-' || s === '.' || s === ',') return 0
  const neg = s.startsWith('-')
  s = s.replace(/-/g, '')
  if (s.includes(',') && s.includes('.')) {
    // 1.234,56
    s = s.replace(/\./g, '').replace(',', '.')
  } else if (s.includes(',')) {
    s = s.replace(',', '.')
  }
  const n = Number(s)
  if (!Number.isFinite(n)) return 0
  return neg ? -n : n
}

/**
 * Ekranda biçimlenmiş tutarı ("1.860 ₺", "-4.850,75 ₺") sayıya çevirir: nokta binlik, virgül ondalıktır.
 * API'den gelen ham değerler için parseMoneyTR kullanın (orada tek nokta ondalık sayılır).
 */
export function parseDisplayMoneyTR(v: unknown): number {
  const s = String(v ?? '').replace(/[^\d,\-]/g, '').replace(',', '.')
  const n = Number(s)
  return Number.isFinite(n) ? n : 0
}

/** Gösterim — tam sayı veya 2 ondalık (gerektiğinde) */
export function formatMoneyTR(n: number, fractionDigits = 0): string {
  const safe = Number.isFinite(n) ? n : 0
  return new Intl.NumberFormat('tr-TR', {
    maximumFractionDigits: fractionDigits,
    minimumFractionDigits: fractionDigits,
  }).format(fractionDigits > 0 ? Math.round(safe * 100) / 100 : Math.round(safe))
}

/** Biçimli tutara para birimini ekler: "1.240" → "1.240 ₺". Boşluk bölünmez; simge alt satıra düşmez. */
export function withCurrencyTR(amount: string, currency?: string | null): string {
  return `${amount}\u00A0${currency || '₺'}`
}

/** Ekranda gösterilecek tutar: "1.240 ₺", "-110,00 ₺". Boss'ta ₺ her yerde rakamın sağındadır. */
export function liraTR(n: number, fractionDigits = 0): string {
  return withCurrencyTR(formatMoneyTR(n, fractionDigits))
}

/** Input yazımı: yalnızca rakam + en fazla bir ayırıcı, max 2 ondalık */
export function sanitizeMoneyTyping(raw: string): string {
  let s = raw.replace(/[^\d.,]/g, '')
  const comma = s.indexOf(',')
  const dot = s.indexOf('.')
  let sep = -1
  if (comma >= 0 && dot >= 0) sep = Math.min(comma, dot)
  else if (comma >= 0) sep = comma
  else if (dot >= 0) sep = dot
  if (sep >= 0) {
    const intPart = s.slice(0, sep).replace(/[.,]/g, '')
    let frac = s.slice(sep + 1).replace(/[.,]/g, '').slice(0, 2)
    s = frac.length ? `${intPart},${frac}` : `${intPart},`
  } else {
    s = s.replace(/[.,]/g, '')
  }
  return s
}

/**
 * Binlik ayraçlı gösterilen alandan gelen metni ham yazıma çevirir.
 * Alandaki noktalar binlik ayracıdır ("7.500" + "0" → "75000"); sanitizeMoneyTyping onları
 * ondalık sanıp "7,50" yapıyordu. Yalnız kullanıcının az önce yazdığı fazladan nokta
 * (klavyesinde virgül olmayanlar için) ondalık ayracı sayılır.
 */
export function moneyTypingFromGroupedInput(next: string, prevDisplay: string): string {
  let s = next.replace(/[^\d.,]/g, '')
  if (!s.includes(',')) {
    const dots = (t: string) => t.split('.').length - 1
    if (dots(s) > dots(prevDisplay)) {
      const i = s.lastIndexOf('.')
      s = `${s.slice(0, i)},${s.slice(i + 1)}`
    }
  }
  return sanitizeMoneyTyping(s.replace(/\./g, ''))
}

/** Yazım metnini binlik ayraçlı gösterim (sağdan) */
export function formatMoneyTypingDisplay(raw: string): string {
  if (!raw) return ''
  const [intRaw, frac] = raw.split(',')
  const digits = (intRaw ?? '').replace(/\D/g, '')
  if (!digits && frac == null) return ''
  const intFmt = digits
    ? Number(digits).toLocaleString('tr-TR', { maximumFractionDigits: 0 })
    : '0'
  if (raw.includes(',')) return `${intFmt},${frac ?? ''}`
  return intFmt
}
