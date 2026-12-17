// Truth masks use bit order 00, 01, 10, 11.
export const gates = {
  and: ['AND', 8],
  or: ['OR', 14],
  not: ['NOT A', 3],
  xor: ['XOR', 6],
  nand: ['NAND', 7],
  nor: ['NOR', 1],
  xnor: ['XNOR / Equivalence', 9],
  implies: ['A implies B', 11],
  reverseImplies: ['B implies A', 13],
  inhibit: ['A AND NOT B', 4],
  reverseInhibit: ['B AND NOT A', 2],
  a: ['Pass A', 12],
  b: ['Pass B', 10],
  notB: ['NOT B', 5],
  zero: ['Always false', 0],
  one: ['Always true', 15],
}

export function logicValue(gate, a, b) {
  const mask = gates[gate][1]
  return (mask >> ((a !== 0 ? 2 : 0) + (b !== 0 ? 1 : 0))) & 1
}

export const deviceFields = {
  led: {
    R: [255, 0, 255, 'Red'],
    G: [65, 0, 255, 'Green'],
    B: [28, 0, 255, 'Blue'],
  },
  tone: {
    play: [1, 0, 1, 'Play (0 or 1)'],
    pitch: [440, 20, 12000, 'Pitch (Hz)'],
    volume: [15, 0, 100, 'Volume (%)'],
    pan: [0, -100, 100, 'Pan (%)'],
    detune: [0, -1200, 1200, 'Detune (cents)'],
  },
}
export const waveforms = {
  sine: 'Sine',
  triangle: 'Triangle',
  square: 'Square',
  sawtooth: 'Sawtooth',
}

export function deviceValues(node, scope) {
  return Object.fromEntries(
    Object.entries(deviceFields[node.kind]).map(
      ([key, [fallback, min, max]]) => {
        const value = scope[key] ?? node[key] ?? fallback
        return [
          key,
          key === 'play'
            ? Number(value !== 0)
            : Math.min(max, Math.max(min, value)),
        ]
      },
    ),
  )
}

export class TonePlayer {
  context
  mix
  voices = new Map()

  get enabled() {
    return this.context?.state === 'running'
  }

  async enable() {
    if (!this.context) {
      this.context = new AudioContext()
      this.mix = this.context.createDynamicsCompressor()
      this.mix.threshold.value = -16
      this.mix.ratio.value = 12
      this.mix.connect(this.context.destination)
    }
    await this.context.resume()
  }

  sync(tones) {
    if (!this.enabled) return
    const active = new Set()
    const now = this.context.currentTime
    for (const [node, values, id = node.id] of tones) {
      if (!values?.play || !values.volume || node.muted) continue
      active.add(id)
      let voice = this.voices.get(id)
      if (!voice) {
        const osc = this.context.createOscillator()
        const gain = this.context.createGain()
        const pan = this.context.createStereoPanner()
        gain.gain.value = 0
        osc.connect(gain).connect(pan).connect(this.mix)
        osc.start()
        voice = { osc, gain, pan }
        this.voices.set(id, voice)
      }
      voice.osc.type = Object.hasOwn(waveforms, node.waveform)
        ? node.waveform
        : 'sine'
      voice.osc.frequency.setTargetAtTime(values.pitch, now, 0.018)
      voice.osc.detune.setTargetAtTime(values.detune, now, 0.018)
      voice.pan.pan.setTargetAtTime(values.pan / 100, now, 0.018)
      voice.gain.gain.setTargetAtTime(values.volume * 0.0016, now, 0.012)
    }
    for (const [id, { osc, gain, pan }] of this.voices) {
      if (active.has(id)) continue
      gain.gain.setTargetAtTime(0, now, 0.012)
      osc.stop(now + 0.075)
      osc.onended = () => {
        osc.disconnect()
        gain.disconnect()
        pan.disconnect()
      }
      this.voices.delete(id)
    }
  }
}
