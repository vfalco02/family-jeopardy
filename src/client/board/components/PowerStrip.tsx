import type { CluePowers, Player, PowerEvent } from '../../../shared/types.js'

export const powerToastText = (
  ev: PowerEvent,
): { icon: string; text: string; tone: 'boost' | 'mischief' } => {
  switch (ev.kind) {
    case 'hint':
      return { icon: '💡', text: `${ev.byName} unlocked a private Hint!`, tone: 'boost' }
    case 'freeze':
      return {
        icon: '❄️',
        text: `${ev.byName} FROZE ${ev.targetName ?? 'opponent'}'s buzzer for 3s!`,
        tone: 'mischief',
      }
    case 'valueShift':
      return {
        icon: '📊',
        text: `${ev.byName} shifted the value ${ev.detail ?? '+50%'}!`,
        tone: 'boost',
      }
    case 'shield':
      return { icon: '🛡️', text: `${ev.byName} activated a Shield!`, tone: 'boost' }
    case 'swap':
      return { icon: '🔄', text: `${ev.byName} SWAPPED the clue!`, tone: 'boost' }
    case 'halve':
      return {
        icon: '✂️',
        text: `${ev.byName} cut ${ev.targetName ?? 'opponent'}'s bet in HALF!`,
        tone: 'mischief',
      }
    case 'double':
      return { icon: '🔥', text: `${ev.byName} went 2× DOUBLE!`, tone: 'boost' }
    case 'skip':
      return {
        icon: '🧊',
        text: `${ev.byName} made ${ev.targetName ?? 'opponent'} SIT OUT!`,
        tone: 'mischief',
      }
    case 'trapFreeze':
      return {
        icon: '🪤',
        text: ev.detail
          ? `${ev.byName} sprung a Freeze Trap! ${ev.detail}`
          : `${ev.byName} sprung a Freeze Trap!`,
        tone: 'mischief',
      }
    case 'trapSteal':
      return {
        icon: '🏴‍☠️',
        text: ev.detail
          ? `${ev.byName} sprung a Steal 25% Trap! ${ev.detail}`
          : `${ev.byName} sprung a Steal 25% Trap!`,
        tone: 'mischief',
      }
    case 'trapHalve':
      return {
        icon: '💥',
        text: ev.detail
          ? `${ev.byName} sprung a Lose 50% Trap! ${ev.detail}`
          : `${ev.byName} sprung a Lose 50% Trap!`,
        tone: 'mischief',
      }
    case 'hijack':
      return {
        icon: '🔀',
        text: `${ev.byName} HIJACKED the pick!`,
        tone: 'mischief',
      }
  }
}

export function PowerStrip({ powers, players }: { powers: CluePowers; players: Player[] }) {
  const byId = new Map(players.map((p) => [p.id, p.name]))
  const chips: { key: string; cls: string; text: string }[] = []
  if (powers.swapped) {
    chips.push({ key: 'swapped', cls: 'boost', text: '🔄 SWAPPED' })
  }
  if (powers.valueMultiplier && powers.valueMultiplier !== 1) {
    const pct = Math.round((powers.valueMultiplier - 1) * 100)
    const label = pct > 0 ? `+${pct}%` : `−${Math.abs(pct)}%`
    chips.push({
      key: 'value-shift',
      cls: pct > 0 ? 'boost' : 'mischief',
      text: `📊 VALUE ${label}`,
    })
  }
  for (const [id, ms] of Object.entries(powers.freezeOnOpen ?? {})) {
    if (ms > 0) {
      chips.push({
        key: `freeze-${id}`,
        cls: 'mischief',
        text: `❄️ FROZEN: ${byId.get(id) ?? '?'}`,
      })
    }
  }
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
