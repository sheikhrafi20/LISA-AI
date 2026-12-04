import { LIP_MORPHS, LipSyncAnalyzer, computeFeatures, poseFromFeatures, silentPose } from './LipSync'

const SAMPLE_RATE = 48000
const FFT = 1024

/** A pure tone at `hz` with peak `amp`, plus its spectrum (a single bright bin, everything else silent). */
function tone(hz: number, amp: number) {
  const time = new Float32Array(FFT)
  for (let i = 0; i < FFT; i++) time[i] = amp * Math.sin((2 * Math.PI * hz * i) / SAMPLE_RATE)
  const freq = new Float32Array(FFT / 2).fill(-100)
  freq[Math.round(hz / (SAMPLE_RATE / FFT))] = -25
  return { time, freq }
}

const features = (hz: number, amp = 0.3) => {
  const { time, freq } = tone(hz, amp)
  return computeFeatures(time, freq, SAMPLE_RATE)
}

describe('lip-sync features', () => {
  it('silence gives level 0 and a closed mouth', () => {
    const f = computeFeatures(new Float32Array(FFT), new Float32Array(FFT / 2).fill(-Infinity), SAMPLE_RATE)
    expect(f.level).toBe(0)
    expect(poseFromFeatures(f)).toEqual(silentPose())
  })

  it('very quiet background noise stays below the gate', () => {
    expect(features(500, 0.005).level).toBe(0)
  })

  it('louder sound gives a higher level, capped at 1', () => {
    expect(features(500, 0.1).level).toBeGreaterThan(features(500, 0.03).level)
    expect(features(500, 1).level).toBe(1)
  })

  it('the spectral centroid follows the pitch of the sound', () => {
    expect(features(450).centroid).toBeCloseTo(450, -2)
    expect(features(1400).centroid).toBeCloseTo(1400, -2)
    expect(features(2400).centroid).toBeCloseTo(2400, -2)
  })

  it('detects "s" sounds from energy above 4 kHz', () => {
    expect(features(6000).sibilance).toBeGreaterThan(0.9)
    expect(features(500).sibilance).toBeLessThan(0.1)
  })

  it('copes with -Infinity decibels (empty bins) without producing NaN', () => {
    const { time } = tone(800, 0.3)
    const f = computeFeatures(time, new Float32Array(FFT / 2).fill(-Infinity), SAMPLE_RATE)
    expect(Number.isNaN(f.centroid)).toBe(false)
    expect(f.centroid).toBe(0)
  })
})

describe('lip-sync mouth shapes', () => {
  it('a dark "oo" pushes the lips forward and opens the jaw little', () => {
    const p = poseFromFeatures(features(450))
    expect(p.mouthFunnel).toBeGreaterThan(0.6)
    expect(p.mouthPucker).toBeGreaterThan(0.3)
    expect(p.mouthStretch).toBe(0)
    expect(p.jawOpen).toBeLessThan(0.45)
  })

  it('an open "aa" opens the jaw widest and drops the lower lip', () => {
    const aa = poseFromFeatures(features(1400))
    expect(aa.jawOpen).toBeGreaterThan(0.7)
    expect(aa.mouthLowerDown).toBeGreaterThan(0.4)
    expect(aa.jawOpen).toBeGreaterThan(poseFromFeatures(features(450)).jawOpen)
  })

  it('a bright "ee" stretches the lips and smiles slightly', () => {
    const ee = poseFromFeatures(features(2400))
    expect(ee.mouthStretch).toBeGreaterThan(0.5)
    expect(ee.mouthSmile).toBeGreaterThan(0.15)
    expect(ee.mouthFunnel).toBe(0)
  })

  it('an "s" sound opens the mouth a little and stretches it', () => {
    const s = poseFromFeatures({ level: 1, centroid: 3000, sibilance: 0.95 })
    expect(s.mouthStretch).toBeGreaterThan(0.3)
    expect(s.mouthUpperUp).toBeGreaterThan(0.1)
  })

  it('the mouth opens more as the voice gets louder', () => {
    expect(poseFromFeatures(features(1400, 0.12)).jawOpen).toBeGreaterThan(poseFromFeatures(features(1400, 0.03)).jawOpen)
  })

  it('only returns the shapes listed in LIP_MORPHS, all within 0 to 1', () => {
    for (const hz of [300, 600, 1000, 1400, 2000, 2800, 6000]) {
      const p = poseFromFeatures(features(hz))
      expect(Object.keys(p).sort()).toEqual([...LIP_MORPHS].sort())
      for (const v of Object.values(p)) expect(v).toBeGreaterThanOrEqual(0), expect(v).toBeLessThanOrEqual(1)
    }
  })
})

