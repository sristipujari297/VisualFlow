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

  let stored = '{"seek":999,"history":"yes","language":null}'
  globalThis.localStorage = { getItem: () => stored, setItem: (_, data) => { stored = data } }
  const prefs = await load('services/preferences')
  assert.deepEqual(prefs.preferences(), prefs.defaults)
  prefs.save({ history: true, seek: 15 }, [{ service: 'Google', text: 'CSS' }])
  assert.equal(JSON.parse(stored).seek, 15)
  assert.equal(JSON.parse(stored).recent.length, 1)
  prefs.save({ history: false })
  assert.equal(JSON.parse(stored).recent.length, 0)
  const { assist } = await load('services/assistant')
  assert.match(assist('Help'), /play/)
  assert.equal(assist('stop'), null)
  assert.equal(assist('Search Google for open dashboard'), null)
  assist('enable voice feedback')
  assert.equal(prefs.preferences().spoken, true)
  let stopped = false
  window.speechSynthesis = { cancel() { stopped = true } }
  assist('stop speaking')
  assert.ok(stopped)
  assist('open smart search')
  assert.equal(window.location.hash, 'search')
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
