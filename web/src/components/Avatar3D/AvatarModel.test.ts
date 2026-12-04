import { Mesh, Object3D } from 'three'
import { buildBindings, findBone, reportMorphs } from './AvatarModel'
import { frameDistance } from './AvatarCamera'
import { isWebGLAvailable } from './webgl'

function morphMesh(names: string[]) {
  const mesh = new Mesh()
  mesh.morphTargetDictionary = Object.fromEntries(names.map((n, i) => [n, i]))
  mesh.morphTargetInfluences = names.map(() => 0)
  return mesh
}

describe('morph target discovery', () => {
  it('binds a name to every mesh that has it (body, teeth, brows ...)', () => {
    const root = new Object3D()
    const body = morphMesh(['jawOpen', 'mouthSmile'])
    const teeth = morphMesh(['mouthSmile', 'jawOpen'])
    root.add(body, teeth, new Mesh())
    const bindings = buildBindings(root)
    expect(bindings.get('jawOpen')).toEqual([{ mesh: body, index: 0 }, { mesh: teeth, index: 1 }])
    expect(bindings.get('mouthSmile')?.length).toBe(2)
    expect(bindings.size).toBe(2)
  })

  it('a model without morph targets binds nothing (nothing is invented)', () => {
    const root = new Object3D()
    root.add(new Mesh())
    expect(buildBindings(root).size).toBe(0)
  })

  it('reports what the model has and what it lacks', () => {
    const root = new Object3D()
    root.add(morphMesh(['jawOpen', 'eyeBlinkLeft', 'somethingElse']))
    const report = reportMorphs(buildBindings(root))
    expect(report.found).toEqual(expect.arrayContaining(['jawOpen', 'eyeBlinkLeft']))
    expect(report.missing).toContain('mouthSmile')
    expect(report.missing).not.toContain('jawOpen')
    expect(report.all).toEqual(['eyeBlinkLeft', 'jawOpen', 'somethingElse'])
  })

  it('finds bones whether three.js kept or removed the colon in the name', () => {
    const a = new Object3D(); a.name = 'mixamorigHead'
    const b = new Object3D(); b.name = 'mixamorig:Neck'
    const root = new Object3D(); root.add(a, b)
    expect(findBone(root, 'Head')).toBe(a)
    expect(findBone(root, 'Neck')).toBe(b)
    expect(findBone(root, 'Spine')).toBeUndefined()
  })
})

describe('camera framing', () => {
  it('a taller view needs the camera further back', () => {
    expect(frameDistance(24, 1, 1.2, 0.5)).toBeGreaterThan(frameDistance(24, 1, 0.8, 0.5))
  })

  it('landscape windows are limited by height, narrow phones by width', () => {
    const t = Math.tan((24 * Math.PI) / 360)
    expect(frameDistance(24, 16 / 9, 0.86, 0.66)).toBeCloseTo(0.86 / 2 / t, 6)
    expect(frameDistance(24, 0.45, 0.86, 0.66)).toBeCloseTo(0.66 / 2 / (t * 0.45), 6)
    expect(frameDistance(24, 0.45, 0.86, 0.66)).toBeGreaterThan(frameDistance(24, 16 / 9, 0.86, 0.66))
  })
})

describe('WebGL detection', () => {
  it('reports no WebGL in this test environment, so the fallback is used', () => {
    expect(isWebGLAvailable()).toBe(false)
  })
})
