import type { CluePowers, Player } from '../../../shared/types.js'

const formatFreezeSec = (ms: number): string =>
  ms % 1000 === 0 ? `${ms / 1000}s` : `${(ms / 1000).toFixed(1)}s`

export function PowerBadges({ id, powers }: { id: string; powers: CluePowers | null }) {
  if (!powers) return null
  const tags: string[] = []
  if (powers.doubled.includes(id)) tags.push('🔥2×')
  if (powers.shielded.includes(id)) tags.push('🛡️')
  if (powers.halved.includes(id)) tags.push('✂️½')
  if (powers.hinted.includes(id)) tags.push('💡')
  if (powers.skipped.includes(id)) tags.push('🧊')
  const freezeMs = powers.freezeOnOpen?.[id] ?? 0
  if (freezeMs > 0) tags.push(`❄️${formatFreezeSec(freezeMs)}`)
  if (tags.length === 0) return null
  return (
    <>
      {tags.map((t) => (
        <span key={t} className="power-mini">
          {t}
        </span>
      ))}
    </>
  )
}

export function CluePowerBadges({
  powers,
  players,
}: {
  powers: CluePowers | null
  players: Player[]
}) {
  if (!powers) return null
  const badges: { key: string; label: string; tone: 'boost' | 'mischief' | 'info' }[] = []

  if (powers.swapped) {
    badges.push({ key: 'swapped', label: '🔄 Clue Swapped', tone: 'info' })
  }

  const mult = powers.valueMultiplier ?? 1
  if (mult !== 1) {
    const pct = Math.round((mult - 1) * 100)
    const sign = pct > 0 ? `+${pct}%` : `−${Math.abs(pct)}%`
    badges.push({
      key: 'value-shift',
      label: `📊 Value ${sign}`,
      tone: mult > 1 ? 'boost' : 'mischief',
    })
  }

  for (const [pid, ms] of Object.entries(powers.freezeOnOpen ?? {})) {
    if (!ms || ms <= 0) continue
    const name = players.find((p) => p.id === pid)?.name ?? 'Player'
    badges.push({
      key: `freeze-${pid}`,
      label: `❄️ Frozen (${formatFreezeSec(ms)}): ${name}`,
      tone: 'mischief',
    })
  }

  if (badges.length === 0) return null

  return (
    <div className="clue-power-strip" aria-label="Active clue modifiers">
      {badges.map((b) => (
        <span key={b.key} className={`clue-power-pill ${b.tone}`}>
          {b.label}
        </span>
      ))}
    </div>
  )
}
