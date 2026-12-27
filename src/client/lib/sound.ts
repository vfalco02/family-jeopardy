/**
 * Studio game-show soundboard for the TV board.
 *
 * Plays custom `.mp3` clips placed in `public/sounds/` whenever present, and
 * falls back seamlessly to layered Web Audio instruments (warm filtered brass,
 * bell chimes, marimba, upright bass, and subtle studio room reverb).
 */

export type SoundEffect =
  | 'dailyDouble'
  | 'buzz'
  | 'correct'
  | 'wrong'
  | 'reveal'
  | 'timeUp'
  | 'victory'
  | 'powerUp'
  | 'sabotage'

type SoundKey = SoundEffect | 'think'

const CUSTOM_FILES: Record<SoundKey, string> = {
  dailyDouble: '/sounds/daily-double.mp3',
  buzz: '/sounds/buzz.mp3',
  correct: '/sounds/correct.mp3',
  wrong: '/sounds/wrong.mp3',
  reveal: '/sounds/reveal.mp3',
  timeUp: '/sounds/time-up.mp3',
  victory: '/sounds/victory.mp3',
  powerUp: '/sounds/power-up.mp3',
  sabotage: '/sounds/sabotage.mp3',
  think: '/sounds/think.m4a',
}

type AudioBus = {
  dry: GainNode
  wet: GainNode
}

let ctx: AudioContext | null = null
let bus: AudioBus | null = null
let preloadPromise: Promise<void> | null = null
const customBuffers = new Map<SoundKey, AudioBuffer | null>()

function buildReverbImpulse(c: AudioContext, seconds = 0.85, decay = 2.8): AudioBuffer {
  const rate = c.sampleRate
  const length = Math.floor(rate * seconds)
  const impulse = c.createBuffer(2, length, rate)
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch)
    for (let i = 0; i < length; i++) {
      const env = Math.pow(1 - i / length, decay)
      data[i] = (Math.random() * 2 - 1) * env
    }
  }
  return impulse
}

function getCtx(): AudioContext | null {
  if (typeof AudioContext === 'undefined') return null
  if (!ctx) {
    ctx = new AudioContext()
    const comp = ctx.createDynamicsCompressor()
    comp.threshold.value = -14
    comp.knee.value = 18
    comp.ratio.value = 4
    comp.attack.value = 0.005
    comp.release.value = 0.16
    comp.connect(ctx.destination)

    const dry = ctx.createGain()
    dry.gain.value = 0.88
    dry.connect(comp)

    const wet = ctx.createGain()
    wet.gain.value = 0.22
    const convolver = ctx.createConvolver()
    convolver.buffer = buildReverbImpulse(ctx)
    wet.connect(convolver)
    convolver.connect(comp)

    bus = { dry, wet }
  }
  if (ctx.state === 'suspended') void ctx.resume().catch(() => {})
  if (!preloadPromise) {
    preloadPromise = preloadCustomSounds(ctx)
  }
  return ctx
}

async function preloadCustomSounds(c: AudioContext): Promise<void> {
  const entries = Object.entries(CUSTOM_FILES) as [SoundKey, string][]
  await Promise.all(
    entries.map(async ([key, url]) => {
      try {
        const res = await fetch(url)
        const ct = res.headers.get('content-type') ?? ''
        // Ignore SPA HTML fallbacks or 404s.
        if (
          !res.ok ||
          (!ct.startsWith('audio/') && !ct.includes('video/mp4') && !ct.includes('octet-stream'))
        ) {
          customBuffers.set(key, null)
          return
        }
        const buf = await res.arrayBuffer()
        const decoded = await c.decodeAudioData(buf)
        customBuffers.set(key, decoded)
      } catch {
        customBuffers.set(key, null)
      }
    }),
  )
}

export function unlockAudio(): void {
  getCtx()
}

function connectOut(node: AudioNode, b: AudioBus, reverbAmount = 0.35) {
  node.connect(b.dry)
  if (reverbAmount > 0) {
    const send = node.context.createGain()
    send.gain.value = reverbAmount
    node.connect(send)
    send.connect(b.wet)
  }
}

