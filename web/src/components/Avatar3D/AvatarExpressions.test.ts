import { existsSync, readFileSync } from 'node:fs'
import { EXPECTED_MORPHS, GAZE_OFFSET, STATE_POSES, gazeToMorphs, resolvePose } from './AvatarExpressions'
import { LIP_MORPHS, poseFromFeatures } from './LipSync'
import { STATES } from '../../state'

/** Names of every morph target in the real GLB, read straight from the file. */
function morphNamesFromGlb(path: string): Set<string> {
  const buf = readFileSync(path)
  const jsonLength = buf.readUInt32LE(12)
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLength).toString('utf8'))
  const names = new Set<string>()
  for (const mesh of gltf.meshes ?? []) for (const n of mesh.extras?.targetNames ?? []) names.add(n)
  return names
}

const GLB = 'public/avatar/lisa.glb'

describe('expressions', () => {
  it('resolvePose applies only channels the model has and reports the rest', () => {
    const { applied, missing } = resolvePose({ jawOpen: 0.5, madeUpShape: 1 }, new Set(['jawOpen']))
    expect(applied).toEqual({ jawOpen: 0.5 })
    expect(missing).toEqual(['madeUpShape'])
  })

  it('every state has a pose, all weights are within 0 to 1, and error looks different from idle', () => {
    for (const s of STATES) {
      expect(Object.keys(STATE_POSES[s]).length).toBeGreaterThan(0)
      for (const v of Object.values(STATE_POSES[s])) expect(v).toBeGreaterThanOrEqual(0), expect(v).toBeLessThanOrEqual(1)
    }
    expect(STATE_POSES.error.mouthFrown).toBeGreaterThan(0)
    expect(STATE_POSES.idle.mouthFrown ?? 0).toBe(0)
    expect(STATE_POSES.listening.browInnerUpLeft).toBeGreaterThan(STATE_POSES.idle.browInnerUpLeft)
  })

  it('gaze: looking right turns the left eye out and the right eye in (the character faces the camera)', () => {
    const g = gazeToMorphs({ x: 0.6, y: 0 })
    expect(g.eyeLookOutLeft).toBeCloseTo(0.6)
    expect(g.eyeLookInRight).toBeCloseTo(0.6)
    expect(g.eyeLookInLeft).toBe(0)
    expect(g.eyeLookOutRight).toBe(0)
  })

  it('gaze: left, up and down mirror correctly, and extreme values are clamped', () => {
    const l = gazeToMorphs({ x: -1, y: 0 })
    expect([l.eyeLookInLeft, l.eyeLookOutRight, l.eyeLookOutLeft, l.eyeLookInRight]).toEqual([1, 1, 0, 0])
    const up = gazeToMorphs({ x: 0, y: 0.5 })
    expect([up.eyeLookUpLeft, up.eyeLookUpRight, up.eyeLookDownLeft]).toEqual([0.5, 0.5, 0])
    const down = gazeToMorphs({ x: 0, y: -0.25 })
    expect([down.eyeLookDownLeft, down.eyeLookDownRight, down.eyeLookUpLeft]).toEqual([0.25, 0.25, 0])
    expect(gazeToMorphs({ x: 9, y: -9 }).eyeLookOutLeft).toBe(1)
  })

  it('the gaze offsets for every state stay within -1 to 1', () => {
    for (const s of STATES) {
      expect(Math.abs(GAZE_OFFSET[s].x)).toBeLessThanOrEqual(1)
      expect(Math.abs(GAZE_OFFSET[s].y)).toBeLessThanOrEqual(1)
    }
  })

  // The check that matters most: nothing is animated that the real model does not have.
  it.skipIf(!existsSync(GLB))('every morph target LISA animates exists in the real avatar file', () => {
    const model = morphNamesFromGlb(GLB)
    const used = new Set<string>([...LIP_MORPHS, ...Object.keys(gazeToMorphs({ x: 0, y: 0 })), 'eyeBlinkLeft', 'eyeBlinkRight'])
    for (const s of STATES) for (const k of Object.keys(STATE_POSES[s])) used.add(k)
    const sample = poseFromFeatures({ level: 1, centroid: 900, sibilance: 0.9 })
    for (const k of Object.keys(sample)) used.add(k)
    const absent = [...used].filter((n) => !model.has(n))
    expect(absent).toEqual([])
  })

  it.skipIf(!existsSync(GLB))('the model has all the shapes listed in EXPECTED_MORPHS', () => {
    const model = morphNamesFromGlb(GLB)
    expect(EXPECTED_MORPHS.filter((n) => !model.has(n))).toEqual([])
  })
})
