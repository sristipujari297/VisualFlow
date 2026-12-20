import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({ optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false }, appType: 'custom' })
const load = path => server.ssrLoadModule('/src/' + path + '.ts')
try {
  const { recognizeSearch: parse } = await load('inputs/voice/IntentProcessor')
  const { searchUrl, openSearch } = await load('services/search')
  for (const [phrase, service, query] of [
    ['  Google  C++ & C# ', 'Google', 'C++ & C#'],
    ['look up binary trees', 'Google', 'binary trees'],
    ['find videos about React', 'YouTube', 'React'],
    ['search Gmail for résumé', 'Gmail', 'résumé'],
    ['find unread emails', 'Gmail', 'is:unread'],
    ['show starred emails', 'Gmail', 'is:starred'],
    ['find emails with attachments', 'Gmail', 'has:attachment'],
    ['find PDFs in drive', 'Google Drive', 'type:pdf'],
    ['find presentations in drive', 'Google Drive', 'type:presentation'],
    ['find spreadsheets in drive', 'Google Drive', 'type:spreadsheet'],
    ['Search Google Drive for A+B', 'Google Drive', 'A+B'],
    ['find pictures of flowers', 'Google Photos', 'flowers'],
  ]) {
    const intent = parse(phrase, 'voice')
    assert.equal(intent.service, service)
    assert.equal(intent.query, query)
    assert.equal(intent.source, 'voice')
  }
  for (const text of ['Search Gmail for', 'Search Bing for x', 'Find', '']) {
    assert.equal(parse(text, 'manual', 'Google'), null)
  }
  assert.equal(parse('internship', 'manual', 'Gmail').service, 'Gmail')
  assert.equal(new URL(searchUrl(parse('Google C++ & C#'))).searchParams.get('q'), 'C++ & C#')
  assert.equal(new URL(searchUrl(parse('Google https://example.org'))).hostname, 'www.google.com')
  assert.equal(new URL(searchUrl(parse('Find emails from Rahul'))).hash, '#search/from%3ARahul')
  assert.equal(new URL(searchUrl(parse('Find files named A+B'))).searchParams.get('q'), 'title:"A+B"')
  assert.equal(searchUrl(parse('find photos of trees')), 'https://photos.google.com/')
  for (const [phrase, query] of [
    ['Search Google Photos for mountains', 'mountains'], ['Find photos of beaches', 'beaches'],
    ['Show photos of dogs', 'dogs'], ['Search photos for birthday', 'birthday'],
    ['Find photos of Mumbai', 'Mumbai'], ['Show pictures of sunsets', 'sunsets'],
    ['Search Google Photos for December 2025', 'December 2025'],
    ['Find pictures of मुंबई & São Paulo, 2025!', 'मुंबई & São Paulo, 2025!'],
  ]) {
    for (const source of ['manual', 'voice']) {
      const photo = parse(phrase, source)
      assert.equal(photo.query, query)
      assert.equal(photo.service, 'Google Photos')
      assert.equal(openSearch(photo), false)
    }
  }
  for (const phrase of ['Search Google Photos for', 'find pictures of ...', 'Show photos of']) {
    assert.equal(parse(phrase, 'voice', 'Google'), null)
  }
  globalThis.window = { location: { hash: '#media' }, open: () => null }
  assert.equal(openSearch(parse('Google CSS')), false)

  const { runPhotosSearch } = await load('services/search')
  for (const [phrase, query] of [
    ['Find pictures of flowers', 'flowers'], ['Show photos of cats', 'cats'],
    ['Search Photos for Mumbai', 'Mumbai'], ['Find photos of birthday', 'birthday'],
    ['Search Google Photos for December 2025', 'December 2025'],
    ['Find photos of caf\u00e9 + C# & friends!', 'caf\u00e9 + C# & friends!'],
  ]) {
    for (const source of ['voice', 'manual']) assert.equal(parse(phrase, source).query, query)
  }
  let status = null
  globalThis.document = { documentElement: { getAttribute: () => status } }
  assert.match(await runPhotosSearch('...'), /valid/)
  assert.match(await runPhotosSearch('cats'), /not installed.*Copy/)
  status = 'invalidated'
  assert.match(await runPhotosSearch('cats'), /reloaded.*Copy/)
  status = 'installed'
  let listener, sent = 0, submitted = false
  window.location.origin = 'http://localhost:5173'
  window.addEventListener = (_, fn) => { listener = fn }
  window.removeEventListener = () => { listener = null }
  window.setTimeout = setTimeout
  window.clearTimeout = clearTimeout
  window.postMessage = request => {
    sent++
    assert.equal(request.type, 'VF_PHOTOS_SEARCH')
    assert.equal(request.query, 'cats')
    const data = { source: 'VISUALFLOW_EXTENSION', requestId: request.requestId,
      success: true, result: { submitted } }
    listener({ source: window, origin: 'https://untrusted.invalid', data })
    listener({ source: window, origin: window.location.origin, data })
  }
  assert.match(await runPhotosSearch('cats'), /not confirm.*Copy/)
  submitted = true
  const first = runPhotosSearch('cats')
  assert.equal(first, runPhotosSearch('cats'))
  assert.match(await first, /Search submitted/)
  assert.equal(sent, 2)
  window.postMessage = () => {}
  window.setTimeout = fn => setTimeout(fn, 1)
  assert.match(await runPhotosSearch('cats'), /disconnected.*Copy/)
  delete globalThis.document
  globalThis.window = { location: { hash: '#media' }, open: () => null }

  let stored = '{"seek":999,"history":"yes","language":null}'
  globalThis.localStorage = { getItem: () => stored, setItem: (_, data) => { stored = data } }
  const prefs = await load('services/preferences')
  assert.deepEqual(prefs.preferences(), prefs.defaults)
  prefs.save({ history: true, seek: 15 }, [{ service: 'Google', text: 'CSS' }])
  assert.equal(JSON.parse(stored).seek, 15)
  assert.equal(JSON.parse(stored).recent.length, 1)
  prefs.save({ history: false })
  assert.equal(JSON.parse(stored).recent.length, 0)
  const { assist, currentPage } = await load('services/assistant')
  assert.match(assist('Help'), /play/)
  assert.equal(assist('stop'), null)
  assert.equal(assist('Search Google for open dashboard'), null)
  assist('enable voice feedback')
  assert.equal(prefs.preferences().spoken, true)
  let stopped = false
  window.speechSynthesis = { cancel() { stopped = true } }
  assist('stop speaking')
  assert.ok(stopped)
  const routes = []
  const navigate = path => routes.push(path)
  for (const [label, path, page] of [
    ['Smart Search', '/dashboard#search', 'search'], ['Media', '/dashboard#media', 'media'],
    ['Settings', '/dashboard#settings', 'settings'], ['Dashboard', '/dashboard', 'overview'],
    ['Documents', '/documents', 'documents'], ['PDF viewer', '/documents', 'documents'],
    ['presentation', '/documents', 'documents'], ['Web Navigator', '/web', 'web'],
  ]) {
    const before = routes.length
    const from = page === 'overview' ? 'web' : 'overview'
    assist('Open ' + label + '.', navigate, from)
    assert.deepEqual(routes.slice(before), [path])
    assert.equal(currentPage(new URL(path, 'http://localhost')), page)
    assert.ok(assist('What can I say', navigate, page))
    assert.ok(assist('Where am I', navigate, page))
  }
  const count = routes.length
  window.confirm = () => false
  window.document = { querySelector: () => ({}) }
  assert.match(assist('open dashboard', navigate, 'media'), /Staying/)
  assert.match(assist('open web navigator', navigate, 'documents', { viewer: null }), /Staying/)
  assert.match(assist('where am I', navigate, 'documents', { viewer: 'PDF viewer' }), /PDF viewer/)
  assert.match(assist('where am I', navigate, 'web'), /Web Navigator/)
  assert.equal(routes.length, count)
  delete window.document
  const { listenForCommand } = await load('inputs/voice/SpeechToText')
  let error
  assert.equal(listenForCommand({ onError: message => { error = message } }), null)
  assert.match(error, /unavailable/)
  const { recognizeCommand } = await load('inputs/voice/CommandRecognizer')
  for (const [text, module] of [['next slide', 'ppt'], ['previous page', 'pdf'], ['go back', 'web']]) {
    assert.equal(recognizeCommand(text, 'voice').module, module)
  }
  const phrases = [
    'play|play video|play music|resume|resume video|continue playing',
    'pause|pause video|pause music|stop|stop video|stop playback',
    'restart|restart video|play from beginning|start over',
    'skip forward|forward|fast forward|forward 10 seconds|skip forward 10 seconds|forward ten seconds',
    'skip backward|rewind|rewind 10 seconds|go back 10 seconds|rewind ten seconds',
    'increase volume|volume up|louder|decrease volume|volume down|lower volume|quieter',
    'mute|mute video|mute audio|unmute|unmute video|unmute audio',
    'increase speed|speed up|play faster|decrease speed|slow down|play slower|normal speed|reset speed',
    'fullscreen|full screen|enter fullscreen|enter full screen|exit fullscreen|exit full screen',
  ].flatMap(group => group.split('|'))
  assert.equal(phrases.length, 54)
  for (const phrase of phrases) assert.equal(recognizeCommand(phrase, 'voice')?.module, 'media', phrase)
  const { executeMediaCommand } = await load('modules/media/actions/MediaActions')
  const media = { duration: 60, readyState: 4, currentTime: 0 }
  for (const [phrase, position] of [['forward',15], ['forward ten seconds',25], ['rewind',10]]) {
    await executeMediaCommand(media, recognizeCommand(phrase, 'voice'), null, prefs.preferences())
    assert.equal(media.currentTime, position)
  }
  console.log('Person 3 regression checks passed')
} finally {
  await server.close()
}
