import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// Run the real realtime module with its external auth/network imports replaced
// by deterministic fixtures; WebSocket and timer lifecycles remain under test.
test('Study realtime shares sockets per topic and releases only the last subscriber', async () => {
  const source = readFileSync(new URL('../src/preview-study-realtime.js', import.meta.url), 'utf8')
  const fixture = source
    .replace("import { classKeyFor, ensureSignedIn, readStudentProfile } from './school-sync.js'", "const classKeyFor = () => 'class-1'; const readStudentProfile = () => ({}); const ensureSignedIn = async () => ({getIdToken: async () => 'fixture'})")
    .replace("import { fetchSupabaseFunction } from './supabase-http.js'", "const fetchSupabaseFunction = async () => ({ok: true, json: async () => ({ok: true, topic: 'fixture-class'})})")
  assert.notEqual(fixture, source)
  const sockets = []
  const intervals = new Map()
  const timeouts = new Map()
  let nextTimer = 1
  class FakeSocket {
    static OPEN = 1
    constructor() { this.readyState = 0; this.events = new Map(); this.sent = []; sockets.push(this) }
    addEventListener(name, callback) { this.events.set(name, callback) }
    emit(name, event = {}) { this.events.get(name)?.(event) }
    open() { this.readyState = 1; this.emit('open') }
    send(value) { this.sent.push(JSON.parse(value)) }
    close() { this.readyState = 3; this.emit('close') }
    broadcast(topic, kind) {
      this.emit('message', {data: JSON.stringify({topic: 'realtime:' + topic, event: 'broadcast', payload: {event: 'study_changed', payload: {kind}}})})
    }
  }
  const oldWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  const oldSocket = Object.getOwnPropertyDescriptor(globalThis, 'WebSocket')
  Object.defineProperty(globalThis, 'window', {configurable: true, value: {
    setInterval(fn) { const id = nextTimer++; intervals.set(id, fn); return id },
    clearInterval(id) { intervals.delete(id) },
    setTimeout(fn) { const id = nextTimer++; timeouts.set(id, fn); return id },
    clearTimeout(id) { timeouts.delete(id) },
  }})
  Object.defineProperty(globalThis, 'WebSocket', {configurable: true, value: FakeSocket})
  try {
    const { subscribePreviewStudyRealtime } = await import('data:text/javascript;base64,' + Buffer.from(fixture).toString('base64'))
    const seen = []
    const stopUnread = await subscribePreviewStudyRealtime(p => seen.push('unread:' + p.kind))
    assert.equal(sockets.length, 1, 'unread does not subscribe to the school channel')
    const stopPage = await subscribePreviewStudyRealtime(p => seen.push('page:' + p.kind), p => seen.push('school:' + p.kind))
    assert.equal(sockets.length, 2, 'one shared class socket and one school socket')
    const [classSocket, schoolSocket] = sockets
    classSocket.open()
    schoolSocket.open()
    assert.equal(intervals.size, 2)
    classSocket.broadcast('fixture-class', 'start')
    schoolSocket.broadcast('preview-study-school-v1', 'start')
    assert.deepEqual(seen, ['unread:start', 'page:start', 'school:start'])
    stopPage()
    stopPage()
    assert.equal(classSocket.readyState, 1)
    assert.equal(schoolSocket.readyState, 3)
    classSocket.broadcast('fixture-class', 'pause')
    assert.equal(seen.at(-1), 'unread:pause')
    assert.equal(intervals.size, 1)
    classSocket.close()
    assert.equal(timeouts.size, 1)
    const [timer, reconnect] = [...timeouts][0]
    timeouts.delete(timer)
    reconnect()
    const replacement = sockets.at(-1)
    assert.notEqual(replacement, classSocket)
    replacement.open()
    classSocket.emit('close') // a stale socket must not clear the new heartbeat
    assert.equal(intervals.size, 1)
    assert.equal(timeouts.size, 0)
    stopUnread()
    assert.equal(replacement.readyState, 3)
    assert.equal(intervals.size, 0)
    assert.equal(timeouts.size, 0)
  } finally {
    if (oldWindow) Object.defineProperty(globalThis, 'window', oldWindow)
    else delete globalThis.window
    if (oldSocket) Object.defineProperty(globalThis, 'WebSocket', oldSocket)
    else delete globalThis.WebSocket
  }
})
