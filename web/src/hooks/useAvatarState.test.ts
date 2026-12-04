import { transition, reducer } from './useAvatarState'
import type { AvatarEvent, LisaState } from '../types/avatar'

const STATES: LisaState[] = ['idle', 'listening', 'processing', 'speaking', 'error']
const EVENTS: AvatarEvent[] = ['START_LISTENING', 'STOP_LISTENING', 'SUBMIT', 'SPEAK_START', 'SPEAK_END', 'STOP_SPEAKING', 'CANCEL', 'ERROR', 'RESET']

describe('avatar state machine', () => {
  it('follows the normal conversation: idle, listening, processing, speaking, idle', () => {
    let s: LisaState = 'idle'
    for (const [event, expected] of [
      ['START_LISTENING', 'listening'], ['SUBMIT', 'processing'], ['SPEAK_START', 'speaking'], ['SPEAK_END', 'idle'],
    ] as const) {
      s = transition(s, event)
      expect(s).toBe(expected)
    }
  })

  it('lets the user interrupt: stop speaking, or start talking over LISA', () => {
    expect(transition('speaking', 'STOP_SPEAKING')).toBe('idle')
    expect(transition('speaking', 'START_LISTENING')).toBe('listening')
  })

  it('can be cancelled while listening or thinking', () => {
    expect(transition('listening', 'CANCEL')).toBe('idle')
    expect(transition('processing', 'CANCEL')).toBe('idle')
  })

  it('goes to error from every state, and only RESET, a new question or the mic leave it', () => {
    for (const s of STATES) expect(transition(s, 'ERROR')).toBe('error')
    expect(transition('error', 'RESET')).toBe('idle')
    expect(transition('error', 'START_LISTENING')).toBe('listening')
    expect(transition('error', 'SPEAK_END')).toBe('error')
    expect(transition('error', 'STOP_SPEAKING')).toBe('error')
  })

  it('ignores events that make no sense right now, in every state', () => {
    expect(transition('idle', 'STOP_SPEAKING')).toBe('idle')
    expect(transition('idle', 'SPEAK_END')).toBe('idle')
    expect(transition('listening', 'SPEAK_START')).toBe('listening')
    expect(transition('processing', 'START_LISTENING')).toBe('processing')
  })

  it('always returns one of the five known states', () => {
    for (const s of STATES) for (const e of EVENTS) expect(STATES).toContain(transition(s, e))
  })

  it('keeps the same object when nothing changes (no needless re-render)', () => {
    const m = { state: 'idle' as LisaState, error: null }
    expect(reducer(m, { type: 'STOP_SPEAKING' })).toBe(m)
  })

  it('stores the error message, and clears it when leaving error', () => {
    const e = reducer({ state: 'processing', error: null }, { type: 'ERROR', message: 'No connection' })
    expect(e).toEqual({ state: 'error', error: 'No connection' })
    expect(reducer(e, { type: 'ERROR', message: 'Still no connection' }).error).toBe('Still no connection')
    expect(reducer(e, { type: 'RESET' })).toEqual({ state: 'idle', error: null })
  })

  it('has a default error message', () => {
    expect(reducer({ state: 'idle', error: null }, { type: 'ERROR' }).error).toBe('Something went wrong')
  })

  it('FORCE (development preview only) jumps straight to a state', () => {
    expect(reducer({ state: 'idle', error: null }, { type: 'FORCE', state: 'speaking' })).toEqual({ state: 'speaking', error: null })
  })
})
