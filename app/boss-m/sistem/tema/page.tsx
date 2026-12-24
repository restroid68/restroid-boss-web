'use client'

import { useEffect, useState } from 'react'
import { ArrowUpRight, Check } from 'lucide-react'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { Card, SectionTitle, Segmented } from '@/components/boss/ui'
import {
  applyAppearance,
  FONT_SCALE_OPTIONS,
  loadAppearance,
  saveAppearance,
  THEME_MODE_OPTIONS,
  THEME_PRESETS,
  type BossAppearance,
  type FontScale,
  type ThemeAccent,
  type ThemeMode,
} from '@/lib/boss-appearance'
import { hasNativeBossBridge, nativeCan, postToNative } from '@/lib/boss-bridge'
import { bossHaptic } from '@/lib/boss-haptic'
import { liraTR } from '@/lib/boss-money'
import { cn } from '@/lib/utils'

export default function BossMTemaPage() {
  const [prefs, setPrefs] = useState<BossAppearance | null>(null)

  /* Kip seçici: tarayıcıda her zaman; uygulamada yalnız kabuk kipi destekliyorsa
   * (eski sürümde durum çubuğu / uygulamanın çizdiği çubuklar açık kalır, ekran yamalı görünür). */
  const [modeSupported, setModeSupported] = useState(false)

  useEffect(() => {
    setPrefs(loadAppearance())
    setModeSupported(!hasNativeBossBridge() || nativeCan('themeMode'))
  }, [])

  const update = (patch: Partial<BossAppearance>) => {
    const next: BossAppearance = { ...(prefs ?? loadAppearance()), ...patch }
    setPrefs(next)
    applyAppearance(next)
    saveAppearance(next)
    postToNative({ type: 'appearance', ...next })
  }

  const accent: ThemeAccent = prefs?.themeAccent ?? 'blue'
  const scale: FontScale = prefs?.fontScale ?? 'md'
  const scaleHint = FONT_SCALE_OPTIONS.find((o) => o.id === scale)?.hintTr
  const mode: ThemeMode = prefs?.themeMode ?? 'light'
  const modeHint = THEME_MODE_OPTIONS.find((o) => o.id === mode)?.hintTr

  return (
    <main className="flex flex-col gap-3.5 pb-4">
      <BossMPageHeader title="Görünüm" showBack />

      <section>
        <SectionTitle>Önizleme</SectionTitle>
        <div className="mx-4 flex flex-col gap-2.5">
          <div className="boss-hero rounded-2xl p-4">
            <p className="text-[0.8rem] font-medium text-white/80">Net satış</p>
            <p className="mt-1 text-right text-[1.9rem] font-bold leading-none tracking-tight tabular-nums">{liraTR(73350)}</p>
            <p className="mt-2 inline-flex items-center gap-1 text-[0.76rem] font-semibold">
              <span className="inline-flex items-center gap-0.5 rounded-full bg-white/20 px-1.5 py-[0.14rem]">
                <ArrowUpRight size={13} strokeWidth={2.6} />
                %12,4
              </span>
              <span className="font-medium text-white/75">düne göre</span>
            </p>
          </div>
          <Card>
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[0.92rem] font-medium text-foreground">Örnek satır</p>
                <p className="mt-0.5 text-[0.76rem] text-muted-foreground">Yazılar bu boyutta görünür</p>
              </div>
              <span className="rounded-full bg-primary px-3.5 py-2 text-[0.8rem] font-semibold text-primary-foreground">
                Düğme
              </span>
            </div>
          </Card>
        </div>
      </section>

      {modeSupported ? (
        <section>
          <SectionTitle>Görünüm kipi</SectionTitle>
          <Card className="mx-4">
            <Segmented<ThemeMode>
              value={mode}
              onChange={(id) => update({ themeMode: id })}
              options={THEME_MODE_OPTIONS.map((o) => ({ id: o.id, label: o.labelTr }))}
            />
            {modeHint ? <p className="mt-2.5 text-[0.76rem] text-muted-foreground">{modeHint}</p> : null}
          </Card>
        </section>
      ) : null}

      <section>
        <SectionTitle>Yazı boyutu</SectionTitle>
        <Card className="mx-4">
          <Segmented<FontScale>
            value={scale}
            onChange={(id) => update({ fontScale: id })}
            options={FONT_SCALE_OPTIONS.map((o) => ({ id: o.id, label: o.labelTr }))}
          />
          {scaleHint ? <p className="mt-2.5 text-[0.76rem] text-muted-foreground">{scaleHint}</p> : null}
        </Card>
      </section>

      <section>
        <SectionTitle>Vurgu rengi</SectionTitle>
        <Card className="mx-4">
          <div className="grid grid-cols-3 gap-x-2 gap-y-4">
            {THEME_PRESETS.map((preset) => {
              const selected = accent === preset.id
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => {
                    bossHaptic('selection')
                    update({ themeAccent: preset.id })
                  }}
                  className="boss-press flex flex-col items-center gap-1.5"
                >
                  <span
                    className={cn(
                      'flex h-12 w-12 items-center justify-center rounded-full text-white ring-offset-2 ring-offset-card',
                      selected && 'ring-2 ring-foreground',
                    )}
                    style={{ backgroundColor: preset.swatch }}
                  >
                    {selected ? <Check size={20} strokeWidth={2.6} /> : null}
                  </span>
                  <span
                    className={cn(
                      'text-[0.8rem]',
                      selected ? 'font-semibold text-foreground' : 'font-medium text-muted-foreground',
                    )}
                  >
                    {preset.labelTr}
                  </span>
                </button>
              )
            })}
          </div>
          <p className="mt-3.5 text-[0.76rem] text-muted-foreground">
            Düğmeler, seçili sekme ve grafikler bu renkle çizilir.
          </p>
        </Card>
      </section>
    </main>
  )
}
