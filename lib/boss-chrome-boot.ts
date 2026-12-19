/** Sunucuda (layout) da çağrılabilsin diye ayrı dosyada; 'use client' yok. */
export const BOSS_SHELL_UA = 'RestroidBossShell/2'

/** Köprü var ama kabuk v2 değilse eski uygulamadır: çubukları uygulama çizer. */
export function chromeBootScript(): string {
  return `(function(){try{var n=!!(window.RestroidBoss&&window.RestroidBoss.postMessage);var v2=navigator.userAgent.indexOf(${JSON.stringify(
    BOSS_SHELL_UA,
  )})>=0;document.documentElement.dataset.chrome=(n&&!v2)?'native':'web';}catch(e){}})();`
}
