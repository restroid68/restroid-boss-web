/** Sabah özetini düz metin olarak paylaşma (WhatsApp, e-posta, not…). */
import { liraTR } from '@/lib/boss-money'
import type { MorningBrief } from '@/lib/boss-sabah'

function money(n: number): string {
  return liraTR(n, n % 1 === 0 ? 0 : 2)
}

function pct(n: number): string {
  return `%${Math.abs(n).toLocaleString('tr-TR', { maximumFractionDigits: 1 })}`
}

/** Ekrandaki özetle aynı sayılar; ekranda gösterilmeyen satır metne de girmez. */
export function morningBriefShareText(brief: MorningBrief): string {
  const out: string[] = [`Sabah özeti · ${brief.dayLabel || brief.dayKey}`, '']

  let net = `Net satış: ${money(brief.netSales)}`
  if (brief.changePct != null && Number.isFinite(brief.changePct)) {
    net +=
      Math.abs(brief.changePct) < 0.05
        ? ' (geçen haftanın aynı günüyle aynı)'
        : ` (geçen haftanın aynı gününe göre ${pct(brief.changePct)} ${brief.changePct > 0 ? 'arttı' : 'azaldı'})`
  }
  out.push(net)
  if (brief.guestCount > 0) {
    out.push(
      `Misafir: ${brief.guestCount.toLocaleString('tr-TR')}${brief.perGuest != null ? ` · Kişi başı: ${money(brief.perGuest)}` : ''}`,
    )
  }

  out.push('', 'Dikkat:')
  if (brief.anomalies.length === 0) {
    out.push('- Olağan dışı bir durum yok')
  } else {
    for (const a of brief.anomalies) {
      const lines = a.lines.length ? a.lines : [a.summary].filter(Boolean)
      out.push(`- ${a.title}${lines.length ? `: ${lines.join('; ')}` : ''}`)
    }
  }

  const losses: Array<[string, number, string]> = [
    ['İptal', brief.losses.cancel.amount, brief.losses.cancel.count ? `${brief.losses.cancel.count} adet` : ''],
    ['İkram', brief.losses.complimentary.amount, brief.losses.complimentary.count ? `${brief.losses.complimentary.count} adet` : ''],
    ['Zayi', brief.losses.waste.amount, brief.losses.waste.count ? `${brief.losses.waste.count} adet` : ''],
    ['İndirim', brief.discount.amount, brief.discount.orderCount ? `${brief.discount.orderCount} adisyon` : ''],
  ]
  const shownLoss = losses.filter(([, amount]) => amount > 0)
  if (shownLoss.length) {
    out.push('', 'Kayıp ve indirim:')
    for (const [label, amount, sub] of shownLoss) out.push(`- ${label}: ${money(amount)}${sub ? ` (${sub})` : ''}`)
  }

  if (brief.topProducts.length) {
    out.push('', 'En çok satanlar:')
    brief.topProducts.forEach((p, i) => {
      out.push(`${i + 1}. ${p.name} · ${Math.round(p.qty).toLocaleString('tr-TR')} adet · ${money(p.amount)}`)
    })
  }

  if (brief.aiNote) out.push('', `Boss AI yorumu: ${brief.aiNote}`)

  return out.join('\n')
}

/** Önce cihazın paylaşım penceresi; yoksa ya da kullanıcı vazgeçerse panoya kopyalar. */
export async function shareOrCopy(text: string): Promise<'shared' | 'copied' | 'failed'> {
  try {
    if (typeof navigator !== 'undefined' && navigator.share) {
      await navigator.share({ text })
      return 'shared'
    }
  } catch {
    /* kullanıcı vazgeçti → kopyalamayı dene */
  }
  try {
    await navigator.clipboard.writeText(text)
    return 'copied'
  } catch {
    return 'failed'
  }
}
