/**
 * RestroidBOSS görünüm tercihleri — yazı boyutu + vurgu rengi + görünüm kipi (açık / koyu / cihaza göre).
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
export type ThemeMode = 'light' | 'dark' | 'system'

export type BossAppearance = {
  fontScale: FontScale
  themeAccent: ThemeAccent
  themeMode: ThemeMode
}

export const APPEARANCE_STORAGE_KEY = 'restroid_boss_appearance'

/** Var olan kullanıcıların ekranı kendiliğinden değişmesin diye kip varsayılanı açık. */
export const DEFAULT_APPEARANCE: BossAppearance = {
  fontScale: 'md',
  themeAccent: 'blue',
  themeMode: 'light',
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

export const THEME_MODE_OPTIONS: {
  id: ThemeMode
  labelTr: string
  labelEn: string
  hintTr: string
}[] = [
  { id: 'light', labelTr: 'Açık', labelEn: 'Light', hintTr: 'Her zaman açık zemin' },
  { id: 'dark', labelTr: 'Koyu', labelEn: 'Dark', hintTr: 'Her zaman koyu zemin' },
  { id: 'system', labelTr: 'Cihaza göre', labelEn: 'System', hintTr: 'Telefonun görünüm ayarını izler' },
]

/** Tarayıcı / kabuk çubuğu rengi (meta theme-color) — globals.css `--background` ile aynı. */
export const THEME_COLOR_LIGHT = '#F4F5F8'
export const THEME_COLOR_DARK = '#0D1017'

/** Koyu zeminde vurgu rengi üstündeki yazı (düğme metni). */
const DARK_ON_ACCENT = '#0B1020'

/**
 * Yüzeyler globals.css'te (açık `:root`, koyu `:root.dark`); vurgu rengi yalnızca --primary'yi değiştirir.
 * Koyu kipte vurgu açılır (koyu zeminde metin olarak okunabilsin), üstündeki yazı koyulaşır.
 */
function accentVars(primary: string, primaryForeground: string): Record<string, string> {
  return {
    '--primary': primary,
    '--primary-foreground': primaryForeground,
  }
}

export type ThemePreset = {
  id: ThemeAccent
  labelTr: string
  labelEn: string
  /** Önizleme swatch — aynı zamanda özet kartı (boss-hero) zemini; her iki kipte doygun kalır. */
  swatch: string
  vars: Record<string, string>
  /** Koyu kipteki karşılıklar. */
  darkVars: Record<string, string>
}

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'blue',
    labelTr: 'Mavi',
    labelEn: 'Blue',
    swatch: '#2456E6',
    vars: accentVars('#2456E6', '#FFFFFF'),
    darkVars: accentVars('#7FA6FF', DARK_ON_ACCENT),
  },
  {
    id: 'emerald',
    labelTr: 'Yeşil',
    labelEn: 'Green',
    swatch: '#0B8A63',
    vars: accentVars('#0B8A63', '#FFFFFF'),
    darkVars: accentVars('#34D399', DARK_ON_ACCENT),
  },
  {
    id: 'violet',
    labelTr: 'Mor',
    labelEn: 'Violet',
    swatch: '#6D3FE0',
    vars: accentVars('#6D3FE0', '#FFFFFF'),
    darkVars: accentVars('#A990FF', DARK_ON_ACCENT),
  },
  {
    id: 'amber',
    labelTr: 'Turuncu',
    labelEn: 'Orange',
    swatch: '#D2600A',
    vars: accentVars('#D2600A', '#FFFFFF'),
    darkVars: accentVars('#FB9A4B', DARK_ON_ACCENT),
  },
  {
    id: 'rose',
    labelTr: 'Gül',
    labelEn: 'Rose',
    swatch: '#D61F55',
    vars: accentVars('#D61F55', '#FFFFFF'),
    darkVars: accentVars('#FF7A9C', DARK_ON_ACCENT),
  },
  {
    id: 'cyan',
    labelTr: 'Turkuaz',
    labelEn: 'Teal',
    swatch: '#0A7E95',
    vars: accentVars('#0A7E95', '#FFFFFF'),
    darkVars: accentVars('#3CC8E0', DARK_ON_ACCENT),
  },
]

function isFontScale(v: unknown): v is FontScale {
  return v === 'sm' || v === 'md' || v === 'lg'
}

function isThemeAccent(v: unknown): v is ThemeAccent {
  return THEME_PRESETS.some((p) => p.id === v)
}

function isThemeMode(v: unknown): v is ThemeMode {
  return v === 'light' || v === 'dark' || v === 'system'
}

/**
 * `fallback`: ham veride olmayan alanların alınacağı yer. Eski uygulama kabuğu oturumda
 * `themeMode` göndermez; o durumda cihazda saklı seçim korunur.
 */