/** Stands in for the browser's AnalyserNode so the real smoothing code can be tested. */
function fakeAnalyser(initial: { time: Float32Array; freq: Float32Array }) {
  const state = { ...initial }
  const node = {
    fftSize: FFT,
    frequencyBinCount: FFT / 2,
    context: { sampleRate: SAMPLE_RATE },
    getFloatTimeDomainData: (a: Float32Array) => a.set(state.time),
    getFloatFrequencyData: (a: Float32Array) => a.set(state.freq),
  }
  return { node: node as unknown as AnalyserNode, set: (s: { time: Float32Array; freq: Float32Array }) => Object.assign(state, s) }
}

describe('LipSyncAnalyzer', () => {
  const silent = { time: new Float32Array(FFT), freq: new Float32Array(FFT / 2).fill(-100) }

  it('opens the mouth quickly when sound starts and closes it when it stops', () => {
    const a = fakeAnalyser(silent)
    const lip = new LipSyncAnalyzer(a.node)
    expect(lip.update(1 / 60).jawOpen).toBe(0)
    a.set(tone(1400, 0.3))
    for (let i = 0; i < 6; i++) lip.update(1 / 60)
    expect(lip.pose.jawOpen).toBeGreaterThan(0.5)
    a.set(silent)
    for (let i = 0; i < 60; i++) lip.update(1 / 60)
    expect(lip.pose.jawOpen).toBeLessThan(0.01)
  })

  it('opens faster than it closes', () => {
    const a = fakeAnalyser(tone(1400, 0.3))
    const lip = new LipSyncAnalyzer(a.node)
    lip.update(1 / 30)
    const opened = lip.pose.jawOpen
    a.set(silent)
    const before = opened
    lip.update(1 / 30)
    expect(opened).toBeGreaterThan(0.4)
    expect(before - lip.pose.jawOpen).toBeLessThan(before) // it eases down, it does not snap shut
    expect(lip.pose.jawOpen).toBeGreaterThan(0)
  })

  it('smoothing does not depend on the frame rate', () => {
    const run = (dt: number) => {
      const a = fakeAnalyser(tone(1400, 0.3))
      const lip = new LipSyncAnalyzer(a.node)
      for (let t = 0; t < 0.1 - 1e-9; t += dt) lip.update(dt)
      return lip.pose.jawOpen
    }
    expect(run(1 / 100)).toBeCloseTo(run(1 / 50), 6)
  })

  it('reset closes the mouth at once', () => {
    const a = fakeAnalyser(tone(1400, 0.3))
    const lip = new LipSyncAnalyzer(a.node)
    lip.update(0.1)
    lip.reset()
    expect(Object.values(lip.pose).every((v) => v === 0)).toBe(true)
  })

  it('configure sets the analyser up for speech', () => {
    const node = { fftSize: 2048, smoothingTimeConstant: 0.8, minDecibels: 0, maxDecibels: 0 } as unknown as AnalyserNode
    LipSyncAnalyzer.configure(node)
    expect([node.fftSize, node.smoothingTimeConstant, node.minDecibels, node.maxDecibels]).toEqual([1024, 0.4, -100, -20])
  })
})
