/**
 * Zero-dependency Web Audio synthesizer for TV game-show sound effects.
 * Works 100% offline with no audio assets to load.
 */

let ctx: AudioContext | null = null

function getCtx(): AudioContext | null {
  if (typeof AudioContext === 'undefined') return null
  if (!ctx) ctx = new AudioContext()
  if (ctx.state === 'suspended') void ctx.resume().catch(() => {})
  return ctx
}

export function unlockAudio(): void {
  getCtx()
}

function tone(
  c: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  type: OscillatorType = 'triangle',
  volume = 0.2,
  freqEnd?: number,
) {
  const now = c.currentTime + startOffset
  const osc = c.createOscillator()
  const gain = c.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(freq, now)
  if (freqEnd !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(freqEnd, now + duration)
  }
  gain.gain.setValueAtTime(0.0001, now)
  gain.gain.exponentialRampToValueAtTime(volume, now + 0.015)
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration)
  osc.connect(gain)
  gain.connect(c.destination)
  osc.start(now)
  osc.stop(now + duration + 0.02)
}

export type SoundEffect =
  | 'dailyDouble'
  | 'buzz'
  | 'correct'
  | 'wrong'
  | 'reveal'
  | 'timeUp'
  | 'victory'

export function playSound(effect: SoundEffect): void {
  const c = getCtx()
  if (!c) return
  try {
    switch (effect) {
      case 'dailyDouble':
        // Classic rising studio laser/chime fanfare
        ;[523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98].forEach((f, i) => {
          tone(c, f, i * 0.065, 0.22, 'sawtooth', 0.12, f * 1.04)
          tone(c, f * 0.5, i * 0.065, 0.24, 'triangle', 0.14)
        })
        break

      case 'buzz':
        tone(c, 987.77, 0, 0.12, 'triangle', 0.22)
        tone(c, 1318.51, 0.055, 0.2, 'triangle', 0.22)
        break

      case 'correct':
        tone(c, 523.25, 0, 0.14, 'triangle', 0.18)
        tone(c, 659.25, 0.07, 0.16, 'triangle', 0.18)
        tone(c, 783.99, 0.14, 0.26, 'triangle', 0.2)
        break

      case 'wrong':
        tone(c, 185, 0, 0.18, 'sawtooth', 0.14)
        tone(c, 145, 0.16, 0.28, 'sawtooth', 0.15)
        break

      case 'reveal':
        tone(c, 587.33, 0, 0.16, 'sine', 0.15)
        tone(c, 880, 0.08, 0.22, 'sine', 0.14)
        break

      case 'timeUp':
        // Classic three short time's-up beeps
        tone(c, 440, 0, 0.1, 'square', 0.12)
        tone(c, 440, 0.16, 0.1, 'square', 0.12)
        tone(c, 330, 0.32, 0.28, 'square', 0.14)
        break

      case 'victory':
        ;[523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5].forEach((f, i) => {
          const offsets = [0, 0.1, 0.2, 0.32, 0.48, 0.58]
          const durs = [0.12, 0.12, 0.14, 0.22, 0.12, 0.5]
          tone(c, f, offsets[i]!, durs[i]!, 'triangle', 0.2)
        })
        break
    }
  } catch {
    /* ignore audio errors */
  }
}
