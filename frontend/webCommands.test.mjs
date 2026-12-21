import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { fileURLToPath } from 'node:url'

const server = await createServer({ root: fileURLToPath(new URL('../', import.meta.url)),
  configFile: false, server: { middlewareMode: true, hmr: false }, optimizeDeps: { noDiscovery: true } })
const timers = new Set()
const schedule = globalThis.setTimeout
try {
  const load = name => server.ssrLoadModule('/' + name + '.ts')
  const { recognizeCommand } = await load('frontend/src/inputs/voice/CommandRecognizer')
  const { InteractionEngine } = await load('frontend/src/interaction/InteractionEngine')
  const { validWebRequest } = await load('shared/types/webControl')
  const parse = text => recognizeCommand(text, 'voice', 'web')
  for (const [action, variants] of Object.entries({
    scroll_up: ['move up', 'scroll up'], scroll_down: ['move down', 'scroll down'],
    scroll_top: ['go to the top', 'scroll to top'], scroll_bottom: ['go to the bottom'],
    scroll_right: ['scroll right'], scroll_left: ['scroll left'], go_back: ['previous webpage', 'go back'],
    go_forward: ['next webpage', 'go forward'], reload: ['refresh page', 'reload page'],
    new_tab: ['open new tab'], previous_tab: ['previous tab'], next_tab: ['next tab'],
    first_tab: ['first tab'], last_tab: ['last tab'], close_tab: ['close current tab'],
    confirm_close: ['confirm close'], cancel_close: ['cancel'], reopen_tab: ['reopen closed tab'],
    play: ['play video', 'resume video'], pause: ['pause video'], mute: ['mute'], unmute: ['unmute'],
    volume_up: ['increase volume'], volume_down: ['decrease volume'],
    seek_forward: ['skip forward', 'forward 10 seconds'], seek_backward: ['skip backward', 'rewind ten seconds'],
    speed_up: ['increase playback speed'], speed_down: ['decrease playback speed'], normal_speed: ['normal speed'],
  })) for (const phrase of variants) {
    assert.equal(parse(phrase)?.module, 'web', phrase)
    assert.equal(parse(phrase)?.action, action, phrase)
    assert.equal(recognizeCommand(phrase, 'manual', 'web').action, action)
  }
  assert.equal(parse('switch to tab three').target, 3)
  assert.equal(parse('switch to tab 3').target, 3)
  assert.equal(parse('forward ten seconds').seconds, 10)
  assert.equal(recognizeCommand('scroll down', 'voice', 'pdf').module, 'pdf')
  assert.equal(recognizeCommand('pause video', 'manual', 'assistant').module, 'media')
  assert.equal(parse('find photos of next tab'), null)
  for (const bad of [null, { action: 'switch_tab', target: 0 }, { action: 'select_tab', target: -1 },
    { action: 'play', url: 'unsafe' }, { action: 'confirm_close' }, { action: 'unknown' }]) {
    assert.equal(validWebRequest(bad), false)
  }
  const { controlMedia } = await load('chrome-extension/src/content/mediaController')
  globalThis.innerWidth = 1024
  globalThis.innerHeight = 768
  globalThis.getComputedStyle = () => ({ visibility: 'visible', opacity: '1' })
  const media = {
    paused: false, readyState: 4, currentTime: 5, duration: 20, volume: 0.5, playbackRate: 1,
    closest: () => null, isConnected: true, getBoundingClientRect: () => ({ left: 0, top: 0, right: 300, bottom: 200 }),
    play() { this.paused = false }, pause() { this.paused = true },
  }
  const other = { ...media, paused: true }
  globalThis.document = { querySelectorAll: () => [other, media] }
  assert.equal((await controlMedia({ action: 'pause' })).success, true)
  assert.equal(media.paused, true)
  document.querySelectorAll = () => [media]
  for (const [action, key, expected] of [
    ['play', 'paused', false], ['seek_forward', 'currentTime', 15], ['seek_backward', 'currentTime', 5],
    ['volume_up', 'volume', 0.6], ['volume_down', 'volume', 0.5], ['mute', 'muted', true],
    ['unmute', 'muted', false], ['speed_up', 'playbackRate', 1.25], ['normal_speed', 'playbackRate', 1],
  ]) {
    const result = await controlMedia({ action, seconds: 10 })
    assert.equal(result.success, true, action)
    assert.equal(media[key], expected)
  }
  media.duration = Infinity
  media.volume = 1
  media.playbackRate = 3
  for (const action of ['seek_forward','volume_up','speed_up']) {
    assert.equal((await controlMedia({ action })).success, false)
  }
  document.querySelectorAll = () => []
  assert.equal((await controlMedia({ action: 'play' })).success, false)

  const { sendWebCommand } = await load('frontend/src/services/extensionBridge')
  const listeners = new Set()
  let installed = false
  document.documentElement = { getAttribute: () => installed ? 'installed' : null }
  globalThis.window = {
    location: { origin: 'http://localhost:5173' },
    addEventListener: (_, cb) => listeners.add(cb),
    removeEventListener: (_, cb) => listeners.delete(cb),
    setTimeout: cb => schedule(cb, 5), clearTimeout, postMessage() {},
  }
  await assert.rejects(sendWebCommand({ action: 'play' }), /not installed/)
  installed = true
  await assert.rejects(sendWebCommand({ action: 'play' }), /disconnected/)
  assert.equal(listeners.size, 0)
  window.postMessage = request => {
    for (const cb of listeners) {
      const data = { source: 'VISUALFLOW_EXTENSION', requestId: request.requestId, success: true,
        result: { success: true, feedback: 'Paused' } }
      cb({ source: window, origin: 'https://example.org', data })
      cb({ source: window, origin: window.location.origin, data: { ...data, requestId: 'wrong' } })
      assert.equal(listeners.size, 1)
      cb({ source: window, origin: window.location.origin, data })
    }
  }
  assert.equal((await sendWebCommand({ action: 'pause' })).feedback, 'Paused')
  assert.equal(listeners.size, 0)
  const engine = new InteractionEngine()
  engine.setActiveModule('web')
  let calls = 0
  const release = engine.registerHandler('web', () => { calls++ })
  assert.equal(await engine.dispatch(parse('next tab')), 'handled')
  assert.equal(await engine.dispatch(parse('next tab')), 'duplicate')
  assert.equal(calls, 1)
  release()
  assert.equal(await engine.dispatch(parse('next tab')), 'inactive')

  const origin = 'http://localhost:5173'
  const controller = { id: 1, index: 0, active: true, url: origin + '/web', windowId: 9 }
  const sender = { id: 'vf', origin, url: controller.url, frameId: 0, tab: controller }
  const external = { id: 2, index: 1, url: 'https://example.org/', windowId: 9 }
  const items = [controller, external, { id: 3, index: 2, url: 'chrome://settings', windowId: 9 }]
  const removed = []
  const event = () => ({ addListener(fn) { this.fire = fn } })
  let permitted = true
  globalThis.chrome = { runtime: { id: 'vf' }, permissions: { contains: async () => permitted },
    tabs: { onActivated: event(), onRemoved: event(), onUpdated: event(),
      query: async () => items, get: async id => items.find(t => t.id === id),
      sendMessage: async () => ({ ok: true }), remove: async id => removed.push(id) } }
  const { handleWebCommand } = await load('chrome-extension/src/background/webCommands')
  globalThis.setTimeout = (fn, ms, ...args) => {
    const timer = schedule(fn, ms, ...args)
    timers.add(timer)
    return timer
  }
  let forwarded = 0
  const run = (payload, requestId = crypto.randomUUID(), who = sender) =>
    handleWebCommand({ type: 'VF_WEB_COMMAND', payload, requestId }, who, url => url.startsWith('https:'),
      async (id, msg) => {
        forwarded++
        assert.equal(id, 2)
        assert.equal(msg.type, 'VF_WEB_PAGE')
        return { success: true, feedback: 'Scrolled down.' }
      })
  const down = { action: 'scroll_down', selected: 2 }
  assert.equal((await run({ action: 'scroll_down' })).success, false)
  assert.equal((await run(down, 'bad', { ...sender, origin: 'https://example.org' })).success, false)
  assert.equal((await run({ action: 'select_tab', target: 3 })).success, false)
  assert.equal((await run({ action: 'select_tab', target: 2 })).selected, 2)
  assert.equal((await run(down, 'once')).success, true)
  assert.equal((await run(down, 'once')).success, false)
  permitted = false
  assert.match((await run(down)).feedback, /Website Access/)
  assert.equal(forwarded, 1)
  const ask = async () => (await run({ action: 'close_tab', selected: 2 })).confirmation
  const confirm = confirmation => run({ action: 'confirm_close', selected: 2, confirmation })
  const first = await ask()
  chrome.tabs.onActivated.fire({ windowId: 9 })
  assert.equal((await confirm(first)).success, false)
  const second = await ask()
  chrome.tabs.onUpdated.fire(2, { status: 'loading' })
  assert.equal((await confirm(second)).success, false)
  const third = await ask()
  await run({ action: 'cancel_close' })
  assert.equal((await confirm(third)).success, false)
  const expired = await ask()
  const now = Date.now
  try {
    Date.now = () => now() + 16000
    assert.equal((await confirm(expired)).success, false)
  } finally { Date.now = now }
  assert.deepEqual(removed, [])
  const token = await ask()
  assert.equal((await confirm(token)).success, true)
  assert.equal((await confirm(token)).success, false)
  assert.deepEqual(removed, [2])
  console.log('Web recognition, routing, validation and close confirmation checks passed')
} finally {
  globalThis.setTimeout = schedule
  for (const timer of timers) clearTimeout(timer)
  await server.close()
}
