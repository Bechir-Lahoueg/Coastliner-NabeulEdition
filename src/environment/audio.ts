import { Vector3, type Camera } from 'three'
import { clamp, randomStream, smooth } from '../core/math.ts'
import type { Vessel } from '../boat/vessel.ts'
import type { Encounters } from '../water/encounters.ts'

// The apocalypse cinematic's sound (features.md §6): a low rumble and a
// sub-bass swell under the storm. All 0..1.
export interface CinemaMix {
  rumble: number
  sub: number
}

type Noise = {
  filter: BiquadFilterNode
  gain: GainNode
  source: AudioBufferSourceNode
}

// All audio is generated locally. Stereo, slightly offset beds prevent
// the surf and the rain occupying the same space as the motor and thunder.
class Mixer {
  readonly context: AudioContext
  private readonly master: GainNode
  private readonly sub: GainNode
  private readonly subs: OscillatorNode[] = []
  private readonly dry: AudioBuffer
  private readonly rumble: AudioBuffer
  private readonly rain: Noise
  private readonly gust: Noise
  private readonly wash: Noise
  private readonly hiss: Noise
  private readonly undertow: Noise
  private readonly distant: GainNode
  private readonly calls: OscillatorNode[] = []
  private readonly below: StereoPannerNode
  private readonly motor: GainNode
  private readonly bow: StereoPannerNode
  private readonly stern: StereoPannerNode
  private readonly sky: StereoPannerNode
  private readonly right = new Vector3()
  private readonly offset = new Vector3()
  private readonly harmonics: OscillatorNode[] = []
  private readonly rand = randomStream(952)
  private lastImpact = -2
  constructor() {
    const ctx = (this.context = new AudioContext({ latencyHint: 'interactive' }))
    // Opening the system device can take hundreds of milliseconds. Prepare it
    // alongside the textures, but leave every source stopped until a gesture.
    if (ctx.state === 'running') void ctx.suspend()
    this.master = ctx.createGain()
    const limiter = ctx.createDynamicsCompressor()
    limiter.threshold.value = -14
    limiter.knee.value = 10
    limiter.ratio.value = 4
    limiter.attack.value = 0.003
    limiter.release.value = 0.36
    this.master.gain.value = 0
    this.master.connect(limiter).connect(ctx.destination)
    this.sub = ctx.createGain()
    this.sub.gain.value = 0
    this.sub.connect(this.master)
    for (const [hz, volume] of [[36, 1], [54, 0.35]] as const) {
      const osc = ctx.createOscillator(),
        level = ctx.createGain()
      osc.frequency.value = hz
      level.gain.value = volume
      osc.connect(level).connect(this.sub)
      this.subs.push(osc)
    }
    this.bow = ctx.createStereoPanner()
    this.stern = ctx.createStereoPanner()
    this.sky = ctx.createStereoPanner()
    this.below = ctx.createStereoPanner()
    for (const source of [this.bow, this.stern, this.sky, this.below]) source.connect(this.master)
    this.dry = ctx.createBuffer(2, ctx.sampleRate * 6, ctx.sampleRate)
    this.rumble = ctx.createBuffer(2, ctx.sampleRate * 6, ctx.sampleRate)
    for (let ch = 0; ch < 2; ch++) {
      const white = this.dry.getChannelData(ch),
        brown = this.rumble.getChannelData(ch)
      let last = 0
      for (let i = 0; i < white.length; i++) {
        white[i] = this.rand() * 2 - 1
        last = last * 0.988 + white[i] * 0.069
        brown[i] = last
      }
      // Cross-fade the wrap point for the low-frequency layer.
      const jump = brown[brown.length - 1] - brown[0]
      for (let i = 0; i < 256; i++) brown[i] += jump * (1 - i / 256) ** 2
    }
    this.rain = this.noise(this.dry, 4210, 'bandpass', 0.52)
    this.gust = this.noise(this.rumble, 340, 'bandpass', 1.08)
    this.wash = this.noise(this.rumble, 114, 'lowpass', 0.7, this.stern)
    this.hiss = this.noise(this.dry, 1170, 'bandpass', 0.82, this.bow)
    this.undertow = this.noise(this.rumble, 77, 'lowpass', 1.14)
    this.distant = ctx.createGain()
    this.distant.gain.value = 0
    this.distant.connect(this.below)
    for (const gain of [1, 0.51, 0.14]) {
      const osc = ctx.createOscillator()
      const level = ctx.createGain()
      level.gain.value = gain
      osc.connect(level).connect(this.distant)
      this.calls.push(osc)
    }
    this.motor = ctx.createGain()
    this.motor.gain.value = 0
    this.motor.connect(this.stern)
    for (const volume of [0.3, 0.22, 0.11, 0.067, 0.039]) {
      const osc = ctx.createOscillator(),
        level = ctx.createGain()
      osc.frequency.value = 48
      level.gain.value = volume
      osc.connect(level).connect(this.motor)
      this.harmonics.push(osc)
    }
  }