export function normalizeAppearance(
  raw: unknown,
  fallback: BossAppearance = DEFAULT_APPEARANCE,
): BossAppearance {
  if (!raw || typeof raw !== 'object') return { ...fallback }
  const o = raw as Record<string, unknown>
  return {
    fontScale: isFontScale(o.fontScale) ? o.fontScale : fallback.fontScale,
    themeAccent: isThemeAccent(o.themeAccent) ? o.themeAccent : fallback.themeAccent,
    themeMode: isThemeMode(o.themeMode) ? o.themeMode : fallback.themeMode,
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

export const SYSTEM_DARK_QUERY = '(prefers-color-scheme: dark)'

/** Seçilen kip şu an koyu mu? ('system' → cihaz ayarı) */
export function isDarkMode(mode: ThemeMode): boolean {
  if (mode === 'dark') return true
  if (mode === 'light') return false
  if (typeof window === 'undefined') return false
  /* Kabuk telefonun görünümünü oturumda bildirir; Android WebView'de ortam sorgusu güvenilir değil. */
  const sys = (window as unknown as { __RESTROID_BOSS__?: { systemTheme?: unknown } }).__RESTROID_BOSS__?.systemTheme
  if (sys === 'dark') return true
  if (sys === 'light') return false
  if (typeof window.matchMedia !== 'function') return false
  try {
    return window.matchMedia(SYSTEM_DARK_QUERY).matches
  } catch {
    return false
  }
}

export function applyAppearance(prefs: BossAppearance): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  const dark = isDarkMode(prefs.themeMode)
  root.dataset.fontScale = prefs.fontScale
  /* data-theme = vurgu rengi (eski ad); kip `dark` sınıfı ve data-theme-mode ile taşınır. */
  root.dataset.theme = prefs.themeAccent
  root.dataset.themeMode = prefs.themeMode
  root.classList.toggle('dark', dark)
  root.style.colorScheme = dark ? 'dark' : 'light'
  root.style.fontSize = `${FONT_SCALE_PX[prefs.fontScale]}px`

  const preset =
    THEME_PRESETS.find((p) => p.id === prefs.themeAccent) ?? THEME_PRESETS[0]
  for (const [key, value] of Object.entries(dark ? preset.darkVars : preset.vars)) {
    root.style.setProperty(key, value)
  }
  root.style.setProperty('--boss-hero-base', preset.swatch)

  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', dark ? THEME_COLOR_DARK : THEME_COLOR_LIGHT)
}

/** FOUC önleme — root layout inline script; `applyAppearance` ile aynı mantık. */
export function appearanceBootScript(): string {
  const themes = Object.fromEntries(
    THEME_PRESETS.map((p) => [p.id, { l: p.vars, d: p.darkVars, h: p.swatch }]),
  )
  return `(function(){try{var k=${JSON.stringify(APPEARANCE_STORAGE_KEY)};var px=${JSON.stringify(
    FONT_SCALE_PX,
  )};var themes=${JSON.stringify(
    themes,
  )};var p={fontScale:'md',themeAccent:'blue',themeMode:'light'};var raw=localStorage.getItem(k);if(raw){try{var j=JSON.parse(raw);if(j&&typeof j==='object'){if(j.fontScale==='sm'||j.fontScale==='md'||j.fontScale==='lg')p.fontScale=j.fontScale;if(themes[j.themeAccent])p.themeAccent=j.themeAccent;if(j.themeMode==='light'||j.themeMode==='dark'||j.themeMode==='system')p.themeMode=j.themeMode;}}catch(e){}}var dark=p.themeMode==='dark';if(p.themeMode==='system'){try{dark=!!(window.matchMedia&&window.matchMedia(${JSON.stringify(
    SYSTEM_DARK_QUERY,
  )}).matches);}catch(e){}}var r=document.documentElement;r.dataset.fontScale=p.fontScale;r.dataset.theme=p.themeAccent;r.dataset.themeMode=p.themeMode;if(dark)r.classList.add('dark');else r.classList.remove('dark');r.style.colorScheme=dark?'dark':'light';r.style.fontSize=(px[p.fontScale]||16)+'px';var t=themes[p.themeAccent]||themes.blue;var vars=dark?t.d:t.l;for(var k2 in vars){if(Object.prototype.hasOwnProperty.call(vars,k2))r.style.setProperty(k2,vars[k2]);}r.style.setProperty('--boss-hero-base',t.h);var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute('content',dark?${JSON.stringify(
    THEME_COLOR_DARK,
  )}:${JSON.stringify(THEME_COLOR_LIGHT)});}catch(e){}})();`
}
