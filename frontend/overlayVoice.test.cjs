// Run from frontend after building chrome-extension/dist. No personal profile or real microphone.
const { spawn } = require('node:child_process')
const fs = require('node:fs'), os = require('node:os'), path = require('node:path')
const http = require('node:http'), assert = require('node:assert/strict')
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'vf-voice-'))
const ext = path.join(temp, 'extension')
fs.cpSync('../chrome-extension/dist', ext, { recursive: true })
// Only this disposable copy can access the local fixture without the manual Website Access prompt.
const manifestPath = path.join(ext, 'manifest.json')
const manifest = JSON.parse(fs.readFileSync(manifestPath))
manifest.host_permissions.push('http://127.0.0.1/*')
manifest.content_scripts.push({matches:['http://127.0.0.1:3001/*'], js:['content/content.js','test.js']})
fs.writeFileSync(path.join(ext,'test.js'),"if(location.port==='3001')chrome.runtime.sendMessage({type:'VF_TEST_PAGE'})")
fs.writeFileSync(manifestPath, JSON.stringify(manifest))
fs.appendFileSync(path.join(ext, 'background/background.js'), `
;chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg.type !== 'VF_TEST_PAGE' || !sender.url.startsWith('http://127.0.0.1:3001/')) return
  void (async()=>{const id=sender.tab.id
  await chrome.storage.local.set({visualflow_floating_tab_id:id,
    visualflow_extension_state:{inputs:{handTracking:false,voiceInput:true}}})
  await chrome.tabs.sendMessage(id,{type:'VF_FLOATING_PANEL_SHOW',dashboardOrigin:'http://127.0.0.1:3000'})})()
})
`)

