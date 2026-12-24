/**
 * Boss paylaşım altyapısı — rapor / asistan metni ve CSV dosyası.
 *
 * Sıra: uygulama kabuğu (dosya paylaşımı) → tarayıcı paylaşım penceresi → panoya kopyalama.
 * Hiçbir yol sessizce yutulmaz; çağıran `bossShareNotice` ile kullanıcıya kısa bilgi gösterir.
 */

import { nativeCan, postToNative } from '@/lib/boss-bridge'

/** `cancelled`: kullanıcı paylaşım penceresini kendisi kapattı (hata değil, bilgi gösterilmez). */
export type BossShareOutcome = 'shared' | 'copied' | 'failed' | 'cancelled'

function isAbort(e: unknown): boolean {
  return typeof e === 'object' && e != null && (e as { name?: string }).name === 'AbortError'
}

async function copyText(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      /* izin yok / odak yok → eski yöntem */
    }
  }
  if (typeof document === 'undefined') return false
  try {
    const el = document.createElement('textarea')
    el.value = text
    el.setAttribute('readonly', '')
    el.style.position = 'fixed'
    el.style.top = '0'
    el.style.left = '0'
    el.style.opacity = '0'
    document.body.appendChild(el)
    el.focus()
    el.select()
    el.setSelectionRange(0, text.length)
    const ok = document.execCommand('copy')
    document.body.removeChild(el)
    return ok
  } catch {
    return false
  }
}

/** Yalnız panoya kopyalar (asistan balonundaki «Kopyala»). */
export async function copyBossText(text: string): Promise<BossShareOutcome> {
  const body = text.trim()
  if (!body) return 'failed'
  return (await copyText(body)) ? 'copied' : 'failed'
}

/** Metni paylaşır: paylaşım penceresi varsa o, yoksa panoya kopyalanır. */
export async function shareBossText(title: string, text: string): Promise<BossShareOutcome> {
  const body = text.trim()
  if (!body) return 'failed'
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, text: body })
      return 'shared'
    } catch (e) {
      if (isAbort(e)) return 'cancelled'
      /* desteklenmiyor / izin yok → panoya kopyala */
    }
  }
  return (await copyText(body)) ? 'copied' : 'failed'
}

/** UTF-8 güvenli base64 (Türkçe harfler bozulmaz; `btoa` tek başına Latin-1 ister). */
export function bossUtf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let binary = ''
  const CHUNK = 0x8000
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK))
  }
  return btoa(binary)
}

/** "1.240,00 ₺" → "1.240,00": Türkçe Excel sayı olarak okur. */
const MONEY_CELL = /^(-?[\d.]+(?:,\d+)?)[\s\u00A0]*₺$/

function csvCell(raw: string): string {
  let v = String(raw ?? '').replace(/\u00A0/g, ' ').replace(/\r?\n/g, ' ').trim()
  const money = MONEY_CELL.exec(v)
  if (money) v = money[1]
  // Formül sayılabilecek metinler düz metin kalsın (eksi tutarlar hariç).
  if (/^[=+@]/.test(v) || /^-(?![\d.,])/.test(v)) v = `'${v}`
  return /[";]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v
}

/** Noktalı virgül ayraçlı, UTF-8 BOM'lu CSV metni (Türkçe Excel doğrudan açar). */
export function buildBossCsv(rows: string[][]): string {
  return `\uFEFF${rows.map((r) => r.map(csvCell).join(';')).join('\r\n')}\r\n`
}

function safeFileName(name: string): string {
  const base = name
    .replace(/\.csv$/i, '')
    .replace(/[\\/:*?"<>|\u0000-\u001F]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80)
  return `${base || 'rapor'}.csv`
}

/**
 * Satırları CSV dosyası olarak paylaşır.
 * (a) uygulama kabuğu dosya paylaşımını destekliyorsa o,
 * (b) tarayıcı dosya paylaşabiliyorsa o,
 * (c) son çare: satırlar düz metin olarak paylaşılır / kopyalanır.
 */
export async function shareBossCsv(
  fileName: string,
  rows: string[][],
  opts?: { title?: string; text?: string },
): Promise<BossShareOutcome> {
  if (rows.length === 0) return 'failed'
  const name = safeFileName(fileName)
  const title = opts?.title ?? name.replace(/\.csv$/i, '')
  const csv = buildBossCsv(rows)

  if (nativeCan('shareFile')) {
    try {
      postToNative({
        type: 'shareFile',
        name,
        mime: 'text/csv',
        base64: bossUtf8ToBase64(csv),
        ...(opts?.text ? { text: opts.text } : {}),
      })
      return 'shared'
    } catch {
      /* dönüştürme başarısız → sıradaki yol */
    }
  }

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function' && typeof File !== 'undefined') {
    try {
      const file = new File([csv], name, { type: 'text/csv' })
      if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
        await navigator.share({ title, files: [file], ...(opts?.text ? { text: opts.text } : {}) })
        return 'shared'
      }
    } catch (e) {
      if (isAbort(e)) return 'cancelled'
      /* dosya paylaşılamadı → metne düş */
    }
  }

  const lines = rows.map((r) =>
    r
      .map((c) => String(c ?? '').replace(/\u00A0/g, ' ').trim())
      .filter(Boolean)
      .join(' · '),
  )
  const plain = [opts?.text, lines.join('\n')].filter(Boolean).join('\n\n')
  return shareBossText(title, plain)
}

/** Paylaşım sonucunun ekranda gösterilecek kısa bilgisi (iptalde boş). */
export function bossShareNotice(outcome: BossShareOutcome): { text: string; error: boolean } | null {
  if (outcome === 'shared') return { text: 'Paylaşım penceresi açıldı.', error: false }
  if (outcome === 'copied') return { text: 'Panoya kopyalandı.', error: false }
  if (outcome === 'failed') return { text: 'Paylaşılamadı. Tekrar deneyin.', error: true }
  return null
}
