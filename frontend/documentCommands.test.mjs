import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({ optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false }, appType: 'custom' })
try {
  const load = name => server.ssrLoadModule('/src/' + name + '.ts')
  const { recognizeCommand } = await load('inputs/voice/CommandRecognizer')
  const { executeDocumentCommand: execute } = await load('hooks/useDocumentCommands')
  const { InteractionEngine } = await load('interaction/InteractionEngine')
  const parse = (text, context = 'pdf') => recognizeCommand(text, 'voice', context)
  assert.equal(parse('scroll down', 'assistant').module, 'web')
  assert.equal(parse('fullscreen', 'assistant').module, 'media')
  assert.equal(parse('go to page twenty-one').target, 21)
  assert.equal(parse('open slide fifteen').target, 15)
  assert.equal(parse('jump to page twenty one').target, 21)
  assert.equal(parse('go to slide 3').target, 3)
  assert.equal(parse('search google for next slide'), null)
  assert.equal(parse('find photos of last page'), null)
  assert.match(await execute(parse('next'), () => null), /open a document/)
  globalThis.document = { fullscreenElement: null }
  for (const [module, unit] of [['ppt', 'slide'], ['pdf', 'page']]) {
    const state = { pageNumber: 1, numPages: 21, zoom: 1 }
    const stage = { scrollTop: 0, scrollHeight: 900, clientHeight: 400 }
    const viewer = {
      state, stage, container: {},
      nextPage: () => state.pageNumber++, previousPage: () => state.pageNumber--,
      goToPage: n => { state.pageNumber = n },
      zoomIn: () => state.zoom += .25, zoomOut: () => state.zoom -= .25,
      scrollDown: () => stage.scrollTop += 240, scrollUp: () => stage.scrollTop -= 240,
      toggleFullscreen: async () => { document.fullscreenElement = document.fullscreenElement ? null : viewer.container },
    }
    const read = () => ({ ...viewer, state: { ...state } })
    const run = text => execute(parse(text, module), read)
    assert.match(await run('previous'), /first/)
    assert.match(await run('next ' + unit), /2 of 21/)
    assert.match(await run('previous ' + unit), /1 of 21/)
    assert.match(await run('open ' + unit + ' three'), /3 of 21/)
    assert.match(await run('last ' + unit), /21 of 21/)
    assert.match(await run('next'), /last/)
    assert.match(await run('first ' + unit), /1 of 21/)
    for (const bad of ['0', '-2', '2.5', 'two three', 'zero', '22', 'minus ten', 'one hundred', '']) {
      assert.match(await run('go to ' + unit + ' ' + bad), /does not exist/)
      assert.equal(state.pageNumber, 1)
    }
    for (const text of ['which ' + unit + ' am I on?', 'what is the current ' + unit]) {
      assert.match(await run(text), /1 of 21/)
    }
    assert.match(await run('how many ' + unit + 's are there'), /contains 21/)
    assert.match(await run('zoom in'), /125%/)
    assert.match(await run('zoom out'), /100%/)
    await run('scroll down')
    assert.equal(stage.scrollTop, 240)
    await run('scroll up')
    assert.equal(stage.scrollTop, 0)
    await run('fullscreen')
    assert.match(await run('enter fullscreen'), /Already/)
    assert.equal(document.fullscreenElement, viewer.container)
    await run('exit fullscreen')
    assert.equal(document.fullscreenElement, null)
    viewer.toggleFullscreen = async () => { throw Error('blocked') }
    assert.match(await run('fullscreen'), /Click Full screen/)
    const engine = new InteractionEngine()
    engine.setActiveModule(module)
    const release = engine.registerHandler(module, cmd => execute(cmd, read))
    const jump = parse('go to ' + unit + ' 5', module)
    assert.equal(await engine.dispatch(jump), 'handled')
    assert.equal(await engine.dispatch(jump), 'duplicate')
    assert.equal(await engine.dispatch({ ...jump, source: 'manual', target: 6 }), 'handled')
    assert.equal(state.pageNumber, 6)
    release()
    assert.equal(await engine.dispatch(jump), 'inactive')
    viewer.nextPage = () => {}
    assert.match(await run('next'), /not confirmed/)
  }
  console.log('Document command regression checks passed')
} finally {
  await server.close()
}