  start() {
    for (const bed of [this.rain, this.gust, this.wash, this.hiss, this.undertow])
      bed.source.start(0, this.rand() * 5)
    for (const osc of this.harmonics) osc.start()
    for (const osc of this.subs) osc.start()
    for (const osc of this.calls) osc.start()
  }

  private noise(
    buffer: AudioBuffer,
    frequency: number,
    type: BiquadFilterType,
    q: number,
    bus: AudioNode = this.master,
  ): Noise {
    const ctx = this.context
    const source = ctx.createBufferSource()
    const filter = ctx.createBiquadFilter()
    const gain = ctx.createGain()
    gain.gain.value = 0
    filter.type = type
    filter.frequency.value = frequency
    filter.Q.value = q
    source.buffer = buffer
    source.loop = true
    source.connect(filter).connect(gain).connect(bus)
    return { filter, gain, source }
  }

  private hit(
    when: number,
    volume: number,
    frequency: number,
    decay: number,
    brightness = false,
    bus: AudioNode = this.sky,
  ) {
    const { source, filter, gain } = this.noise(
      brightness ? this.dry : this.rumble,
      frequency,
      'lowpass',
      1.1,
      bus,
    )
    const peak = when + Math.min(0.102, decay * 0.053)
    gain.gain.setValueAtTime(0.00001, when)
    gain.gain.exponentialRampToValueAtTime(volume, peak)
    gain.gain.exponentialRampToValueAtTime(0.0001, when + decay)
    filter.frequency.setValueAtTime(frequency, peak)
    filter.frequency.exponentialRampToValueAtTime(frequency * 0.41, when + decay)
    source.playbackRate.value = 0.77 + this.rand() * 0.31
    source.start(when, this.rand() * 5)
    source.stop(when + decay + 0.1)
    source.onended = () => {
      source.disconnect()
      filter.disconnect()
      gain.disconnect()
    }
  }

  // Weather levels (features.md §6): wind strength and rain presence, 0..1.
  wind = 1
  rainLevel = 1
  cinema: CinemaMix | null = null

  update(
    t: number,
    boat: Vessel,
    storm: number,
    thunder: boolean,
    camera: Camera,
    strike: Vector3,
    event: Encounters,
    pressure: number,
  ) {
    const now = this.context.currentTime
    // Project the bow, engine and the last flash onto the listener's right
    // vector. Only the sources attached to the hull fall off with zoom.
    const ear = camera.position
    const right = this.right.set(1, 0, 0).applyQuaternion(camera.quaternion)
    const delta = this.offset
    // A distant descending call follows the same world-space track as the
    // animal. Keep the pressure wave separate from the engine and thunder.
    const { whale, rumble } = event
    const abyss = pressure > 0
    const cine = this.cinema
    this.sub.gain.setTargetAtTime(cine ? 0.6 * cine.sub : 0, now, 0.5)
    this.undertow.gain.gain.setTargetAtTime(Math.max(0.79 * pressure + 0.64 * rumble, cine ? 1.1 * cine.rumble : 0), now, 0.16)
    this.undertow.filter.frequency.setTargetAtTime(abyss ? 64 : 74 + rumble * 98, now, 0.21)
    if (whale.visibility > 0) {
      delta.copy(whale.center).sub(ear)
      this.below.pan.setTargetAtTime(delta.normalize().dot(right) * 0.84, now, 0.19)
      const age = t % 17.3
      const pitch =
        77 - 26 * smooth(3.2, 9.7, age) + 3.6 * Math.sin(1.1 * age) + 0.61 * Math.sin(11.1 * age)
      const call = smooth(1.9, 4.7, age) * (1 - smooth(6.4, 11.2, age))
      for (const [i, osc] of this.calls.entries()) {
        osc.frequency.setTargetAtTime(pitch * (i + 1) + i * 0.84, now, 0.093)
      }
      this.distant.gain.setTargetAtTime(0.059 * call * whale.visibility, now, 0.29)
    } else this.distant.gain.setTargetAtTime(0, now, 0.13)
    boat.local(delta, 0, 0.85, -5.4).sub(ear)
    const front = clamp(32 / (10 + delta.length()), 0.39, 1.54)
    this.bow.pan.setTargetAtTime(clamp(delta.normalize().dot(right) * 1.72, -0.81, 0.81), now, 0.081)
    boat.local(delta, 0, 0.35, 4.7).sub(ear)
    const rear = clamp(25 / (9 + delta.length()), 0.3, 1.54)
    this.stern.pan.setTargetAtTime(clamp(delta.normalize().dot(right) * 1.72, -0.81, 0.81), now, 0.081)
    if (thunder)
      this.sky.pan.setTargetAtTime(
        delta.copy(strike).sub(ear).normalize().dot(right) * 0.65,
        now,
        0.015,
      )
    const speed = smooth(0, 12, Math.abs(boat.speed))
    const thrust = Math.abs(boat.throttle)
    const impact = boat.impact
    const wave = clamp(0.08 * Math.abs(boat.heaveVelocity), 0, 1)
    const wind =
      (0.48 +
        0.21 * storm +
        0.15 * Math.sin(t * 0.77) +
        0.09 * Math.sin(t * 1.91) +
        0.09 * wave +
        0.54 * rumble) *
      this.wind
    this.rain.gain.gain.setTargetAtTime((0.059 + 0.075 * wind) * this.rainLevel, now, 0.26)
    this.gust.gain.gain.setTargetAtTime(0.18 + 0.25 * wind, now, 0.44)
    this.gust.filter.frequency.setTargetAtTime(132 + 487 * wind, now, 0.39)
    this.wash.gain.gain.setTargetAtTime((0.24 + 0.27 * wave + 0.29 * impact) * rear, now, 0.157)
    this.hiss.gain.gain.setTargetAtTime((0.041 + 0.226 * impact + 0.11 * speed * boat.bowContact) * front, now, 0.095)
    this.hiss.filter.frequency.setTargetAtTime(980 + 1221 * impact + speed * 414, now, 0.095)
    // The fundamental follows the engine speed and the motor profile
    // (features.md §8): bigger motors sit lower and growl more.
    const profile = boat.stage.list[0].sound
    const revs = (boat.rpm - 650) / 5750
    const hz = (31 + revs * 34 + speed * 5 + Math.sin(t * 9) * (0.34 + profile.growl * 1.8)) * profile.pitch
    const motors = Math.sqrt(boat.stage.list.length)
    this.motor.gain.setTargetAtTime((0.052 + speed * 0.052 + thrust * 0.058) * rear * (0.8 + 0.2 * motors), now, 0.21)
    for (let i = 0; i < this.harmonics.length; i++) {
      this.harmonics[i].frequency.setTargetAtTime(hz * (i + 1) + i * 0.263, now, 0.28)
    }
    if (boat.slam > 0.265 && t - this.lastImpact > 0.51) {
      this.lastImpact = t
      this.hit(now, 0.64 * boat.slam * front, 155, 1.18, false, this.bow)
      this.hit(now + 0.032, 0.47 * boat.slam * front, 2461, 1.98, true, this.bow)
    }
    if (thunder) {
      this.hit(now, 1.31, 190, 2.1)
      this.hit(now + 0.048, 0.48, 1147, 1.46, true)
      for (let i = 0; i < 10; i++) {
        this.hit(
          now + 0.16 + i * 0.297 + this.rand() * 0.17,
          (1 - i * 0.075) * 1.38,
          59 + this.rand() * 62,
          2.17 + this.rand() * 3.8,
        )
      }
    }
  }