/** Bright game-show bell / glockenspiel note with harmonic shimmer. */
function bellNote(
  c: AudioContext,
  b: AudioBus,
  freq: number,
  offset: number,
  dur: number,
  vol = 0.2,
) {
  const now = c.currentTime + offset
  const master = c.createGain()
  master.gain.setValueAtTime(0.0001, now)
  master.gain.linearRampToValueAtTime(vol, now + 0.008)
  master.gain.exponentialRampToValueAtTime(0.0001, now + dur)
  connectOut(master, b, 0.5)

  const partials: [number, OscillatorType, number][] = [
    [1, 'sine', 0.72],
    [2, 'triangle', 0.2],
    [3.01, 'sine', 0.08],
  ]
  for (const [mult, type, amp] of partials) {
    const osc = c.createOscillator()
    const g = c.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(freq * mult, now)
    g.gain.setValueAtTime(amp, now)
    if (mult > 1) g.gain.exponentialRampToValueAtTime(0.001, now + dur * 0.55)
    osc.connect(g)
    g.connect(master)
    osc.start(now)
    osc.stop(now + dur + 0.03)
  }
}

/** Warm filtered studio brass voice (two detuned sawtooths + low-pass envelope). */
function brassVoice(
  c: AudioContext,
  b: AudioBus,
  freq: number,
  offset: number,
  dur: number,
  vol = 0.16,
  opts?: { freqEnd?: number; cutoff?: number; vibrato?: boolean },
) {
  const now = c.currentTime + offset
  const filter = c.createBiquadFilter()
  filter.type = 'lowpass'
  filter.Q.value = 1.6
  const peak = opts?.cutoff ?? Math.min(3200, freq * 6.5)
  filter.frequency.setValueAtTime(freq * 1.4, now)
  filter.frequency.exponentialRampToValueAtTime(peak, now + 0.045)
  filter.frequency.exponentialRampToValueAtTime(Math.max(320, peak * 0.42), now + dur)

  const env = c.createGain()
  env.gain.setValueAtTime(0.0001, now)
  env.gain.linearRampToValueAtTime(vol, now + 0.025)
  env.gain.setValueAtTime(vol * 0.85, now + Math.max(0.03, dur - 0.08))
  env.gain.exponentialRampToValueAtTime(0.0001, now + dur)

  filter.connect(env)
  connectOut(env, b, 0.42)

  let lfo: OscillatorNode | null = null
  let lfoGain: GainNode | null = null
  if (opts?.vibrato) {
    lfo = c.createOscillator()
    lfoGain = c.createGain()
    lfo.frequency.value = 5.4
    lfoGain.gain.value = freq * 0.018
    lfo.connect(lfoGain)
    lfo.start(now + 0.08)
    lfo.stop(now + dur + 0.03)
  }

  for (const detune of [-7, 7]) {
    const osc = c.createOscillator()
    osc.type = 'sawtooth'
    osc.detune.value = detune
    osc.frequency.setValueAtTime(freq, now)
    if (opts?.freqEnd !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(opts.freqEnd, now + dur)
    }
    if (lfoGain) lfoGain.connect(osc.frequency)
    osc.connect(filter)
    osc.start(now)
    osc.stop(now + dur + 0.03)
  }
}

/** Woody marimba mallet strike for playful TV quiz rhythms. */
function marimbaNote(
  c: AudioContext,
  b: AudioBus,
  freq: number,
  offset: number,
  dur = 0.24,
  vol = 0.16,
) {
  const now = c.currentTime + offset
  const body = c.createOscillator()
  const bodyGain = c.createGain()
  body.type = 'sine'
  body.frequency.setValueAtTime(freq, now)
  bodyGain.gain.setValueAtTime(0.0001, now)
  bodyGain.gain.linearRampToValueAtTime(vol, now + 0.005)
  bodyGain.gain.exponentialRampToValueAtTime(0.0001, now + dur)
  body.connect(bodyGain)
  connectOut(bodyGain, b, 0.3)
  body.start(now)
  body.stop(now + dur + 0.02)

  // Subtle 4th-harmonic wooden mallet transient
  const knock = c.createOscillator()
  const knockGain = c.createGain()
  knock.type = 'triangle'
  knock.frequency.setValueAtTime(freq * 4, now)
  knockGain.gain.setValueAtTime(vol * 0.32, now)
  knockGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.028)
  knock.connect(knockGain)
  knockGain.connect(b.dry)
  knock.start(now)
  knock.stop(now + 0.035)
}

