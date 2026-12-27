import type { CluePowers } from '../../../shared/types.js'

export function PowerBadges({ id, powers }: { id: string; powers: CluePowers | null }) {
  if (!powers) return null
  const tags: string[] = []
  if (powers.doubled.includes(id)) tags.push('🔥2×')
  if (powers.shielded.includes(id)) tags.push('🛡️')
  if (powers.halved.includes(id)) tags.push('✂️½')
  if (powers.hinted.includes(id)) tags.push('💡')
  if (powers.skipped.includes(id)) tags.push('🧊')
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
