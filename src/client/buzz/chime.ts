/** Tiny synthesized chime — works offline and needs no audio assets. */
export function playChime(ctx: AudioContext | null, kind: 'win' | 'tap' | 'freeze') {
  if (!ctx) return
  try {
    if (ctx.state === 'suspended') void ctx.resume()
    const now = ctx.currentTime
    if (kind === 'freeze') {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sawtooth'
      osc.frequency.setValueAtTime(195, now)
      osc.frequency.exponentialRampToValueAtTime(120, now + 0.16)
      gain.gain.setValueAtTime(0.001, now)
      gain.gain.exponentialRampToValueAtTime(0.18, now + 0.015)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now)
      osc.stop(now + 0.19)
      return
    }
    const notes = kind === 'win' ? [880, 1174.66] : [660]
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(freq, now + i * 0.08)
      gain.gain.setValueAtTime(0.001, now + i * 0.08)
      gain.gain.exponentialRampToValueAtTime(0.22, now + i * 0.08 + 0.015)
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.08 + 0.22)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now + i * 0.08)
      osc.stop(now + i * 0.08 + 0.24)
    })
  } catch {
    // AudioContext may be unavailable or blocked.
  }
}
