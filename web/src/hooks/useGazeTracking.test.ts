import { renderHook } from '@testing-library/react'
import { useGazeTracking } from './useGazeTracking'
import type { Gaze } from '../types/avatar'

const move = (x: number, y: number) => window.dispatchEvent(new MouseEvent('pointermove', { clientX: x, clientY: y }))

describe('gaze tracking', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    Object.defineProperty(window, 'innerWidth', { value: 1000, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true })
  })
  afterEach(() => vi.useRealTimers())

  it('turns the pointer position into a gaze between -1 and 1 (right and up are positive)', () => {
    const gaze = { current: { x: 0, y: 0 } as Gaze }
    renderHook(() => useGazeTracking(gaze))
    move(1000, 0)
    expect(gaze.current).toEqual({ x: 1, y: 1 })
    move(0, 800)
    expect(gaze.current).toEqual({ x: -1, y: -1 })
    move(500, 400)
    expect(gaze.current.x).toBeCloseTo(0)
    expect(gaze.current.y).toBeCloseTo(0)
  })

  it('clamps pointers outside the window', () => {
    const gaze = { current: { x: 0, y: 0 } as Gaze }
    renderHook(() => useGazeTracking(gaze))
    move(5000, -500)
    expect(gaze.current).toEqual({ x: 1, y: 1 })
  })

  it('returns to looking straight ahead after a few idle seconds', () => {
    const gaze = { current: { x: 0, y: 0 } as Gaze }
    renderHook(() => useGazeTracking(gaze, 3000))
    move(900, 100)
    expect(gaze.current.x).not.toBe(0)
    vi.advanceTimersByTime(3100)
    expect(gaze.current).toEqual({ x: 0, y: 0 })
  })

  it('stops listening when the component goes away', () => {
    const gaze = { current: { x: 0, y: 0 } as Gaze }
    const { unmount } = renderHook(() => useGazeTracking(gaze))
    unmount()
    move(900, 100)
    expect(gaze.current).toEqual({ x: 0, y: 0 })
  })
})
