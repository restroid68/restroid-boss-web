/**
 * RestroidBOSS görünüm tercihleri — yazı boyutu + tema rengi.
 * localStorage + Flutter SharedPreferences (köprü) ile cihazda saklanır.
 */

export type FontScale = 'sm' | 'md' | 'lg'
export type ThemeAccent =
  | 'blue'
  | 'emerald'
  | 'violet'
  | 'amber'
  | 'rose'
  | 'cyan'

export type BossAppearance = {
  fontScale: FontScale
  themeAccent: ThemeAccent
}

export const APPEARANCE_STORAGE_KEY = 'restroid_boss_appearance'

export const DEFAULT_APPEARANCE: BossAppearance = {
  fontScale: 'md',
  themeAccent: 'blue',
}

/** html root font-size (px) — Tailwind rem ölçeğini sürükler.
 * Eski sm(14) kaldırıldı: sm=eski md, md=eski lg, lg=yeni daha büyük.
 */
export const FONT_SCALE_PX: Record<FontScale, number> = {
  sm: 15,
  md: 16.5,
  lg: 18.5,
}

export const FONT_SCALE_OPTIONS: {
  id: FontScale
  labelTr: string
  labelEn: string
  hintTr: string
}[] = [
  { id: 'sm', labelTr: 'Küçük', labelEn: 'Small', hintTr: 'Daha fazla içerik' },
  { id: 'md', labelTr: 'Normal', labelEn: 'Normal', hintTr: 'Önerilen' },
  { id: 'lg', labelTr: 'Büyük', labelEn: 'Large', hintTr: 'Daha okunaklı' },
]

/** Açık tema: yüzeyler globals.css'te sabit; vurgu rengi yalnızca --primary'yi değiştirir. */

function glassAccentVars(
  primary: string,
  primaryForeground: string,
  extras: Record<string, string> = {},
): Record<string, string> {
  return {
    '--primary': primary,
    '--primary-foreground': primaryForeground,
    ...extras,
  }
}

export type ThemePreset = {
  id: ThemeAccent
  labelTr: string
  labelEn: string
  /** Önizleme swatch */
  swatch: string
  vars: Record<string, string>
}

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'blue',
    labelTr: 'Mavi',
    labelEn: 'Blue',
    swatch: '#2456E6',
    vars: glassAccentVars('#2456E6', '#FFFFFF'),
  },
  {
    id: 'emerald',
    labelTr: 'Yeşil',
    labelEn: 'Green',
    swatch: '#0B8A63',
    vars: glassAccentVars('#0B8A63', '#FFFFFF'),
  },
  {
    id: 'violet',
    labelTr: 'Mor',
    labelEn: 'Violet',
    swatch: '#6D3FE0',
    vars: glassAccentVars('#6D3FE0', '#FFFFFF'),
  },
  {
    id: 'amber',
    labelTr: 'Turuncu',
    labelEn: 'Orange',
    swatch: '#D2600A',
    vars: glassAccentVars('#D2600A', '#FFFFFF'),
  },
  {
    id: 'rose',
    labelTr: 'Gül',
    labelEn: 'Rose',
    swatch: '#D61F55',
    vars: glassAccentVars('#D61F55', '#FFFFFF'),
  },
  {
    id: 'cyan',
    labelTr: 'Turkuaz',
    labelEn: 'Teal',
    swatch: '#0A7E95',
    vars: glassAccentVars('#0A7E95', '#FFFFFF'),
  },
]

function isFontScale(v: unknown): v is FontScale {
  return v === 'sm' || v === 'md' || v === 'lg'
}

function isThemeAccent(v: unknown): v is ThemeAccent {
  return THEME_PRESETS.some((p) => p.id === v)
}

export function normalizeAppearance(raw: unknown): BossAppearance {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_APPEARANCE }
  const o = raw as Record<string, unknown>
  return {
    fontScale: isFontScale(o.fontScale) ? o.fontScale : DEFAULT_APPEARANCE.fontScale,
    themeAccent: isThemeAccent(o.themeAccent)
      ? o.themeAccent
      : DEFAULT_APPEARANCE.themeAccent,
  }
}

export function loadAppearance(): BossAppearance {
  if (typeof window === 'undefined') return { ...DEFAULT_APPEARANCE }
  try {
    const raw = window.localStorage.getItem(APPEARANCE_STORAGE_KEY)
    if (!raw) return { ...DEFAULT_APPEARANCE }
    return normalizeAppearance(JSON.parse(raw) as unknown)
  } catch {
    return { ...DEFAULT_APPEARANCE }
  }
}

export function saveAppearance(prefs: BossAppearance): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(prefs))
  } catch {
    /* ignore quota */
  }
}

export function applyAppearance(prefs: BossAppearance): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  root.dataset.fontScale = prefs.fontScale
  root.dataset.theme = prefs.themeAccent
  root.style.fontSize = `${FONT_SCALE_PX[prefs.fontScale]}px`

  const preset =
    THEME_PRESETS.find((p) => p.id === prefs.themeAccent) ?? THEME_PRESETS[0]
  for (const [key, value] of Object.entries(preset.vars)) {
    root.style.setProperty(key, value)
  }
}

/** FOUC önleme — root layout inline script ile aynı mantık */
export function appearanceBootScript(): string {
  return `(function(){try{var k=${JSON.stringify(APPEARANCE_STORAGE_KEY)};var px=${JSON.stringify(FONT_SCALE_PX)};var themes=${JSON.stringify(
    Object.fromEntries(THEME_PRESETS.map((p) => [p.id, p.vars])),
  )};var p={fontScale:'md',themeAccent:'blue'};var raw=localStorage.getItem(k);if(raw){try{var j=JSON.parse(raw);if(j&&typeof j==='object'){if(j.fontScale==='sm'||j.fontScale==='md'||j.fontScale==='lg')p.fontScale=j.fontScale;if(themes[j.themeAccent])p.themeAccent=j.themeAccent;}}catch(e){}}var r=document.documentElement;r.dataset.fontScale=p.fontScale;r.dataset.theme=p.themeAccent;r.style.fontSize=(px[p.fontScale]||16)+'px';var vars=themes[p.themeAccent]||themes.blue;for(var k2 in vars){if(Object.prototype.hasOwnProperty.call(vars,k2))r.style.setProperty(k2,vars[k2]);}}catch(e){}})();`
}
