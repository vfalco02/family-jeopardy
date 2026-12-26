export const money = (n: number) => `${n < 0 ? '-' : ''}$${Math.abs(n).toLocaleString()}`

/** Summarize connected teammate names on a team (handles unnamed buzzers cleanly). */
export const formatMembers = (members?: string[]): string => {
  if (!members || members.length === 0) return ''
  const named = members.filter((m) => m.trim().length > 0)
  const unnamed = members.length - named.length
  if (named.length === 0) return members.length === 1 ? '1 buzzer' : `${members.length} buzzers`
  return unnamed > 0 ? `${named.join(', ')} +${unnamed}` : named.join(', ')
}
