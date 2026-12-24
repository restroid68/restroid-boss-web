import BossAppearanceRoot from '@/components/boss/BossAppearanceRoot'
import BossBridgeBootstrap from '@/components/boss/BossBridgeBootstrap'
import BossLicenseGate from '@/components/boss/BossLicenseGate'
import BossLoadErrorBanner from '@/components/boss/BossLoadErrorBanner'
import BossOfflineBanner from '@/components/boss/BossOfflineBanner'
import BossRouteTransition from '@/components/boss/BossRouteTransition'
import BossServiceWorker from '@/components/boss/BossServiceWorker'
import BossScrollShell from '@/components/boss/BossScrollShell'
import BossShellNav from '@/components/boss/BossShellNav'
import BossTabBar from '@/components/boss/shell/BossTabBar'

/**
 * Sabit iskelet: kaydırma alanı + alt sekme çubuğu. Sayfa değişince yalnızca içerik değişir;
 * iskelet (ve arkasındaki JS) cihazda önbellekte kalır.
 */
export default function BossMLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative flex h-[100dvh] flex-col overflow-hidden bg-background">
      <BossAppearanceRoot />
      <BossBridgeBootstrap />
      <BossShellNav />
      <BossServiceWorker />
      <BossOfflineBanner />
      <BossLoadErrorBanner />
      <BossLicenseGate>
        <BossScrollShell>
          <BossRouteTransition>{children}</BossRouteTransition>
        </BossScrollShell>
      </BossLicenseGate>
      <BossTabBar />
    </div>
  )
}
