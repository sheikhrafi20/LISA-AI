import { BlinkController, breathPitch, clamp, damp, headMotion } from './AvatarAnimation'
import { STATES } from '../../state'

/** Small deterministic random number generator so the tests give the same result every time. */
function seeded(seed: number) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function blinkTimeline(dt: number, seconds: number, seed = 7) {
  const b = new BlinkController(seeded(seed))
  let blinks = 0
  let closed = false
  let max = 0
  let min = 1
  for (let t = 0; t < seconds; t += dt) {
    const v = b.update(dt)
    max = Math.max(max, v)
    min = Math.min(min, v)
    if (v > 0.5 && !closed) { blinks++; closed = true }
    if (v < 0.1) closed = false
  }
  return { blinks, max, min }
}

describe('animation maths', () => {
  it('damp is frame-rate independent: one big step equals many small steps', () => {
    const once = damp(0, 1, 5, 0.1)
    let many = 0
    for (let i = 0; i < 10; i++) many = damp(many, 1, 5, 0.01)
    expect(many).toBeCloseTo(once, 10)
  })

  it('damp moves towards the target without overshooting, and stays put with dt = 0', () => {
    expect(damp(0, 1, 8, 0.016)).toBeGreaterThan(0)
    expect(damp(0, 1, 8, 0.016)).toBeLessThan(1)
    expect(damp(0.3, 1, 8, 0)).toBe(0.3)
    expect(damp(2, 1, 1000, 1)).toBeCloseTo(1)
  })

  it('clamp keeps values in range', () => {
    expect([clamp(-1), clamp(0.4), clamp(3)]).toEqual([0, 0.4, 1])
  })
})

describe('blinking', () => {
  it('blinks at a natural rate: roughly 10 to 30 times a minute', () => {
    const { blinks } = blinkTimeline(1 / 60, 120)
    expect(blinks).toBeGreaterThanOrEqual(20)
    expect(blinks).toBeLessThanOrEqual(60)
  })

  it('eyes fully close during a blink and fully open between blinks, always within 0 to 1', () => {
    const { max, min } = blinkTimeline(1 / 60, 60)
    expect(max).toBe(1)
    expect(min).toBe(0)
  })

  it('is frame-rate independent: 30, 60 and 144 fps give the same number of blinks', () => {
    const a = blinkTimeline(1 / 30, 120).blinks
    const b = blinkTimeline(1 / 60, 120).blinks
    const c = blinkTimeline(1 / 144, 120).blinks
    expect(Math.abs(a - b)).toBeLessThanOrEqual(1)
    expect(Math.abs(c - b)).toBeLessThanOrEqual(1)
  })

  it('survives one very long frame (a hidden tab) without breaking', () => {
    const b = new BlinkController(seeded(3))
    const v = b.update(30)
    expect(v).toBeGreaterThanOrEqual(0)
    expect(v).toBeLessThanOrEqual(1)
  })

  it('never blinks twice in a row without a gap longer than a double blink', () => {
    const b = new BlinkController(seeded(11))
    const gaps: number[] = []
    let last = 0
    let closed = false
    for (let t = 0; t < 300; t += 1 / 60) {
      const v = b.update(1 / 60)
      if (v > 0.5 && !closed) { closed = true; gaps.push(t - last); last = t }
      if (v < 0.1) closed = false
    }
    expect(Math.min(...gaps.slice(1))).toBeGreaterThan(0.1)
  })
})

describe('breathing and head movement', () => {
  it('breathing is a small, slow tilt around zero', () => {
    let max = 0
    for (let t = 0; t < 30; t += 0.05) max = Math.max(max, Math.abs(breathPitch(t)))
    expect(max).toBeGreaterThan(0.01)
    expect(max).toBeLessThan(0.02)
  })

  it('head movement stays small in every state', () => {
    for (const s of STATES) {
      for (let t = 0; t < 60; t += 0.1) {
        const h = headMotion(t, s, 1)
        expect(Math.abs(h.yaw)).toBeLessThan(0.1)
        expect(Math.abs(h.pitch)).toBeLessThan(0.25)
        expect(Math.abs(h.roll)).toBeLessThan(0.15)
      }
    }
  })

  it('listening tilts the head, error lowers it, and speech adds nods in time with the voice', () => {
    expect(headMotion(0, 'listening').roll).toBeGreaterThan(headMotion(0, 'idle').roll + 0.04)
    expect(headMotion(0, 'error').pitch).toBeGreaterThan(headMotion(0, 'idle').pitch + 0.08)
    expect(headMotion(2, 'speaking', 1).pitch - headMotion(2, 'speaking', 0).pitch).toBeCloseTo(0.04, 5)
    expect(headMotion(2, 'idle', 1).pitch).toBe(headMotion(2, 'idle', 0).pitch)
  })
})
