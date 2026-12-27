import type { CluePowers, Player, PowerEvent } from '../../../shared/types.js'

export const powerToastText = (
  ev: PowerEvent,
): { icon: string; text: string; tone: 'boost' | 'mischief' } => {
  switch (ev.kind) {
    case 'hint':
      return { icon: '💡', text: `${ev.byName} unlocked a private HINT!`, tone: 'boost' }
    case 'shield':
      return { icon: '🛡️', text: `${ev.byName} raised a SHIELD!`, tone: 'boost' }
    case 'double':
      return { icon: '🔥', text: `${ev.byName} activated 2× DOUBLE!`, tone: 'boost' }
    case 'skip':
      return { icon: '🧊', text: `${ev.byName} FROZE ${ev.targetName ?? 'opponent'} OUT!`, tone: 'mischief' }
    case 'halve':
      return { icon: '✂️', text: `${ev.byName} CUT ${ev.targetName ?? 'opponent'} in HALF!`, tone: 'mischief' }
  }
}

export function PowerStrip({ powers, players }: { powers: CluePowers; players: Player[] }) {
  const byId = new Map(players.map((p) => [p.id, p.name]))
  const chips: { key: string; cls: string; text: string }[] = []
  for (const id of powers.skipped) {
    chips.push({ key: `skip-${id}`, cls: 'mischief', text: `🧊 ${byId.get(id) ?? '?'} Frozen Out` })
  }
  for (const id of powers.halved) {
    chips.push({ key: `halve-${id}`, cls: 'mischief', text: `✂️ ${byId.get(id) ?? '?'} ½ Bet` })
  }
  for (const id of powers.doubled) {
    chips.push({ key: `double-${id}`, cls: 'boost', text: `🔥 ${byId.get(id) ?? '?'} 2×` })
  }
  for (const id of powers.shielded) {
    chips.push({ key: `shield-${id}`, cls: 'boost', text: `🛡️ ${byId.get(id) ?? '?'} Shield` })
  }
  for (const id of powers.hinted) {
    chips.push({ key: `hint-${id}`, cls: 'hint', text: `💡 ${byId.get(id) ?? '?'} Hint` })
  }
  if (chips.length === 0) return null
  return (
    <div className="power-strip">
      {chips.map((c) => (
        <span key={c.key} className={`power-chip ${c.cls}`}>
          {c.text}
        </span>
      ))}
    </div>
  )
}