const styles=fs.readFileSync(path.join('dist/assets',fs.readdirSync('dist/assets').find(n=>n.endsWith('.css'))),'utf8')
const js = require('esbuild').buildSync({
  stdin: { loader: 'tsx', resolveDir: process.cwd(), contents: `
import {createRoot} from 'react-dom/client'
import {MemoryRouter} from 'react-router-dom'
import {useWebCommands} from './src/modules/web/useWebCommands'
import {VoiceContext,useVoiceController} from './src/hooks/useVoiceRecognition'
import Assistant from './src/components/controls/FloatingAssistant'
import {FloatingControlPanel} from './src/components/controls/FloatingControlPanel'
import {save} from './src/services/preferences'
const root = createRoot(document.getElementById('root'))
if (location.pathname === '/floating-control') {
  root.render(<FloatingControlPanel/>)
} else {
  window.supported = !!(window.SpeechRecognition || window.webkitSpeechRecognition)
  window.permission = 'denied'
  navigator.permissions.query = async () => ({state:window.permission})
  window.count = window.peak = 0
  window.SpeechRecognition = class {
    start(){window.rec=this;window.peak=Math.max(++window.count,window.peak);if(window.auto)this.onstart()}
    abort(){window.count--}
  }
  window.say = text => {
    const r=window.rec
    const e={results:[[{transcript:text}]]}
    r.onresult(e); r.onresult?.(e)
    if (r.onend) {window.count--; r.onend()}
  }
  function Fixture(){
    const mic=useVoiceController('/web')
    useWebCommands()
    window.startAgain=()=>mic.start('assistant')
    return <VoiceContext.Provider value={mic}><Assistant page="web"/></VoiceContext.Provider>
  }
  window.hideLabels=()=>save({transcript:false})
  window.cleanup=()=>root.unmount()
  root.render(<MemoryRouter initialEntries={['/web']}><Fixture/></MemoryRouter>)
}
` }, bundle:true, write:false, jsx:'automatic', loader:{'.css':'empty'},
  define:{'process.env.NODE_ENV':'"production"'}
}).outputFiles[0].text
const servers = [3000,3001].map(port => http.createServer((req,res)=>{
  if(req.url === '/test.js'){res.setHeader('Content-Type','text/javascript');return res.end(js)}
  res.setHeader('Content-Type','text/html')
  res.end(port===3000 ? '<!doctype html><title>VisualFlow test</title><style>'+styles+'</style><div id="root"></div><script src="/test.js"></script>' :
    '<!doctype html><body style="height:3500px"><video muted style="position:fixed;left:10px;top:10px;width:320px;height:200px"></video></body>')
}))
const browserPath = process.env.VF_TEST_BROWSER || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
let browser, request = 0
async function until(test, label) {
  for (let i=0;i<75;i++) {if (await test()) return; await wait(150)}
  throw Error('Timed out waiting for '+label)
}
async function run() {
  for (const server of servers) await new Promise(resolve=>server.listen(3000+servers.indexOf(server),'127.0.0.1',resolve))
  const profile = path.join(temp,'profile')
  browser=spawn(browserPath,['--headless','--no-first-run','--disable-gpu','--remote-debugging-port=0',
    '--user-data-dir='+profile,'--load-extension='+ext,'about:blank'],{windowsHide:true,stdio:'ignore'})
  const file=path.join(profile,'DevToolsActivePort')
  await until(()=>fs.existsSync(file),'browser')
  const port=parseInt(fs.readFileSync(file,'utf8'))
  async function connect(id) {
    const tabs=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json()
    const socket=new WebSocket(tabs.find(t=>id?t.id===id:t.type==='page').webSocketDebuggerUrl)
    await new Promise(resolve=>socket.onopen=resolve)
    const pending=new Map()
    let panel
    socket.onmessage=e=>{
      const m=JSON.parse(e.data)
      const ctx=m.params?.context
      if(m.method==='Runtime.exceptionThrown')console.log(m.params.exceptionDetails?.exception?.description?.slice(0,150))
      if (ctx?.auxData?.isDefault && ctx.origin==='http://127.0.0.1:3000') panel=ctx.id
      if(m.id){pending.get(m.id)?.(m.result);pending.delete(m.id)}
    }
    const send=(method,params={})=>new Promise(resolve=>{
      pending.set(++request,resolve)
      socket.send(JSON.stringify({method,params,id:request}))
    })
    const evaluate=async (expression,frame=false)=>{
      if(frame && !panel)return
      const result=await send('Runtime.evaluate',{expression,contextId:frame?panel:undefined,awaitPromise:true,returnByValue:true})
      return result?.result?.value
    }
    await send('Runtime.enable')
    return {send,evaluate}
  }
  const web=await connect()
  await web.send('Page.navigate',{url:'http://127.0.0.1:3000/web'})
  await until(()=>web.evaluate('!!window.say'),'web fixture')
  console.log('Browser speech API present:',await web.evaluate('supported'))
  const {targetId}=await web.send('Target.createTarget',{url:'http://127.0.0.1:3001/'})
  const page=await connect(targetId)
  const panel=expr=>page.evaluate(expr,true)
  const status=()=>panel('document.querySelector("section[aria-label]")?.innerText')
  const expect=async text=>{
    try {await until(async()=> (await status())?.includes(text), text)}
    catch(error){console.log('host',await page.evaluate('document.body.innerHTML.slice(-270)')); console.log('Overlay:',await status(),await panel('document.body.innerText.slice(0,400)'));throw error}
  }
  async function click(selector) {
    await panel('document.querySelector('+JSON.stringify(selector)+').scrollIntoView({block:"center"})')
    await wait(150)
    const rect=await panel("document.querySelector("+JSON.stringify(selector)+")?.getBoundingClientRect().toJSON()")
    assert.ok(rect,selector)
    const host=await page.evaluate("document.getElementById('visualflow-live-controller').getBoundingClientRect().toJSON()")
    for(const type of ['mousePressed','mouseReleased'])await page.send('Input.dispatchMouseEvent',
      {type,x:host.x+rect.x+rect.width/2,y:host.y+rect.y+rect.height/2,button:'left',clickCount:1})
  }
  await expect('Microphone off')
  assert.equal(await panel('document.querySelector("video").srcObject===null'),true)
  const button='section[aria-label] button'
  await click(button); await expect('Permission denied')
  assert.equal(await web.evaluate('count'),0)
  await web.evaluate("window.permission='granted'")
  await click('input[role=switch]')
  await until(()=>panel('document.querySelector("input").checked'),'hands-free')
  await click(button);await expect('Connecting')
  await web.evaluate('window.auto=true;rec.onstart();startAgain()')
  await expect('Listening')
  console.log('Verified off, denial, camera off, hands-free, connecting, recognition start')
  await page.evaluate('(()=>{const c=document.createElement("canvas"),v=document.querySelector("video"); v.srcObject=c.captureStream(12);setInterval(()=>c.getContext("2d").fillRect(1,1,10,10),80);return v.play()})()')
  await web.evaluate("say('pause video')")
  await expect('Paused')
  assert.ok(await page.evaluate('document.querySelector("video").paused'))
  await expect('Listening')
  await web.evaluate("say('resume video')")
  await expect('Playing')
  await expect('Listening')
  const say = async (phrase, expected) => {
    await expect('Listening')
    await web.evaluate('say(' + JSON.stringify(phrase) + ')')
    await expect(expected)
    await expect('Listening')
  }
  await say('unmute','Unmuted')
  await say('mute','Muted')
  await say('decrease volume','Volume 90%')
  await say('increase volume','Volume 100%')
  await say('pause video','Paused')
  await say('play video','Playing')
  // Generate a seekable 30-second PCM source in memory. No microphone is used.
  await page.evaluate(`new Promise(resolve=>{
    const v=document.querySelector('video'), n=240000
    v.pause();v.srcObject=null
    const b=new Uint8Array(44+n),d=new DataView(b.buffer)
    for(const [i,s] of [[0,'RIFF'],[8,'WAVEfmt '],[36,'data']])b.set(new TextEncoder().encode(s),i)
    for(const [i,k] of [[4,n+36],[16,16],[24,8000],[28,8000],[40,n]])d.setUint32(i,k,true)
    for(const [i,k] of [[20,1],[22,1],[32,1],[34,8]])d.setUint16(i,k,true)
    b.fill(128,44);v.oncanplay=()=>resolve(true);v.src=URL.createObjectURL(new Blob([b],{type:'audio/wav'}))
  })`)
  await say('forward 10 seconds','Skipped forward')
  assert.equal(await page.evaluate("document.querySelector('video').currentTime"),10)
  await say('rewind 10 seconds','Skipped back')
  assert.equal(await page.evaluate("document.querySelector('video').currentTime"),0)
  await say('increase playback speed','Speed 1.25')
  await say('normal speed','Speed 1\u00d7')
  await web.evaluate("hideLabels();say('scroll down')")
  await expect('Scrolled down.')
  assert.ok(await page.evaluate('scrollY>0'))
  assert.ok(!(await status()).includes('Heard:'))
  await expect('Listening')
  await say('scroll up','Scrolled up')
  await click('[aria-label="Minimize controller"]')
  await until(()=>panel('!!document.querySelector(\'header [aria-label="Listening"]\')'),'minimized microphone')
  await click('[aria-label="Expand controller"]')
  await expect('Listening')
  await say('close current tab','Confirm close')
  await say('cancel','Close cancelled')
  const other=await web.send('Target.createTarget',{url:'about:blank',background:true})
  await say('next tab','Switched to tab 3')
  await say('previous tab','Switched to tab 2')
  await web.send('Target.closeTarget',{targetId:other.targetId})
  console.log('Verified media, seeks, scroll, minimize, cancel and tab switching')
  await web.evaluate("say('stop listening')")
  await expect('Microphone off')
  assert.equal(await web.evaluate('count'),0)
  await click(button); await expect('Listening')
  await click(button); await expect('Microphone off')
  assert.equal(await web.evaluate('peak'),1)
  await click(button);await expect('Listening')
  await click('[aria-label="Pause controls"]')
  await expect('Controls paused')
  assert.equal(await web.evaluate('count'),0)
  await click('[aria-label="Resume controls"]')
  await expect('Microphone off')
  await click('summary')
  assert.ok(await panel('document.querySelector("details").open'))
  await click('summary')
  await click(button);await expect('Listening')
  await web.evaluate('cleanup()')
  await expect('Controller disconnected')
  assert.equal(await web.evaluate('count'),0)
  console.log('Overlay command execution, feedback, transcript preference, stop and cleanup passed')
}
const timeout=setTimeout(()=>{browser?.kill();process.exit(1)},90000)
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{
  clearTimeout(timeout)
  browser?.kill()
  for(const s of servers)s.close()
})