/** Warm plucked upright-bass note for the Final Jeopardy groove. */
function bassPluck(c: AudioContext, b: AudioBus, freq: number, offset: number, dur = 0.32, vol = 0.16) {
  const now = c.currentTime + offset
  const osc = c.createOscillator()
  const filter = c.createBiquadFilter()
  const gain = c.createGain()
  osc.type = 'triangle'
  osc.frequency.setValueAtTime(freq, now)
  filter.type = 'lowpass'
  filter.frequency.setValueAtTime(520, now)
  filter.frequency.exponentialRampToValueAtTime(180, now + dur)
  gain.gain.setValueAtTime(0.0001, now)
  gain.gain.linearRampToValueAtTime(vol, now + 0.01)
  gain.gain.exponentialRampToValueAtTime(0.0001, now + dur)
  osc.connect(filter)
  filter.connect(gain)
  connectOut(gain, b, 0.1)
  osc.start(now)
  osc.stop(now + dur + 0.02)
}

/** Short filtered noise transient (woodblock tick, buzzer click). */
function noiseClick(
  c: AudioContext,
  b: AudioBus,
  offset: number,
  dur = 0.03,
  centerFreq = 1800,
  vol = 0.09,
) {
  const now = c.currentTime + offset
  const samples = Math.max(1, Math.floor(c.sampleRate * dur))
  const buf = c.createBuffer(1, samples, c.sampleRate)
  const data = buf.getChannelData(0)
  for (let i = 0; i < samples; i++) {
    data[i] = (Math.random() * 2 - 1) * (1 - i / samples)
  }
  const src = c.createBufferSource()
  src.buffer = buf
  const filter = c.createBiquadFilter()
  filter.type = 'bandpass'
  filter.frequency.value = centerFreq
  filter.Q.value = 3.2
  const gain = c.createGain()
  gain.gain.setValueAtTime(vol, now)
  gain.gain.exponentialRampToValueAtTime(0.0001, now + dur)
  src.connect(filter)
  filter.connect(gain)
  connectOut(gain, b, 0.18)
  src.start(now)
}

/** FM laser-pew sweep used in the Daily Double burst. */
function laserPew(c: AudioContext, b: AudioBus, startFreq: number, endFreq: number, offset: number, dur = 0.12) {
  const now = c.currentTime + offset
  const osc = c.createOscillator()
  const mod = c.createOscillator()
  const modGain = c.createGain()
  const gain = c.createGain()

  osc.type = 'sine'
  osc.frequency.setValueAtTime(startFreq, now)
  osc.frequency.exponentialRampToValueAtTime(endFreq, now + dur)

  mod.type = 'triangle'
  mod.frequency.setValueAtTime(startFreq * 1.5, now)
  modGain.gain.setValueAtTime(startFreq * 0.45, now)
  modGain.gain.exponentialRampToValueAtTime(10, now + dur)

  gain.gain.setValueAtTime(0.0001, now)
  gain.gain.linearRampToValueAtTime(0.16, now + 0.01)
  gain.gain.exponentialRampToValueAtTime(0.0001, now + dur)

  mod.connect(modGain)
  modGain.connect(osc.frequency)
  osc.connect(gain)
  connectOut(gain, b, 0.45)

  osc.start(now)
  mod.start(now)
  osc.stop(now + dur + 0.02)
  mod.stop(now + dur + 0.02)
}

function playCustomBuffer(c: AudioContext, b: AudioBus, buffer: AudioBuffer, loop = false, volume = 0.9) {
  const src = c.createBufferSource()
  src.buffer = buffer
  src.loop = loop
  const g = c.createGain()
  g.gain.value = volume
  src.connect(g)
  g.connect(b.dry)
  src.start()
  return { src, gain: g }
}

