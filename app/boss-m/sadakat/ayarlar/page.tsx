'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { BossMSwitch } from '@/components/boss/BossMSwitch'
import { TANIM_INPUT, TanimButton, TanimError, useTanimToast } from '@/components/boss/BossMTanimParts'
import { Bone, ListGroup, ListRow, Segmented, SectionTitle } from '@/components/boss/ui'
import { fetchLoyaltySettings, saveLoyaltySettings, type LoyaltySettings } from '@/lib/boss-sadakat'
import { useTanimLoad } from '@/lib/boss-tanimlar'
import { cn } from '@/lib/utils'

/** Sayı alanı: yazılan metin yerelde tutulur, geçerli sayı oldukça üst duruma yazılır. */
function NumField({
  label,
  hint,
  value,
  onChange,
  integer,
  suffix,
  disabled,
}: {
  label: string
  hint?: string
  value: number
  onChange: (n: number) => void
  integer?: boolean
  suffix?: string
  disabled?: boolean
}) {
  const [raw, setRaw] = useState(() => String(value).replace('.', ','))
  useEffect(() => {
    const parsed = Number(raw.replace(',', '.'))
    if (!Number.isFinite(parsed) || parsed !== value) setRaw(String(value).replace('.', ','))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])
  return (
    <label className="flex flex-col gap-1.5 px-4 py-3">
      <span className="text-[0.86rem] font-medium text-foreground">{label}</span>
      <span className="relative">
        <input
          value={raw}
          disabled={disabled}
          inputMode={integer ? 'numeric' : 'decimal'}
          onChange={(e) => {
            const next = e.target.value.replace(integer ? /[^\d]/g : /[^\d.,]/g, '')
            setRaw(next)
            const n = Number(next.replace(',', '.'))
            if (next !== '' && Number.isFinite(n)) onChange(integer ? Math.trunc(n) : n)
          }}
          onBlur={() => {
            if (raw === '' || !Number.isFinite(Number(raw.replace(',', '.')))) setRaw(String(value).replace('.', ','))
          }}
          className={cn(TANIM_INPUT, suffix && 'pr-14', 'tabular-nums')}
        />
        {suffix ? (
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[0.84rem] text-muted-foreground">
            {suffix}
          </span>
        ) : null}
      </span>
      {hint ? <span className="text-[0.72rem] leading-relaxed text-muted-foreground">{hint}</span> : null}
    </label>
  )
}

function SwitchRow({
  title,
  subtitle,
  checked,
  onChange,
  disabled,
}: {
  title: string
  subtitle?: string
  checked: boolean
  onChange: (v: boolean) => void
  disabled?: boolean
}) {
  return (
    <ListRow
      title={title}
      subtitle={subtitle}
      value={
        <BossMSwitch
          checked={checked}
          onChange={(v) => !disabled && onChange(v)}
          aria-label={title}
          className={disabled ? 'opacity-50' : undefined}
        />
      }
    />
  )
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <SectionTitle>{title}</SectionTitle>
      <ListGroup className="mx-4">{children}</ListGroup>
    </>
  )
}

