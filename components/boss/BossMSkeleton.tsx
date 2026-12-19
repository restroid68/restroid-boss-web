import { cn } from '@/lib/utils'

function Bone({ className }: { className?: string }) {
  return <div className={cn('boss-skeleton rounded-lg', className)} />
}

export function BossMSkeletonKpiRow() {
  return (
    <div className="grid grid-cols-2 gap-3 px-4">
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="flex flex-col gap-2.5 rounded-2xl bg-card p-4">
          <Bone className="h-3 w-16" />
          <Bone className="h-6 w-24" />
        </div>
      ))}
    </div>
  )
}

export function BossMSkeletonList({ rows = 4 }: { rows?: number }) {
  return (
    <div className="mx-4 overflow-hidden rounded-2xl bg-card">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center gap-3 border-t border-border/70 px-4 py-3 first:border-t-0">
          <Bone className="h-9 w-9 shrink-0 rounded-[0.7rem]" />
          <div className="flex flex-1 flex-col gap-2">
            <Bone className="h-3.5 w-32" />
            <Bone className="h-2.5 w-20" />
          </div>
          <Bone className="h-4 w-14" />
        </div>
      ))}
    </div>
  )
}

export function BossMSkeletonCard() {
  return (
    <div className="mx-4 flex flex-col gap-3 rounded-2xl bg-card p-4">
      <Bone className="h-4 w-24" />
      <Bone className="h-28 w-full rounded-xl" />
    </div>
  )
}

/** İlk açılış: içerik gelene kadar sayfa iskeleti (tam ekran bekleme yok). */
export function BossMSkeletonPage() {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-hidden pt-5" aria-busy="true" aria-label="Yükleniyor">
      <div className="px-4">
        <Bone className="h-8 w-44" />
      </div>
      <div className="mx-4 rounded-2xl bg-card p-5">
        <Bone className="h-3 w-20" />
        <Bone className="mt-3 h-10 w-48" />
        <Bone className="mt-4 h-3 w-full" />
      </div>
      <BossMSkeletonKpiRow />
      <BossMSkeletonList rows={4} />
    </div>
  )
}