export function playSound(effect: SoundEffect): void {
  const c = getCtx()
  if (!c || !bus) return
  try {
    const custom = customBuffers.get(effect)
    if (custom) {
      playCustomBuffer(c, bus, custom)
      return
    }

    switch (effect) {
      case 'dailyDouble': {
        // Classic game-show sweeping laser bursts rising into a sparkling chord!
        const sweeps: [number, number][] = [
          [1100, 520],
          [1240, 600],
          [1420, 680],
          [1650, 780],
          [1900, 920],
          [2200, 1080],
        ]
        sweeps.forEach(([hi, lo], i) => laserPew(c, bus!, hi, lo, i * 0.072, 0.13))
        // Big celebratory chord landing at the peak
        const peak = 0.44
        brassVoice(c, bus, 261.63, peak, 0.55, 0.13)
        brassVoice(c, bus, 329.63, peak, 0.55, 0.12)
        brassVoice(c, bus, 392.0, peak, 0.55, 0.12)
        bellNote(c, bus, 1046.5, peak, 0.65, 0.18)
        bellNote(c, bus, 1318.51, peak + 0.05, 0.6, 0.15)
        bellNote(c, bus, 1567.98, peak + 0.1, 0.6, 0.16)
        break
      }

      case 'buzz':
        // Crisp studio podium click + bright fifth chime
        noiseClick(c, bus, 0, 0.025, 2200, 0.14)
        bellNote(c, bus, 987.77, 0, 0.22, 0.2)
        bellNote(c, bus, 1318.51, 0.045, 0.34, 0.22)
        break

      case 'correct':
        // Sparkling major-9th game-show arpeggio
        bellNote(c, bus, 523.25, 0, 0.28, 0.18)
        bellNote(c, bus, 659.25, 0.065, 0.3, 0.19)
        bellNote(c, bus, 783.99, 0.13, 0.34, 0.2)
        bellNote(c, bus, 1046.5, 0.195, 0.52, 0.22)
        bellNote(c, bus, 1174.66, 0.25, 0.46, 0.12)
        break

      case 'wrong':
        // Classic comedic brass "wah-wah" trombone slide
        brassVoice(c, bus, 233.08, 0, 0.26, 0.16, { freqEnd: 220.0, cutoff: 1150 })
        brassVoice(c, bus, 207.65, 0.27, 0.48, 0.17, { freqEnd: 174.61, cutoff: 950, vibrato: true })
        break

      case 'reveal':
        // Gentle studio harp/bell reveal
        bellNote(c, bus, 587.33, 0, 0.28, 0.14)
        bellNote(c, bus, 880.0, 0.07, 0.34, 0.15)
        bellNote(c, bus, 1174.66, 0.14, 0.45, 0.13)
        break

      case 'timeUp':
        // Classic 3-blast studio time's-up horn
        ;[0, 0.18, 0.36].forEach((off, i) => {
          const isLast = i === 2
          const dur = isLast ? 0.34 : 0.12
          const f1 = isLast ? 311.13 : 392.0
          const f2 = isLast ? 233.08 : 293.66
          brassVoice(c, bus!, f1, off, dur, 0.15, { cutoff: 1500 })
          brassVoice(c, bus!, f2, off, dur, 0.12, { cutoff: 1200 })
        })
        break

      case 'victory': {
        // Triumphant brass + bell champion fanfare
        const melody: [number, number, number][] = [
          [523.25, 0.0, 0.16],
          [659.25, 0.11, 0.16],
          [783.99, 0.22, 0.18],
          [1046.5, 0.34, 0.28],
          [783.99, 0.56, 0.15],
          [1046.5, 0.7, 0.85],
        ]
        for (const [f, off, dur] of melody) {
          bellNote(c, bus, f, off, dur + 0.15, 0.2)
          brassVoice(c, bus, f * 0.5, off, dur, 0.11)
        }
        // Warm sustained final C major chord + bass root
        bassPluck(c, bus, 130.81, 0.7, 0.9, 0.22)
        brassVoice(c, bus, 261.63, 0.7, 0.95, 0.12)
        brassVoice(c, bus, 329.63, 0.7, 0.95, 0.11)
        brassVoice(c, bus, 392.0, 0.7, 0.95, 0.11)
        bellNote(c, bus, 1318.51, 0.76, 0.85, 0.14)
        bellNote(c, bus, 1567.98, 0.82, 0.85, 0.15)
        break
      }

      case 'powerUp': {
        // Sparkling arcade boost arpeggio + upward shimmer
        laserPew(c, bus, 520, 1480, 0, 0.14)
        bellNote(c, bus, 659.25, 0.04, 0.24, 0.17)
        bellNote(c, bus, 880.0, 0.1, 0.28, 0.19)
        bellNote(c, bus, 1318.51, 0.16, 0.42, 0.21)
        break
      }

      case 'sabotage': {
        // Mischievous icy zap + playful downward sting
        laserPew(c, bus, 1950, 380, 0, 0.18)
        laserPew(c, bus, 1450, 260, 0.1, 0.2)
        brassVoice(c, bus, 261.63, 0.14, 0.34, 0.15, { freqEnd: 185.0, cutoff: 1400 })
        break
      }
    }
  } catch {
    /* ignore audio errors */
  }
}