export default function BossMSadakatAyarlarPage() {
  const { data, setData, error, loading, reload } = useTanimLoad(fetchLoyaltySettings)
  const [draft, setDraft] = useState<LoyaltySettings | null>(null)
  const [saving, setSaving] = useState(false)
  const [saveErr, setSaveErr] = useState<string | null>(null)
  const toast = useTanimToast()

  useEffect(() => {
    if (data && !draft) setDraft(data.settings)
  }, [data, draft])

  const locked = data?.locked ?? null
  const ro = Boolean(locked)
  const dirty = Boolean(draft && data && JSON.stringify(draft) !== JSON.stringify(data.settings))

  function patch(fn: (d: LoyaltySettings) => LoyaltySettings) {
    setDraft((d) => (d ? fn(d) : d))
  }

  async function save() {
    if (!draft || !data || saving) return
    setSaving(true)
    setSaveErr(null)
    const res = await saveLoyaltySettings(draft)
    setSaving(false)
    if (!res.ok) {
      setSaveErr(res.error)
      return
    }
    setData({ ...data, settings: res.data })
    setDraft(res.data)
    toast.show('Sadakat ayarları kaydedildi')
  }

  const d = draft
  const stamps = d?.programType === 'stamps'
  const unit = (d?.pointsName || 'Puan').toLocaleLowerCase('tr-TR')

  return (
    <main className="flex min-h-0 flex-1 flex-col">
      <BossMPageHeader title="Sadakat ayarları" showBack />

      {/* Kartlar kaydırma kabında küçülmesin (ListGroup overflow-hidden: sıkışınca satırlar kesiliyordu). */}
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pb-6 pt-1 [&>*]:shrink-0">
        {error ? <TanimError className="mx-4" message={error} onRetry={() => void reload()} /> : null}
        {locked ? (
          <p className="mx-4 rounded-xl bg-surface-2 px-3.5 py-2.5 text-[0.82rem] text-muted-foreground">{locked}</p>
        ) : null}

        {loading && !d ? (
          <div className="mx-4 flex flex-col gap-2.5">
            {[...Array(5)].map((_, i) => (
              <Bone key={i} className="h-[4rem] rounded-2xl" />
            ))}
          </div>
        ) : d ? (
          <>
            <Group title="Genel">
              <SwitchRow
                title="Sadakat programı"
                subtitle={d.enabled ? 'Açık: satışlarda kazanılır ve harcanır' : 'Kapalı'}
                checked={d.enabled}
                disabled={ro}
                onChange={(v) => patch((x) => ({ ...x, enabled: v }))}
              />
              <div className="flex flex-col gap-2 px-4 py-3">
                <span className="text-[0.86rem] font-medium text-foreground">Program türü</span>
                <Segmented
                  options={[
                    { id: 'points', label: 'Puan' },
                    { id: 'stamps', label: 'Damga' },
                  ]}
                  value={d.programType}
                  onChange={(v) => !ro && patch((x) => ({ ...x, programType: v }))}
                />
                <span className="text-[0.72rem] leading-relaxed text-muted-foreground">
                  Puan: harcamaya göre puan birikir. Damga: her ziyarette damga, belli sayıda damgada ödül. Türü
                  değiştirmek mevcut bakiyeleri silmez.
                </span>
              </div>
              {!stamps ? (
                <label className="flex flex-col gap-1.5 px-4 py-3">
                  <span className="text-[0.86rem] font-medium text-foreground">Puan birimi adı</span>
                  <input
                    value={d.pointsName}
                    disabled={ro}
                    maxLength={20}
                    onChange={(e) => patch((x) => ({ ...x, pointsName: e.target.value }))}
                    placeholder="Puan, Yıldız…"
                    className={TANIM_INPUT}
                  />
                </label>
              ) : null}
              <SwitchRow
                title="Satışta otomatik üyelik"
                subtitle="Kasada müşteri seçilince üyeliği başlat"
                checked={d.enrollment.autoEnrollOnSale}
                disabled={ro}
                onChange={(v) => patch((x) => ({ ...x, enrollment: { ...x.enrollment, autoEnrollOnSale: v } }))}
              />
            </Group>

            {stamps ? (
              <Group title="Damga">
                <NumField
                  label="Ziyaret başına damga"
                  integer
                  disabled={ro}
                  value={d.stamps.stampsPerVisit}
                  onChange={(n) => patch((x) => ({ ...x, stamps: { ...x.stamps, stampsPerVisit: n } }))}
                />
                <NumField
                  label="Ödül için gereken damga"
                  integer
                  disabled={ro}
                  value={d.stamps.rewardStampCount}
                  onChange={(n) => patch((x) => ({ ...x, stamps: { ...x.stamps, rewardStampCount: n } }))}
                />
                <NumField
                  label="En az hesap tutarı"
                  suffix="₺"
                  disabled={ro}
                  value={d.stamps.minOrderTotal}
                  onChange={(n) => patch((x) => ({ ...x, stamps: { ...x.stamps, minOrderTotal: n } }))}
                  hint="0 ise her ziyarette damga verilir."
                />
                <label className="flex flex-col gap-1.5 px-4 py-3">
                  <span className="text-[0.86rem] font-medium text-foreground">Ödül açıklaması</span>
                  <input
                    value={d.stamps.rewardDescription}
                    disabled={ro}
                    maxLength={120}
                    onChange={(e) => patch((x) => ({ ...x, stamps: { ...x.stamps, rewardDescription: e.target.value } }))}
                    placeholder="10 ziyarete 1 ürün hediye"
                    className={TANIM_INPUT}
                  />
                </label>
              </Group>
            ) : (
              <>
                <Group title="Kazanım">
                  <NumField
                    label={`100 ₺ harcamaya kazanılan ${unit}`}
                    disabled={ro}
                    value={d.earn.pointsPer100Try}
                    onChange={(n) => patch((x) => ({ ...x, earn: { ...x.earn, pointsPer100Try: n } }))}
                  />
                  <NumField
                    label="En az hesap tutarı"
                    suffix="₺"
                    disabled={ro}
                    value={d.earn.minOrderTotal}
                    onChange={(n) => patch((x) => ({ ...x, earn: { ...x.earn, minOrderTotal: n } }))}
                    hint="0 ise her satışta kazanılır."
                  />
                  <SwitchRow
                    title="Açık hesap satışlarında kazandırma"
                    subtitle="Cariye yazılan satışlar"
                    checked={!d.earn.excludeOpenAccount}
                    disabled={ro}
                    onChange={(v) => patch((x) => ({ ...x, earn: { ...x.earn, excludeOpenAccount: !v } }))}
                  />
                </Group>

                <Group title="Harcama">
                  <SwitchRow
                    title={`${d.pointsName || 'Puan'} ile ödeme`}
                    subtitle="Müşteri biriken bakiyeyi harcayabilir"
                    checked={d.redeem.enabled}
                    disabled={ro}
                    onChange={(v) => patch((x) => ({ ...x, redeem: { ...x.redeem, enabled: v } }))}
                  />
                  {d.redeem.enabled ? (
                    <>
                      <NumField
                        label={`1 ${unit} değeri`}
                        suffix="₺"
                        disabled={ro}
                        value={d.redeem.pointValueTry}
                        onChange={(n) => patch((x) => ({ ...x, redeem: { ...x.redeem, pointValueTry: n } }))}
                      />
                      <NumField
                        label={`En az harcanabilecek ${unit}`}
                        disabled={ro}
                        value={d.redeem.minRedeemPoints}
                        onChange={(n) => patch((x) => ({ ...x, redeem: { ...x.redeem, minRedeemPoints: n } }))}
                      />
                      <NumField
                        label="Hesabın en fazla ne kadarı"
                        suffix="%"
                        integer
                        disabled={ro}
                        value={d.redeem.maxRedeemPercent}
                        onChange={(n) => patch((x) => ({ ...x, redeem: { ...x.redeem, maxRedeemPercent: n } }))}
                        hint={`Tek hesapta ${unit} ile ödenebilecek en yüksek oran.`}
                      />
                    </>
                  ) : null}
                </Group>

                <Group title="Bonuslar">
                  <SwitchRow
                    title="Hoş geldin bonusu"
                    subtitle="Üye olunca bir kez"
                    checked={d.welcome.enabled}
                    disabled={ro}
                    onChange={(v) => patch((x) => ({ ...x, welcome: { ...x.welcome, enabled: v } }))}
                  />
                  {d.welcome.enabled ? (
                    <NumField
                      label={`Hoş geldin ${unit}`}
                      disabled={ro}
                      value={d.welcome.points}
                      onChange={(n) => patch((x) => ({ ...x, welcome: { ...x.welcome, points: n } }))}
                    />
                  ) : null}
                  <SwitchRow
                    title="Doğum günü bonusu"
                    subtitle="Doğum tarihi kayıtlı üyelere yılda bir"
                    checked={d.birthday.enabled}
                    disabled={ro}
                    onChange={(v) => patch((x) => ({ ...x, birthday: { ...x.birthday, enabled: v } }))}
                  />
                  {d.birthday.enabled ? (
                    <NumField
                      label={`Doğum günü ${unit}`}
                      disabled={ro}
                      value={d.birthday.points}
                      onChange={(n) => patch((x) => ({ ...x, birthday: { ...x.birthday, points: n } }))}
                    />
                  ) : null}
                </Group>

                <Group title="Geçerlilik süresi">
                  <SwitchRow
                    title={`${d.pointsName || 'Puan'} süresi dolsun`}
                    subtitle="Kullanılmayan bakiye belirli süre sonra silinir"
                    checked={d.expiry.enabled}
                    disabled={ro}
                    onChange={(v) => patch((x) => ({ ...x, expiry: { ...x.expiry, enabled: v } }))}
                  />
                  {d.expiry.enabled ? (
                    <NumField
                      label="Geçerlilik süresi"
                      suffix="ay"
                      integer
                      disabled={ro}
                      value={d.expiry.months}
                      onChange={(n) => patch((x) => ({ ...x, expiry: { ...x.expiry, months: n } }))}
                    />
                  ) : null}
                </Group>
              </>
            )}

            <p className="mx-5 text-[0.76rem] leading-relaxed text-muted-foreground">
              Kademeler, kampanyalar, satış kanalları ve bildirim metinleri yönetim panelindeki Sadakat ekranından
              düzenlenir; burada kaydettiğinizde onlar değişmez.
            </p>
          </>
        ) : null}
      </div>

      {d && !ro ? (
        <div className="bg-background/90 px-4 pb-5 pt-2.5 backdrop-blur-xl">
          {saveErr ? (
            <p className="mb-2 rounded-xl bg-danger/10 px-3 py-2 text-[0.84rem] text-danger" role="alert">
              {saveErr}
            </p>
          ) : null}
          <TanimButton busy={saving || !dirty} onClick={() => void save()}>
            {saving ? 'Kaydediliyor…' : dirty ? 'Kaydet' : 'Değişiklik yok'}
          </TanimButton>
        </div>
      ) : null}
      {toast.node}
    </main>
  )
}
