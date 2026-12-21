// Run with node --experimental-strip-types --test photosSearch.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { searchPhotos, matchesSearch, submitInPhotos } from './src/background/photosSearch.ts'

test('Photos submission requires a matching route and a trusted sender', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const origin = 'http://localhost:5173'
  const sender = { id: 'vf', frameId: 0, tab: {}, origin, url: origin + '/dashboard' }
  const message = { type: 'VF_PHOTOS_SEARCH', query: 'cats & dogs', requestId: 'one' }
  const home = 'https://photos.google.com/'
  const tab = { id: 3, url: home, status: 'complete' }
  const event = () => ({ addListener(fn) { this.fn = fn }, removeListener() { delete this.fn } })
  const onUpdated = event()
  const onRemoved = event()
  let opens = 0, injections = 0
  globalThis.chrome = { runtime: { id: 'vf' },
    tabs: { onUpdated, onRemoved, create: async () => { opens++; return tab }, get: async () => tab },
    scripting: { executeScript: async () => { injections++; return [{ result: 'attempted' }] } } }
  assert.equal((await searchPhotos(message, { ...sender, origin: 'https://example.org' })).success, false)
  assert.equal((await searchPhotos({ ...message, query: '  ' }, sender)).success, false)
  assert.equal(opens, 0)
  const task = searchPhotos(message, sender)
  await new Promise(resolve => setImmediate(resolve))
  onUpdated.fn(3, {}, tab)
  assert.equal((await searchPhotos(message, sender)).success, false)
  assert.equal(opens, 1)
  assert.equal(injections, 1)
  assert.equal(matchesSearch(new URL(home + 'search/cats'), message.query), false)
  onUpdated.fn(3, {}, { ...tab, url: home + 'u/0/search/cats%20%26%20dogs' })
  assert.equal((await task).submitted, true)
  assert.equal(onUpdated.fn, undefined)
  const stalled = searchPhotos({ ...message, requestId: 'two' }, sender)
  await new Promise(resolve => setImmediate(resolve))
  t.mock.timers.tick(18001)
  assert.match((await stalled).error, /not be confirmed/)
  tab.url = 'https://accounts.google.com/'
  assert.match((await searchPhotos({ ...message, requestId: 'three' }, sender)).error, /Sign in/)
  assert.equal(injections, 2)
})

test('delayed search field gets exactly one submit', async () => {
  let ready, field, submits = 0
  globalThis.location = { origin: 'https://photos.google.com' }
  globalThis.MutationObserver = class { constructor(fn) { ready = fn } observe() {} disconnect() {} }
  globalThis.document = { querySelectorAll: () => field ? [field] : [] }
  globalThis.getComputedStyle = () => ({ visibility: 'visible' })
  globalThis.InputEvent = Event
  globalThis.HTMLInputElement = class {
    type = 'search'
    isConnected = true
    form = { requestSubmit: () => submits++ }
    get value() { return this.text }
    set value(v) { this.text = v }
    getClientRects() { return [1] }
    focus() {}
    dispatchEvent(event) { assert.equal(event.type, 'input') }
    closest() { return null }
  }
  const task = submitInPhotos('Mumbai 2025', Date.now() + 1000)
  field = new HTMLInputElement()
  ready()
  assert.equal(await task, 'attempted')
  assert.equal(field.value, 'Mumbai 2025')
  assert.equal(submits, 1)
})
