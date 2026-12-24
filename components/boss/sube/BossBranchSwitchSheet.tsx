'use client'

import { useState } from 'react'
import { Check, Store } from 'lucide-react'
import { BossMBottomSheet } from '@/components/boss/BossMBottomSheet'
import { ListGroup, ListRow } from '@/components/boss/ui'
import { switchBossBranch, type BossBranch } from '@/lib/boss-branches'

type Props = {
  open: boolean
  branches: BossBranch[]
  onClose: () => void
  /** Şube değişti (oturum yeni şubeyi gösteriyor). */
  onSwitched?: (branch: BossBranch) => void
}

/** Şube seçici alt penceresi. Seçilen şubeye geçer; geçilemezse nedenini yazar. */
export function BossBranchSwitchSheet({ open, branches, onClose, onSwitched }: Props) {
  const [busyCode, setBusyCode] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const close = () => {
    if (busyCode) return
    setError(null)
    onClose()
  }

  const pick = async (branch: BossBranch) => {
    if (busyCode) return
    if (branch.isCurrent) {
      close()
      return
    }
    setError(null)
    setBusyCode(branch.code)
    const ok = await switchBossBranch(branch)
    setBusyCode(null)
    if (!ok) {
      setError('Şube değiştirilemedi. Tekrar deneyin.')
      return
    }
    onSwitched?.(branch)
    onClose()
  }

  return (
    <BossMBottomSheet
      open={open}
      title="Şube seçin"
      subtitle="Ekranlar seçtiğiniz şubenin verisini gösterir."
      onClose={close}
    >
      {error ? (
        <p role="alert" className="mb-3 rounded-[0.8rem] bg-danger/10 px-3.5 py-2.5 text-[0.82rem] font-medium text-danger">
          {error}
        </p>
      ) : null}
      <ListGroup>
        {branches.map((b) => (
          <ListRow
            key={b.code}
            icon={Store}
            iconTone={b.isCurrent ? 'primary' : 'neutral'}
            title={b.name}
            subtitle={busyCode === b.code ? 'Geçiliyor…' : b.isCurrent ? 'Şu an bu şubedesiniz' : undefined}
            value={b.isCurrent ? <Check size={18} className="text-primary" aria-label="Seçili" /> : undefined}
            chevron={false}
            onClick={() => void pick(b)}
            className={busyCode && busyCode !== b.code ? 'opacity-50' : undefined}
          />
        ))}
      </ListGroup>
    </BossMBottomSheet>
  )
}