  fade(active: boolean) {
    const now = this.context.currentTime
    this.master.gain.setTargetAtTime(active ? 0.56 : 0, now, active ? 0.175 : 0.055)
  }
}

export class StormAudio {
  private mix?: Mixer
  private started = false
  private running = false
  private muted = false
  private paused = false
  private nextThunder = Infinity
  cinema: CinemaMix | null = null

  constructor() {
    this.prepare()
  }

  private prepare() {
    if (!window.AudioContext) return
    try {
      this.mix ??= new Mixer()
    } catch {
      // Some browsers only allow creating an audio device from user input.
      // A failed sound device should never prevent navigation.
    }
  }

  unlock() {
    if (this.muted) return
    if (!this.mix) this.prepare()
    if (!this.mix) return
    if (!this.started) {
      this.mix.start()
      this.started = true
    }
    this.sync()
  }
  toggle() {
    this.muted = !this.muted
    this.unlock()
    this.sync()
    return !this.muted
  }
  pause(value: boolean) {
    this.paused = value
    this.sync()
  }
  private sync() {
    if (!this.mix || !this.started) return
    const active = !this.paused && !this.muted
    if (active !== this.running) {
      this.mix.fade(active)
      this.running = active
    }
    if (this.paused && this.mix.context.state === 'running') void this.mix.context.suspend()
    if (!this.paused && this.mix.context.state !== 'running') void this.mix.context.resume()
  }
  update(
    t: number,
    boat: Vessel,
    weather: number,
    delay: number,
    camera: Camera,
    strike: Vector3,
    event: Encounters,
    pressure: number,
  ) {
    // The user may unlock audio between a flash and its delayed arrival.
    // Simulation time also preserves the delay while the game is paused.
    if (delay > 0) this.nextThunder = t + delay
    const thunder = t >= this.nextThunder
    if (thunder) this.nextThunder = Infinity
    if (this.mix) {
      this.mix.wind = this.wind
      this.mix.rainLevel = this.rainLevel
      this.mix.cinema = this.cinema
    }
    if (this.started && !this.paused)
      this.mix?.update(t, boat, weather, thunder, camera, strike, event, pressure)
  }
  // Weather levels (features.md §6): wind strength and rain presence, 0..1.
  wind = 1
  rainLevel = 1
}