// --- Final Jeopardy 30-second Think Music loop ---

let thinkTimer: ReturnType<typeof setInterval> | null = null
let thinkCustomNode: { src: AudioBufferSourceNode; gain: GainNode } | null = null
let thinkStep = 0
let thinkUrgent = false
let thinkRunId = 0
let thinkStarting = false

// Original playful 16-step (4-bar) TV-quiz marimba + upright bass groove (C major / A minor)
const THINK_MELODY: (number | null)[] = [
  523.25, null, 659.25, 587.33,
  523.25, 392.0, 440.0, null,
  493.88, null, 587.33, 523.25,
  440.0, 392.0, 329.63, null,
  523.25, null, 659.25, 783.99,
  659.25, 587.33, 523.25, null,
  587.33, 523.25, 493.88, 440.0,
  392.0, null, 523.25, null,
]

const THINK_BASS: (number | null)[] = [
  130.81, null, null, null,
  196.0, null, null, null,
  146.83, null, null, null,
  196.0, null, null, null,
  130.81, null, null, null,
  164.81, null, null, null,
  174.61, null, 196.0, null,
  130.81, null, 196.0, null,
]

function startSynthThinkLoop() {
  if (!ctx || !bus || thinkTimer) return
  thinkStep = 0
  const tick = () => {
    if (!ctx || !bus) return
    const idx = thinkStep % THINK_MELODY.length
    const mel = THINK_MELODY[idx]
    const bass = THINK_BASS[idx]

    if (mel) marimbaNote(ctx, bus, mel, 0.01, 0.22, 0.11)
    if (bass) bassPluck(ctx, bus, bass, 0.01, 0.34, 0.14)
    // Gentle clock tick on every beat (doubles in the final 5 seconds for tension)
    if (idx % 2 === 0 || thinkUrgent) {
      noiseClick(ctx, bus, 0.01, 0.02, idx % 4 === 0 ? 2100 : 1450, thinkUrgent ? 0.075 : 0.045)
    }
    thinkStep += 1
  }

  tick()
  thinkTimer = setInterval(tick, 245)
}

export function startThinkMusic(urgent = false): void {
  thinkUrgent = urgent
  if (thinkTimer || thinkCustomNode || thinkStarting) return
  const c = getCtx()
  if (!c || !bus) return

  const playLoaded = (runId: number) => {
    if (runId !== thinkRunId || !ctx || !bus) return
    const custom = customBuffers.get('think')
    if (custom) {
      try {
        thinkCustomNode = playCustomBuffer(ctx, bus, custom, true, 0.85)
        return
      } catch {
        thinkCustomNode = null
      }
    }
    startSynthThinkLoop()
  }

  const runId = ++thinkRunId
  if (customBuffers.has('think')) {
    playLoaded(runId)
    return
  }

  // Wait for custom think track preload on cold boot before falling back to synth.
  thinkStarting = true
  void (preloadPromise ?? Promise.resolve()).finally(() => {
    thinkStarting = false
    playLoaded(runId)
  })
}

export function setThinkUrgent(urgent: boolean): void {
  thinkUrgent = urgent
}

export function stopThinkMusic(): void {
  thinkRunId += 1
  thinkStarting = false
  if (thinkTimer) {
    clearInterval(thinkTimer)
    thinkTimer = null
  }
  if (thinkCustomNode) {
    try {
      if (ctx) {
        const now = ctx.currentTime
        thinkCustomNode.gain.gain.setTargetAtTime(0.0001, now, 0.04)
        thinkCustomNode.src.stop(now + 0.16)
      } else {
        thinkCustomNode.src.stop()
      }
    } catch {
      /* ignore */
    }
    thinkCustomNode = null
  }
}
