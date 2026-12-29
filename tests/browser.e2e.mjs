import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { spawn, execFile } from 'node:child_process'
import { promisify } from 'node:util'
import {
  mkdir, mkdtemp, writeFile, readFile, readdir, rename, rm, stat
} from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { makePng, okResponse, validKey, storage, fakeFiles, jpeg, jpegRotated, webp } from './helpers.mjs'
import { inspectImage } from '../src/image.js'
import { studio } from '../src/studio.js'

const run = promisify(execFile)
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
const root = fileURLToPath(new URL('../', import.meta.url))
const app = process.env.DSH_DESKTOP_APP || '/Applications/DeepSeek Harness.app'
const executable = join(app, 'Contents/MacOS/DeepSeek Harness')
const cli = join(app, 'Contents/Resources/app.asar/dsh/node_modules/@deepseek-ai/dsh/lib/bin.js')
const chromeExecutable = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const keep = process.env.KEEP_BROWSER_TEST === '1'

class Cdp {
  constructor(url) {
    this.url = url
    this.nextId = 0
    this.pending = new Map()
    this.events = new Map()
  }
  async open() {
    this.ws = new WebSocket(this.url)
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true })
      this.ws.addEventListener('error', reject, { once: true })
    })
    this.ws.addEventListener('message', event => {
      const message = JSON.parse(event.data)
      if (!message.id) {
        for (const handler of this.events.get(message.method) ?? []) {
          Promise.resolve(handler(message.params)).catch(() => {})
        }
        return
      }
      const pending = this.pending.get(message.id)
      if (!pending) return
      this.pending.delete(message.id)
      if (message.error) pending.reject(Error(JSON.stringify(message.error)))
      else pending.resolve(message.result)
    })
    await this.send('Runtime.enable')
    await this.send('Page.enable')
    return this
  }
  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++this.nextId
      this.pending.set(id, { resolve, reject })
      this.ws.send(JSON.stringify({ id, method, params }))
    })
  }
  on(method, handler) {
    if (!this.events.has(method)) this.events.set(method, [])
    this.events.get(method).push(handler)
  }
  async eval(expression) {
    const result = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true })
    if (result.exceptionDetails) throw Error(result.exceptionDetails.text + ': ' + (result.exceptionDetails.exception?.description || ''))
    return result.result.value
  }
  async waitFor(expression, timeout = 15000) {
    const end = Date.now() + timeout
    while (Date.now() < end) {
      if (await this.eval(`Boolean(${expression})`)) return
      await sleep(100)
    }
    throw Error('timed out waiting for: ' + expression)
  }
  close() { this.ws?.close() }
}

if (process.platform !== 'darwin' || process.env.SKIP_DSH_BROWSER_TESTS === '1') {
  console.log('SKIP: real DSH browser regression currently requires macOS Desktop + Chrome')
  process.exit(0)
}

let base
let server
let chrome
let cdp
try {
  base = await mkdtemp(join(await (await import('node:fs/promises')).realpath(tmpdir()), 'gpt-image-browser-test-'))
  const home = join(base, 'home')
  const packDir = join(base, 'pack')
  const unpack = join(base, 'unpacked')
  const mockDir = join(base, 'mock')
  await Promise.all([mkdir(join(home, '.config'), { recursive: true }), mkdir(packDir), mkdir(unpack), mkdir(mockDir)])
  const packCache = join(base, 'npm-cache')
  await mkdir(packCache)
  const packed = JSON.parse((await run('npm', [
    'pack', '--json', '--ignore-scripts', '--offline', '--cache', packCache, '--pack-destination', packDir
  ], { cwd: root, maxBuffer: 8 * 1024 * 1024 })).stdout)[0]
  const tarball = join(packDir, packed.filename)
  await run('tar', ['-xzf', tarball, '-C', unpack])
  const packageDir = join(unpack, 'package')

  const bin = join(base, 'bin')
  await mkdir(bin)
  const pnpm = join(app, 'Contents/Resources/runtime/primary-runtime/dependencies/pnpm/bin/pnpm.mjs')
  await writeFile(join(bin, 'pnpm'), `#!/bin/sh\nexec node "${pnpm}" "$@"\n`, { mode: 0o700 })
  const mockPngPath = join(base, 'mock-output.png')
  const mockPng = makePng(180, 180, { colorType: 2 })
  await writeFile(mockPngPath, mockPng)
  const controlPath = join(mockDir, 'control.json')
  const setMock = mode => writeFile(controlPath, JSON.stringify({ mode, pngPath: mockPngPath }))
  await setMock('ok')

  const env = {
    ...process.env,
    HOME: home,
    DSH_HOME: join(home, '.dsh'),
    XDG_CONFIG_HOME: join(home, '.config'),
    XDG_CACHE_HOME: join(home, '.cache'),
    PATH: `${bin}:${process.env.PATH}`,
    DSH_GPT_IMAGE_MOCK_DIR: mockDir,
    OPENAI_API_KEY: 'sk-dummy-browser-regression-not-real',
    ELECTRON_RUN_AS_NODE: '1'
  }
  const dsh = async args => run(executable, [cli, ...args], { env, cwd: root, maxBuffer: 8 * 1024 * 1024 })
  await dsh(['web', '--help'])
  await dsh(['plugin', '--profile', 'web', 'add', packageDir])
  const dump = await dsh(['--profile', 'web', '--dump-config'])
  assert.match(dump.stdout, /id: dsh-gpt-image-studio/)

  server = spawn(executable, [
    '--import', pathToFileURL(join(root, 'tests/mock-upstream.mjs')).href,
    cli, '--profile', 'web', '--host', '127.0.0.1', '--port', '0', '--no-open'
  ], { env, cwd: root, stdio: ['ignore', 'pipe', 'pipe'] })
  let serverOut = ''
  let serverErr = ''
  server.stdout.on('data', chunk => { serverOut += chunk })
  server.stderr.on('data', chunk => { serverErr += chunk })
  let webUrl
  for (let i = 0; i < 300; i++) {
    const match = serverOut.match(/dsh web: (http:\/\/[^\s]+)/)
    if (match) { webUrl = match[1]; break }
    if (server.exitCode !== null) throw Error('DSH server exited: ' + serverErr.slice(-3000))
    await sleep(100)
  }
  assert.ok(webUrl, 'DSH did not print its web URL: ' + serverErr.slice(-3000))
  const parsedUrl = new URL(webUrl)
  const debugPort = await new Promise((resolve, reject) => {
    import('node:net').then(({ createServer }) => {
      const probe = createServer()
      probe.on('error', reject)
      probe.listen(0, '127.0.0.1', () => {
        const { port } = probe.address()
        probe.close(() => resolve(port))
      })
    })
  })
  chrome = spawn(chromeExecutable, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
    '--lang=zh-CN', '--accept-lang=zh-CN',
    `--user-data-dir=${join(base, 'chrome')}`, '--remote-debugging-address=127.0.0.1', `--remote-debugging-port=${debugPort}`,
    '--window-size=1440,1100', webUrl
  ], { stdio: 'ignore' })
  let targets
  for (let i = 0; i < 100; i++) {
    try { targets = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json() } catch {}
    if (targets?.some(item => item.type === 'page' && item.url.includes(`${parsedUrl.host}`))) break
    await sleep(100)
  }
  const target = targets?.find(item => item.type === 'page' && item.url.includes(parsedUrl.host))
  assert.ok(target, 'Chrome page target not found')
  cdp = await new Cdp(target.webSocketDebuggerUrl).open()

  async function dismissShellDialogs() {
    for (let i = 0; i < 6; i++) {
      const changed = await cdp.eval(`(()=>{
        let b=[...document.querySelectorAll('button')].find(x=>x.innerText.trim()==='继续');
        if(b){b.click();return 'continue'}
        b=[...document.querySelectorAll('button')].find(x=>x.getAttribute('aria-label')==='关闭'&&x.closest('[role=dialog]'));
        if(b){b.click();return 'close'}
        return '';
      })()`)
      if (!changed) break
      await sleep(250)
    }
  }
  async function openStudio() {
    await cdp.send('Page.bringToFront')
    await cdp.waitFor(`[...document.querySelectorAll('button')].some(b=>b.getAttribute('aria-label')==='光绘 · Beta 5')`, 20000)
    await dismissShellDialogs()
    await cdp.eval(`(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.getAttribute('aria-label')==='光绘 · Beta 5');b.click();return true})()`)
    await cdp.waitFor(`!!document.querySelector('.gptimg')`, 10000)
    await sleep(1400)
    await dismissShellDialogs()
    await cdp.waitFor(`!!document.querySelector('.gptimg textarea')`, 5000)
  }
  const clickButton = async (text, scope = '.gptimg') => {
    const clicked = await cdp.eval(`(()=>{
      const b=[...document.querySelectorAll(${JSON.stringify(scope + ' button')})].find(x=>x.innerText.trim()===${JSON.stringify(text)});
      if(!b)return false; if(b.disabled)return 'disabled'; b.click(); return true;
    })()`)
    assert.equal(clicked, true, `button not clickable: ${text} (${clicked})`)
  }
  const setPrompt = async value => {
    await cdp.eval(`(()=>{const t=document.querySelector('.gptimg textarea');const s=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set;s.call(t,${JSON.stringify(value)});t.dispatchEvent(new Event('input',{bubbles:true}));return true})()`)
    await sleep(150)
  }
  const clickPrepare = async () => {
    const clicked = await cdp.eval(`(()=>{
      const b=[...document.querySelectorAll('.gptimg button')].find(x=>['生成图片','应用修改'].includes(x.innerText.trim()));
      if(!b)return 'missing'; if(b.disabled)return 'disabled'; b.click(); return true;
    })()`)
    assert.equal(clicked, true, `prepare button not clickable: ${clicked}`)
  }
  const clickConfirm = async () => {
    const clicked = await cdp.eval(`(()=>{
      const b=[...document.querySelectorAll('.gptimg dialog[aria-labelledby="gptimg-generate-title"] button')]
        .find(x=>x.innerText.includes('确认生成')||x.innerText.startsWith('仍然确认'));
      if(!b)return 'missing'; if(b.disabled)return 'disabled'; b.click(); return true;
    })()`)
    assert.equal(clicked, true, `confirm button not clickable: ${clicked}`)
  }
  const prepareDisabled = () => cdp.eval(`(()=>{const b=[...document.querySelectorAll('.gptimg button')].find(x=>['生成图片','应用修改'].includes(x.innerText.trim()));return b?b.disabled:'missing'})()`)
  const ensureEditing = async () => {
    const hasEditEntry = await cdp.eval(`[...document.querySelectorAll('.gptimg button')].some(b=>b.innerText.trim()==='继续编辑')`)
    if (hasEditEntry) await clickButton('继续编辑')
  }
  const requests = async () => {
    try { return (await readFile(join(mockDir, 'requests.jsonl'), 'utf8')).trim().split('\n').filter(Boolean).map(JSON.parse) } catch { return [] }
  }
  const waitRequests = n => cdp.waitFor(`true`, 1000).then(async () => {
    for (let i = 0; i < 160; i++) { if ((await requests()).length === n) return; await sleep(100) }
    throw Error(`expected ${n} mock requests, got ${(await requests()).length}`)
  })
  const waitGallery = n => cdp.waitFor(`document.querySelectorAll('.gptimg .gallery button').length===${n}`, 20000)
  const setInputFile = async path => {
    await cdp.send('DOM.enable')
    const object = await cdp.send('Runtime.evaluate', { expression: `document.querySelector('.gptimg input[type=file]')` })
    const objectId = object.result?.objectId
    assert.ok(objectId, 'file input not found')
    await cdp.send('DOM.setFileInputFiles', { files: [path], objectId })
  }
  const canvasRect = () => cdp.eval(`(()=>{const c=document.querySelector('.gptimg canvas');if(!c)return null;const r=c.getBoundingClientRect();return JSON.stringify({x:r.x,y:r.y,w:r.width,h:r.height,width:c.width,height:c.height})})()`).then(JSON.parse)
  const mouseDraw = async (from, to) => {
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: from[0], y: from[1], button: 'left', buttons: 1, clickCount: 1 })
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: (from[0] + to[0]) / 2, y: (from[1] + to[1]) / 2, button: 'left', buttons: 1 })
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: to[0], y: to[1], button: 'left', buttons: 1 })
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: to[0], y: to[1], button: 'left', buttons: 0, clickCount: 1 })
    await sleep(250)
  }
  const installReceiptFaultWrapper = async () => cdp.eval(`(()=>{
    if(!window.__gpiOriginalFetch){
      window.__gpiOriginalFetch=window.fetch.bind(window);
      window.__gpiReceiptFault=false;
      window.fetch=async function(input,init){
        const url=typeof input==='string'?input:(input&&input.url)||'';
        if(window.__gpiReconcileDelay&&url.includes('/dsh-gpt-image-studio?request=')){
          const delay=window.__gpiReconcileDelay; window.__gpiReconcileDelay=0;
          await new Promise(resolve=>setTimeout(resolve,delay));
        }
        if(window.__gpiFailStatusQueries>0&&url.startsWith('/dsh-gpt-image-studio')&&(!init||!init.method||init.method==='GET')){
          window.__gpiFailStatusQueries--;
          throw new TypeError('simulated status query failure');
        }
        const headers=(init&&init.headers)||{};
        if(window.__gpiDropCreateResponse&&headers['X-DSH-Image']==='create'){
          window.__gpiDropCreateResponse=false;
          const rest={...(init||{})}; delete rest.signal;
          const detached=window.__gpiOriginalFetch(input,rest);
          detached.catch(()=>{});
          await new Promise(resolve=>setTimeout(resolve,120));
          throw new TypeError('simulated dropped create response');
        }
        const res=await window.__gpiOriginalFetch(input,init);
        if(window.__gpiReceiptFault&&headers['X-DSH-Image']==='create'){
          window.__gpiReceiptFault=false;
          return {ok:res.ok,status:res.status,headers:res.headers,text:async()=>{throw new Error('simulated client body read failure')}};
        }
        return res;
      };
    }
    return true;
  })()`)

  await openStudio()
  console.log('browser: initial studio loaded')
  await cdp.waitFor(`document.querySelector('.gptimg')?.innerText.includes('历史图库 · 0')`, 10000)
  // Only the isolated DSH credential store and mock model list are used here.
  await clickButton('管理')
  await cdp.waitFor("document.querySelector('.providers[open]')")
  await clickButton('添加兼容服务', '.gptimg .providers')
  await cdp.waitFor("document.querySelector('.providers input[name=secret]')")
  const editService = fields => cdp.eval(`(() => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set
    for (const [key, value] of Object.entries(${JSON.stringify(fields)})) {
      const input = document.querySelector('.providers input[name=' + key + ']')
      set.call(input, value)
      input.dispatchEvent(new Event('input', {bubbles:true}))
    }
  })()`)
  const saveProfile = async () => {
    await clickButton('保存并切换', '.gptimg .providers')
    await cdp.waitFor("document.querySelector('.providers .service-note')?.innerText.includes('已同步')")
  }
  const verifyRetry = async (errorText, correction) => {
    await clickButton('保存并切换', '.gptimg .providers')
    await cdp.waitFor(`document.querySelector('.providers .service-note')?.innerText.includes(${JSON.stringify(errorText)})`)
    assert.equal(await cdp.eval("document.querySelector('.providers input[name=secret]').value"), '')
    assert.ok(await cdp.eval("document.querySelector('.providers').innerText.includes('重新输入')"), 'failed key save must ask for re-entry')
    await editService(correction)
    // A correction alone must not silently save with a missing or previous key.
    await clickButton('保存并切换', '.gptimg .providers')
    await sleep(150)
    assert.ok(await cdp.eval("!!document.querySelector('.providers form input[name=secret]:invalid')"))
  }
  await editService({ name: '离线兼容服务', base: 'studio.test/v1', model: 'paint-v5', secret: 'mock-initial' })
  await verifyRetry('HTTPS', { base: 'https://studio.test/v1/' })
  await editService({ secret: 'mock-initial' })
  await saveProfile()
  assert.ok(await cdp.eval("document.querySelector('.providers [data-active=true]').innerText.includes('studio.test')"))
  const ref = () => cdp.eval("document.querySelector('.providers [data-active=true] code').innerText")
  const firstRef = await ref()
  await clickButton('编辑', '.gptimg .providers')
  await editService({ model: 'paint v5', secret: 'mock-provider-5' })
  await verifyRetry('模型 ID', { model: 'paint-v5' })
  await editService({ secret: 'mock-provider-5' })
  await saveProfile()
  const replacementRef = await ref()
  assert.notEqual(firstRef, replacementRef)
  await clickButton('编辑', '.gptimg .providers')
  await editService({ name: '兼容服务改名' })
  await saveProfile()
  assert.equal(await ref(), replacementRef, 'ordinary edits retain the saved key')
  console.log('browser: new and rotated keys require re-entry after failure; rename preserves key')
  await clickButton('测试连接', '.gptimg .providers')
  await cdp.waitFor("document.querySelector('.providers .service-note')?.innerText.includes('已读取模型列表')")
  await clickButton('关闭', '.gptimg .providers')
  await clickButton('刷新')
  await cdp.waitFor("document.querySelector('.gptimg .fixed-model')?.innerText==='paint-v5'")
  await setPrompt('mock only')
  await clickPrepare()
  await cdp.waitFor("document.querySelector('.gptimg dialog[open]')?.innerText.includes('https://studio.test/v1')")
  assert.ok(await cdp.eval("document.querySelector('.gptimg dialog[open]').innerText.includes('paint-v5')"))
  await clickButton('取消', '.gptimg dialog[open]')
  await cdp.eval(`(() => {
    const menu=document.querySelector('#gptimg-provider')
    menu.value='official'
    menu.dispatchEvent(new Event('change',{bubbles:true}))
  })()`)
  await cdp.waitFor("document.querySelector('.gptimg .endpoint')?.innerText.includes('api.openai.com') && !document.querySelector('#gptimg-provider').disabled")
  assert.equal((await requests()).length, 0)
  console.log('browser: custom credential, model probe, destination preview and switch back passed')
  await setPrompt('browser smoke: coral sunrise')
  // Open/cancel once to verify native dialog close restores focus to the trigger.
  await cdp.eval(`(()=>{const b=[...document.querySelectorAll('.gptimg button')].find(x=>x.innerText.trim()==='生成图片');b.focus();return true})()`)
  await clickPrepare()
  await cdp.waitFor(`(()=>{const d=document.querySelector('.gptimg dialog[aria-labelledby="gptimg-generate-title"]');return d&&d.open})()`, 10000)
  await sleep(100)
  assert.equal(await cdp.eval(`document.activeElement?.innerText?.trim()`), '取消')
  await clickButton('取消', '.gptimg dialog')
  await cdp.waitFor(`(()=>{const d=[...document.querySelectorAll('.gptimg dialog')].find(x=>x.getAttribute('aria-labelledby')==='gptimg-generate-title');return d&&!d.open})()`, 5000)
  assert.equal(await cdp.eval(`document.activeElement?.innerText?.trim()`), '生成图片')
  await cdp.eval(`(()=>{const b=[...document.querySelectorAll('.gptimg button')].find(x=>x.innerText.trim()==='生成图片');b.focus();return true})()`)
  await clickPrepare()
  await cdp.waitFor(`(()=>{const d=document.querySelector('.gptimg dialog[aria-labelledby="gptimg-generate-title"]');return d&&d.open&&d.innerText.includes('文生图')&&d.innerText.includes('browser smoke')})()`, 10000)
  assert.equal((await requests()).length, 0)
  // Two synchronous confirm clicks must still produce one send.
  await cdp.eval(`(()=>{const b=[...document.querySelectorAll('.gptimg dialog button')].find(x=>x.innerText.includes('确认生成'));b.dispatchEvent(new MouseEvent('click',{bubbles:true}));b.dispatchEvent(new MouseEvent('click',{bubbles:true}));return true})()`)
  await waitGallery(1)
  await waitRequests(1)
  assert.equal(await cdp.eval(`[...document.querySelectorAll('.gptimg button')].some(b=>b.innerText.trim()==='清理已结束日志'&&!b.disabled)`), true)
  console.log('browser: first generation with double-confirm passed')
  await sleep(300)
  assert.equal((await requests()).length, 1)
  const firstRecord = (await requests())[0]
  assert.equal(firstRecord.url.endsWith('/generations'), true)
  assert.equal(firstRecord.fields.prompt, 'browser smoke: coral sunrise')
  const firstId = firstRecord.fields ? (await cdp.eval(`new URL(document.querySelector('.gptimg .gallery img').getAttribute('src'), location.href).searchParams.get('id')`)) : null
  assert.ok(firstId)
  const galleryRoot = join(home, 'Pictures', 'GPT Image Studio', (await readdir(join(home, 'Pictures', 'GPT Image Studio')))[0])
  const firstSource = join(galleryRoot, firstId + '.png')
  assert.ok((await stat(firstSource)).isFile())

  // Failed replacement must not retain the old base or permit submission.
  await cdp.waitFor(`(()=>{const i=document.querySelector('.gptimg .stage img');return i&&i.naturalWidth===180})()`, 10000)
  await ensureEditing()
  await setPrompt('keep prompt after failed replacement')
  const huge = join(base, 'too-large.png')
  await writeFile(huge, Buffer.alloc(16 * 1024 * 1024 + 1))
  await setInputFile(huge)
  await cdp.waitFor(`!!document.querySelector('.gptimg [role=alert]') && !document.querySelector('.gptimg .stage img')`, 10000)
  assert.equal(await cdp.eval(`document.querySelector('.gptimg [role=alert]').innerText.includes('16 MB')`), true)
  assert.equal(await prepareDisabled(), true)
  assert.equal((await requests()).length, 1)
  // A gallery refresh must not clear an upload failure or turn the draft into text generation.
  await clickButton('刷新')
  await sleep(250)
  assert.equal(await cdp.eval(`!!document.querySelector('.gptimg [role=alert]')`), true)
  assert.equal(await cdp.eval(`document.querySelector('.gptimg [role=alert]').innerText.includes('16 MB')`), true)
  assert.equal(await cdp.eval(`!document.querySelector('.gptimg .stage img')`), true)
  assert.equal(await prepareDisabled(), true)
  assert.equal((await requests()).length, 1)
  const textPath = join(base, 'not-image.txt')
  await writeFile(textPath, 'not an image')
  await setInputFile(textPath)
  await cdp.waitFor(`document.querySelector('.gptimg [role=alert]')?.innerText.includes('只支持 PNG、JPEG、WebP')`, 10000)
  assert.equal((await requests()).length, 1)
  const jpegPath = join(base, 'valid.jpg')
  await writeFile(jpegPath, jpeg())
  await setInputFile(jpegPath)
  await cdp.waitFor(`(()=>{const i=document.querySelector('.gptimg .stage img');return i&&i.src.startsWith('data:image/png')&&i.naturalWidth===2&&i.naturalHeight===3})()`, 15000)
  const webpPath = join(base, 'valid.webp')
  await writeFile(webpPath, webp())
  await setInputFile(webpPath)
  await cdp.waitFor(`(()=>{const i=document.querySelector('.gptimg .stage img');return i&&i.src.startsWith('data:image/png')&&i.naturalWidth===2&&i.naturalHeight===3})()`, 15000)
  const rotatedPath = join(base, 'rotated-exif.jpg')
  await writeFile(rotatedPath, jpegRotated())
  await setInputFile(rotatedPath)
  await cdp.waitFor(`(()=>{const i=document.querySelector('.gptimg .stage img');return i&&i.src.startsWith('data:image/png')&&i.naturalWidth===2&&i.naturalHeight===4})()`, 15000)
  await clickButton('新画布')
  await sleep(200)
  await clickButton('刷新')
  await waitGallery(1)

  // A source removed after the confirmation dialog opened must make the old confirmation stale.
  await cdp.eval(`(()=>{const b=document.querySelectorAll('.gptimg .gallery button')[0];b.click();return true})()`)
  await cdp.waitFor(`(()=>{const i=document.querySelector('.gptimg .stage img');return i&&i.naturalWidth===180})()`, 10000)
  await ensureEditing()
  await setPrompt('stale source check')
  await clickPrepare()
  await cdp.waitFor(`(()=>{const d=document.querySelector('.gptimg dialog[aria-labelledby="gptimg-generate-title"]');return d&&d.open&&d.innerText.includes('整图编辑')})()`, 10000)
  await rename(firstSource, firstSource + '.hidden')
  await cdp.eval(`(()=>{const b=[...document.querySelectorAll('.gptimg dialog button')].find(x=>x.innerText.includes('确认生成'));b.click();return true})()`)
  await cdp.waitFor(`!!document.querySelector('.gptimg [role=alert]') && ![...document.querySelectorAll('.gptimg dialog')].some(d=>d.open)`, 10000)
  assert.equal((await requests()).length, 1)
  await rename(firstSource + '.hidden', firstSource)
  await clickButton('刷新')
  await waitGallery(1)
  console.log('browser: failed replacement and stale source protections passed')

  await waitGallery(1)
  // Reflow the plugin slot independently of the DSH window and sidebar.
  const panelLayout = width => cdp.eval(`(() => {
    const root = document.querySelector('.gptimg')
    root.style.width = ${JSON.stringify(width)}
    const box = selector => root.querySelector(selector).getBoundingClientRect()
    const form = box('.form'), viewer = box('.viewer'), gallery = box('.library')
    return {
      fits: root.scrollWidth <= root.clientWidth + 1,
      rail: gallery.left >= viewer.right && viewer.left >= form.right,
      below: gallery.top >= viewer.bottom,
      stacked: viewer.bottom <= form.top && form.bottom <= gallery.top
    }
  })()`)
  assert.ok((await panelLayout('')).rail)
  const tablet = await panelLayout('820px')
  assert.ok(tablet.fits && tablet.below && !tablet.stacked)
  const phone = await panelLayout('375px')
  assert.ok(phone.fits && phone.stacked)
  await panelLayout('')
  await clickButton('查看全部')
  await cdp.waitFor(`document.querySelector('.gptimg .library [aria-expanded="true"]')`)
  assert.ok((await panelLayout('')).below)
  await clickButton('多选')
  await cdp.eval(`document.querySelector('.gptimg .gallery button').click()`)
  await cdp.waitFor(`document.querySelector('.gptimg .gallery button[aria-pressed=true] .tick')`)
  await clickButton('退出多选')
  await clickButton('收起图库')
  await cdp.waitFor(`document.querySelector('.gptimg .library [aria-expanded="false"]')`)
  assert.ok((await panelLayout('')).rail)
  assert.equal((await requests()).length, 1)
  console.log('browser: responsive rail, expanded gallery and multi-selection passed')

  // Mask canvas: only the active pointer draws, cancellation rolls back, and same-item re-selection keeps dimensions.
  await cdp.eval(`(()=>{const b=document.querySelectorAll('.gptimg .gallery button')[0];b.click();return true})()`)
  await cdp.waitFor(`(()=>{const i=document.querySelector('.gptimg .stage img');return i&&i.naturalWidth===180})()`, 10000)
  // Re-clicking the same thumbnail must not disable editing.
  await cdp.eval(`(()=>{document.querySelectorAll('.gptimg .gallery button')[0].click();return true})()`)
  await ensureEditing()
  await clickButton('局部修改')
  await cdp.waitFor(`!!document.querySelector('.gptimg canvas')`, 5000)
  for (const width of ['375px', '820px', '']) {
    assert.ok((await panelLayout(width)).fits)
    assert.ok(await cdp.eval(`(() => {
      const rect = tag => document.querySelector('.gptimg .stage ' + tag).getBoundingClientRect()
      const image = rect('img'), mask = rect('canvas')
      return image.width > 0 && image.height > 0 &&
        ['x','y','width','height'].every(k => Math.abs(image[k] - mask[k]) < 1)
    })()`), 'mask must fit the visible image at ' + (width || 'desktop width'))
  }
  await setPrompt('make the masked area warmer')
  const twoFinger = await cdp.eval(`(()=>{
    const c=document.querySelector('.gptimg canvas'),r=c.getBoundingClientRect();
    const emit=(type,id,x,y)=>c.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:id,pointerType:'touch',isPrimary:id===1,clientX:x,clientY:y,button:0,buttons:type==='pointerup'?0:1}));
    const x=r.left+30,y=r.top+55;
    emit('pointerdown',1,x,y); emit('pointerdown',2,x+140,y);
    emit('pointermove',1,x+18,y+8); emit('pointermove',2,x+132,y+8);
    emit('pointerup',1,x+18,y+8); emit('pointerup',2,x+132,y+8);
    const at=(cx,cy)=>{const g=c.getContext('2d');return g.getImageData(Math.round((cx-r.left)*c.width/r.width),Math.round((cy-r.top)*c.height/r.height),1,1).data[3]};
    return JSON.stringify({drawn:at(x+5,y+3),midpoint:at(x+70,y+5),rect:{x:r.x,y:r.y,w:r.width,h:r.height}})
  })()`).then(JSON.parse)
  assert.ok(twoFinger.drawn > 0)
  assert.equal(twoFinger.midpoint, 0)
  await clickButton('取消选区')
  await clickButton('局部修改')
  await cdp.waitFor(`!!document.querySelector('.gptimg canvas')`, 5000)
  await cdp.eval(`(()=>{const c=document.querySelector('.gptimg canvas'),r=c.getBoundingClientRect();const e=(type,x,y)=>c.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:9,pointerType:'touch',isPrimary:true,clientX:x,clientY:y,button:0,buttons:type==='pointercancel'?0:1}));e('pointerdown',r.left+50,r.top+80);e('pointermove',r.left+85,r.top+110);e('pointercancel',r.left+85,r.top+110);return true})()`)
  await sleep(250)
  assert.equal(await prepareDisabled(), true)
  const rect = await canvasRect()
  assert.ok(rect)
  await dismissShellDialogs()
  // Deliberately omit the final mouseMoved: pointerup at a new point must draw
  // the last segment before committing the painted canvas.
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: rect.x + 35, y: rect.y + 40, button: 'left', buttons: 1, clickCount: 1 })
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: rect.x + 68, y: rect.y + 80, button: 'left', buttons: 1 })
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: rect.x + 100, y: rect.y + 120, button: 'left', buttons: 0, clickCount: 1 })
  await sleep(250)
  assert.ok(await cdp.eval(`(()=>{const c=document.querySelector('.gptimg canvas'),r=c.getBoundingClientRect();const x=Math.round(100*c.width/r.width),y=Math.round(120*c.height/r.height);return c.getContext('2d').getImageData(x,y,1,1).data[3]})()`) > 0)
  assert.equal(await prepareDisabled(), false)
  // Same-item re-selection keeps the mask and natural image dimensions.
  await cdp.eval(`(()=>{document.querySelectorAll('.gptimg .gallery button')[0].click();return true})()`)
  assert.equal(await cdp.eval(`!!document.querySelector('.gptimg canvas')`), true)
  await clickPrepare()
  await cdp.waitFor(`(()=>{const d=document.querySelector('.gptimg dialog[aria-labelledby="gptimg-generate-title"]');return d&&d.open&&d.innerText.includes('局部编辑（包含透明蒙版）')})()`, 10000)
  assert.equal(await cdp.eval(`(()=>{const p=document.querySelector('.gptimg dialog .mask-preview img'),box=document.querySelector('.gptimg dialog .mask-preview'),over=document.querySelector('.gptimg dialog .mask-overlay');if(!p||!box||!over)return false;const ps=getComputedStyle(p),bs=getComputedStyle(box),os=getComputedStyle(over);return ps.filter.includes('invert')&&bs.backgroundColor!=='rgba(0, 0, 0, 0)'&&os.mixBlendMode==='normal'})()`), true)
  await clickButton('确认生成（付费）', '.gptimg dialog')
  await waitGallery(2)
  await waitRequests(2)
  console.log('browser: touch rollback and real mask upload passed')
  const maskRecord = (await requests())[1]
  assert.equal(maskRecord.url.endsWith('/edits'), true)
  const maskFile = maskRecord.files.find(file => file.key === 'mask')
  const imageFile = maskRecord.files.find(file => file.key === 'image[]')
  assert.ok(maskFile && imageFile)
  const actualMask = inspectImage(await readFile(join(mockDir, 'last-request', maskFile.file)))
  assert.equal(actualMask.width, 180)
  assert.equal(actualMask.height, 180)
  assert.ok(actualMask.transparentPixels > 0 && actualMask.opaquePixels > 0)
  const sourceFile = inspectImage(await readFile(join(mockDir, 'last-request', imageFile.file)))
  assert.equal(sourceFile.width, 180)

  // Network failure becomes an unresolved request that survives refresh/re-entry; a lost mask never becomes a hidden edit.
  await setMock('network-error')
  await ensureEditing()
  await setPrompt('unknown request test')
  await clickButton('局部修改')
  const rect2 = await canvasRect()
  await dismissShellDialogs()
  await mouseDraw([rect2.x + 20, rect2.y + 25], [rect2.x + 60, rect2.y + 65])
  await clickPrepare()
  await cdp.waitFor(`(()=>{const d=document.querySelector('.gptimg dialog[aria-labelledby="gptimg-generate-title"]');return d&&d.open})()`, 10000)
  await clickButton('确认生成（付费）', '.gptimg dialog')
  await waitRequests(3)
  await cdp.waitFor(`document.querySelector('.gptimg').innerText.includes('未决请求')&&document.querySelector('.gptimg').innerText.includes('结果未知')`, 15000)
  const unresolvedBefore = await cdp.eval(`document.querySelector('.gptimg section[aria-label="未决请求"]')?.innerText||''`)
  const requestId = unresolvedBefore.match(/[0-9a-f]{8}-[0-9a-f-]{27,}/)?.[0]
  assert.ok(requestId)
  await clickButton('刷新')
  await cdp.waitFor(`document.querySelector('.gptimg').innerText.includes(${JSON.stringify(requestId)})`, 10000)
  assert.equal((await requests()).length, 3)
  await clickButton('返回会话')
  await sleep(300)
  await openStudio()
  await cdp.waitFor(`document.querySelector('.gptimg').innerText.includes(${JSON.stringify(requestId)})`, 10000)
  assert.equal(await cdp.eval(`!!document.querySelector('.gptimg canvas')`), false)
  await setMock('ok')
  await setPrompt('explicit whole-image after reentry')
  await clickPrepare()
  await cdp.waitFor(`(()=>{const d=document.querySelector('.gptimg dialog[aria-labelledby="gptimg-generate-title"]');return d&&d.open&&d.innerText.includes('整图编辑（不包含蒙版）')&&d.innerText.includes('底图：图库作品')})()`, 10000)
  assert.equal((await requests()).length, 3)
  await clickButton('取消', '.gptimg dialog')
  await clickButton('新画布')
  await setPrompt('explicit new text image')
  await clickPrepare()
  await cdp.waitFor(`(()=>{const d=document.querySelector('.gptimg dialog[aria-labelledby="gptimg-generate-title"]');return d&&d.open&&d.innerText.includes('文生图')&&d.innerText.includes('无底图')})()`, 10000)
  assert.equal((await requests()).length, 3)
  await clickButton('取消', '.gptimg dialog')
  console.log('browser: unresolved request persistence and mask reset passed')

  // Seed one durable recovery and one damaged record from offline data; refresh must keep the panel alive and let local recovery work without upstream calls.
  let failMetaPath = null
  const failing = {
    ...storage,
    async writeFile(path, data, options) {
      if (failMetaPath && path.startsWith(failMetaPath)) throw Object.assign(Error('disk full'), { code: 'ENOSPC' })
      return storage.writeFile(path, data, options)
    }
  }
  const seed = studio(validKey, galleryRoot, async () => okResponse(mockPng), undefined, failing)
  const seedGrant = await seed.prepare({ prompt: 'seeded recovery item' })
  failMetaPath = join(galleryRoot, seedGrant.authorizationId + '.json') + '.tmp-'
  const recoveryRow = await seed.runGrant(seedGrant.authorizationId)
  assert.equal(recoveryRow.saved, false)
  const damagedId = '77777777-7777-4777-8777-777777777777'
  await writeFile(join(galleryRoot, damagedId + '.json'), JSON.stringify({ id: damagedId, time: 1, path: '/private/example/secret.png' }))
  await clickButton('刷新')
  await cdp.waitFor(`document.querySelector('.gptimg').innerText.includes('待恢复的已生成图片')&&document.querySelector('.gptimg').innerText.includes('需要清理的图库条目')`, 15000)
  assert.equal(await cdp.eval(`!!document.querySelector('.gptimg textarea')`), true)
  const beforeRecovery = (await requests()).length
  await clickButton('重试本地保存')
  await waitGallery(3)
  await cdp.waitFor(`!document.querySelector('.gptimg').innerText.includes('待恢复的已生成图片')`, 10000)
  assert.equal((await requests()).length, beforeRecovery)
  assert.equal(await cdp.eval(`document.querySelectorAll('.gptimg .gallery button').length`), 3)
  console.log('browser: damaged record isolation and recovery UI passed')

  // Partial usage records report per-field sample counts; missing is not zero.
  for (const [id, usage] of [
    ['88888888-8888-4888-8888-888888888888', { input_tokens: 10 }],
    ['99999999-9999-4999-8999-999999999999', { output_tokens: 4 }]
  ]) {
    await writeFile(join(galleryRoot, id + '.png'), mockPng)
    await writeFile(join(galleryRoot, id + '.json'), JSON.stringify({
      id, time: Date.now(), prompt: 'partial usage fixture', model: 'gpt-image-2.6-sunburst',
      quality: 'low', complexity: 'low', size: 'auto', output_format: 'png', saved: true, source: null, usage
    }))
  }
  await clickButton('刷新')
  await waitGallery(5)
  await cdp.waitFor(`(()=>{const text=document.querySelector('.gptimg').innerText;return text.includes('输入 88（4 张）')&&text.includes('输出 1,672（4 张）')&&text.includes('总计 1,746（3 张）')})()`, 10000)
  console.log('browser: per-field token coverage passed')

  // A preview shown as A must never submit B. Replace the gallery source after
  // A loaded; the old confirmation is rejected with zero upstream calls and the
  // refreshed B preview is what a fresh confirmation actually sends.
  await cdp.eval(`(()=>{const b=[...document.querySelectorAll('.gptimg button')].find(x=>x.innerText.trim()==='新画布');if(b)b.click();return true})()`)
  const replacementB = makePng(180, 180, { colorType: 6, mode: 'opaque' })
  const replacementHash = createHash('sha256').update(replacementB).digest('hex')
  const originalFirstPng = await readFile(firstSource)
  // Replace the file while its preview request is still paused. The response
  // for the old hash must fail, the unloaded preview must not enable editing,
  // and no confirmation may reach upstream.
  let pausedPreview = null
  cdp.on('Fetch.requestPaused', async params => {
    if (params.request.url.includes(`id=${firstId}`) && params.request.url.includes('hash=')) {
      pausedPreview = params.requestId
    } else {
      await cdp.send('Fetch.continueRequest', { requestId: params.requestId }).catch(() => {})
    }
  })
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true })
  await cdp.send('Fetch.enable', { patterns: [{ urlPattern: '*dsh-gpt-image-studio?id=*', requestStage: 'Request' }] })
  assert.equal(await cdp.eval(`(()=>{const b=[...document.querySelectorAll('.gptimg .gallery button')].find(x=>{const img=x.querySelector('img');return img&&new URL(img.getAttribute('src'),location.href).searchParams.get('id')===${JSON.stringify(firstId)}});if(!b)return false;b.click();return true})()`), true)
  for (let i = 0; i < 100 && !pausedPreview; i++) await sleep(50)
  assert.ok(pausedPreview, 'preview image request was not paused for the loading race')
  assert.equal(await cdp.eval(`(()=>{const i=document.querySelector('.gptimg .stage img');const b=[...document.querySelectorAll('.gptimg button')].find(x=>x.innerText.trim()==='继续编辑');return !i||i.naturalWidth===0||!b||b.disabled})()`), true)
  const beforeLoadingRace = (await requests()).length
  await writeFile(firstSource, replacementB)
  await cdp.send('Fetch.continueRequest', { requestId: pausedPreview })
  await cdp.send('Fetch.disable')
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: false })
  await cdp.waitFor(`!!document.querySelector('.gptimg [role=alert]') && ![...document.querySelectorAll('.gptimg dialog')].some(d=>d.open)`, 10000)
  assert.equal((await requests()).length, beforeLoadingRace)
  await writeFile(firstSource, originalFirstPng)
  await clickButton('刷新')
  await cdp.eval(`(()=>{const b=[...document.querySelectorAll('.gptimg button')].find(x=>x.innerText.trim()==='清空草稿');if(b)b.click();return true})()`)
  assert.equal(await cdp.eval(`(()=>{const b=[...document.querySelectorAll('.gptimg .gallery button')].find(x=>{const img=x.querySelector('img');return img&&new URL(img.getAttribute('src'),location.href).searchParams.get('id')===${JSON.stringify(firstId)}});if(!b)return false;b.click();return true})()`), true)
  await cdp.waitFor(`(()=>{const i=document.querySelector('.gptimg .stage img');return i&&i.naturalWidth===180})()`, 10000)
  await ensureEditing()
  await setPrompt('replace after preview is loaded')
  const beforePreviewReplace = (await requests()).length
  await writeFile(firstSource, replacementB)
  await clickPrepare()
  await cdp.waitFor(`(()=>{const i=document.querySelector('.gptimg .stage img');if(!i)return false;const u=new URL(i.src,location.href);return u.searchParams.get('hash')===${JSON.stringify(replacementHash)}&&i.naturalWidth===180})()`, 15000)
  assert.equal(await cdp.eval(`[...document.querySelectorAll('.gptimg dialog')].some(d=>d.open)`), false)
  assert.equal((await requests()).length, beforePreviewReplace)
  await cdp.waitFor(`(()=>{const b=[...document.querySelectorAll('.gptimg button')].find(x=>x.innerText.trim()==='应用修改');return b&&!b.disabled})()`, 10000)
  await clickPrepare()
  await cdp.waitFor(`(()=>{const d=document.querySelector('.gptimg dialog[aria-labelledby="gptimg-generate-title"]');return d&&d.open})()`, 10000)
  assert.equal(await cdp.eval(`(()=>{const i=document.querySelector('.gptimg dialog .confirm-image img');const u=new URL(i.src,location.href);return u.searchParams.get('hash')})()`), replacementHash)
  await clickConfirm()
  await waitGallery(6)
  await waitRequests(beforePreviewReplace + 1)
  const replacementRequest = (await requests()).at(-1)
  const replacementFile = replacementRequest.files.find(file => file.key === 'image[]')
  assert.ok(replacementFile)
  assert.deepEqual(await readFile(join(mockDir, 'last-request', replacementFile.file)), replacementB)
  console.log('browser: preview-content binding rejected stale A and submitted only refreshed B')

  // Lose the client-side receipt after the server saved the result: reconcile
  // by authorization id, show the saved work, and never send the request twice.
  await installReceiptFaultWrapper()
  await cdp.eval(`(()=>{const b=[...document.querySelectorAll('.gptimg button')].find(x=>x.innerText.trim()==='新画布');if(b)b.click();return true})()`)
  await setPrompt('receipt body lost after save')
  await cdp.eval(`(()=>{window.__gpiReceiptFault=true;return true})()`)
  const beforeReceiptFault = (await requests()).length
  await clickPrepare()
  await cdp.waitFor(`(()=>{const d=document.querySelector('.gptimg dialog[aria-labelledby="gptimg-generate-title"]');return d&&d.open})()`, 10000)
  await clickConfirm()
  await waitGallery(7)
  await waitRequests(beforeReceiptFault + 1)
  await cdp.waitFor(`document.querySelector('.gptimg [role=status]').innerText.includes('没有重复发送')`, 15000)
  assert.equal((await requests()).length, beforeReceiptFault + 1)
  assert.equal(await cdp.eval(`[...document.querySelectorAll('.gptimg dialog')].some(d=>d.open)`), false)
  await cdp.waitFor(`document.activeElement?.tagName==='H2'`, 5000)
  console.log('browser: lost client receipt reconciled to already-saved work with zero duplicate send')

  // A definite HTTP rejection stays visible and keeps its request id across refresh.
  await setMock('http-400')
  const beforeHttpFailure = (await requests()).length
  await setPrompt('http 400 persistence check')
  await clickPrepare()
  await cdp.waitFor(`(()=>{const d=document.querySelector('.gptimg dialog[aria-labelledby="gptimg-generate-title"]');return d&&d.open})()`, 10000)
  await clickConfirm()
  await waitRequests(beforeHttpFailure + 1)
  await cdp.waitFor(`(()=>{const s=document.querySelector('.gptimg section[aria-label="请求记录"]');return s&&s.innerText.includes('HTTP 400')})()`, 15000)
  const rejectedText = await cdp.eval(`document.querySelector('.gptimg section[aria-label="请求记录"]').innerText`)
  const rejectedId = rejectedText.match(/[0-9a-f]{8}-[0-9a-f-]{27,}/)?.[0]
  assert.ok(rejectedId)
  await clickButton('刷新')
  await cdp.waitFor(`document.querySelector('.gptimg').innerText.includes(${JSON.stringify(rejectedId)})&&document.querySelector('.gptimg').innerText.includes('HTTP 400')`, 10000)
  assert.equal((await requests()).length, beforeHttpFailure + 1)
  await setMock('ok')
  console.log('browser: HTTP 400 reason and request id persist after refresh')

  // While a confirmation is open, another entry writes a new unresolved
  // request. The server must reject the old risk signature and require a new confirmation.
  const beforeRiskRace = (await requests()).length
  await setPrompt('risk race confirmation')
  await clickPrepare()
  await cdp.waitFor(`(()=>{const d=document.querySelector('.gptimg dialog[aria-labelledby="gptimg-generate-title"]');return d&&d.open})()`, 10000)
  const racing = studio(validKey, galleryRoot, async () => { throw Error('simulated other-entry network failure') }, fakeFiles())
  const racingGrant = await racing.prepare({ prompt: 'racing pending request from another entry' })
  await assert.rejects(racing.runGrant(racingGrant.authorizationId), /unknown/)
  await clickConfirm()
  await cdp.waitFor(`document.querySelector('.gptimg [role=status]').innerText.includes('新的未决请求风险')`, 15000)
  await cdp.waitFor(`document.querySelector('.gptimg').innerText.includes(${JSON.stringify(racingGrant.authorizationId)})`, 10000)
  assert.equal((await requests()).length, beforeRiskRace)
  assert.equal(await cdp.eval(`[...document.querySelectorAll('.gptimg dialog')].some(d=>d.open)`), false)
  console.log('browser: a new unresolved request during confirmation invalidated the old risk acknowledgement')

  // An invalid local mask is rejected, then corrected in-place without a refresh:
  // cancel the selection for a whole-image edit and repaint a valid selection.
  assert.equal(await cdp.eval(`(()=>{const b=[...document.querySelectorAll('.gptimg .gallery button')].find(x=>{const img=x.querySelector('img');return img&&new URL(img.getAttribute('src'),location.href).searchParams.get('id')===${JSON.stringify(firstId)}});if(!b)return false;b.click();return true})()`), true)
  await cdp.waitFor(`(()=>{const i=document.querySelector('.gptimg .stage img');return i&&i.naturalWidth===180})()`, 10000)
  await ensureEditing()
  await clickButton('局部修改')
  await cdp.waitFor(`!!document.querySelector('.gptimg canvas')`, 5000)
  await cdp.eval(`(()=>{const c=document.querySelector('.gptimg canvas'),r=c.getBoundingClientRect();const x=r.left+r.width/2,y=r.top+r.height/2;const e=(type)=>c.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:88,pointerType:'mouse',isPrimary:true,clientX:x,clientY:y,button:0,buttons:type==='pointerup'?0:1}));e('pointerdown');const ctx=c.getContext('2d');ctx.fillStyle='rgba(0,0,0,1)';ctx.fillRect(0,0,c.width,c.height);e('pointerup');return true})()`)
  await setPrompt('invalid mask then correct without refresh')
  const beforeMaskCorrection = (await requests()).length
  await clickPrepare()
  await cdp.waitFor(`document.querySelector('.gptimg [role=alert]')?.innerText.includes('蒙版必须')`, 10000)
  assert.equal(await cdp.eval(`[...document.querySelectorAll('.gptimg dialog')].some(d=>d.open)`), false)
  assert.equal((await requests()).length, beforeMaskCorrection)
  await clickButton('取消选区')
  await cdp.waitFor(`!document.querySelector('.gptimg canvas')`, 5000)
  await cdp.waitFor(`(()=>{const b=[...document.querySelectorAll('.gptimg button')].find(x=>x.innerText.trim()==='应用修改');return b&&!b.disabled})()`, 10000)
  await clickButton('局部修改')
  await cdp.waitFor(`!!document.querySelector('.gptimg canvas')`, 5000)
  const correctionRect = await canvasRect()
  await dismissShellDialogs()
  await mouseDraw([correctionRect.x + 28, correctionRect.y + 30], [correctionRect.x + 62, correctionRect.y + 68])
  assert.equal(await prepareDisabled(), false)
  await clickPrepare()
  await cdp.waitFor(`(()=>{const d=document.querySelector('.gptimg dialog[aria-labelledby="gptimg-generate-title"]');return d&&d.open&&d.innerText.includes('局部编辑')})()`, 10000)
  await clickConfirm()
  await waitRequests(beforeMaskCorrection + 1)
  await waitGallery(8)
  console.log('browser: invalid mask corrected in-place without refresh and resubmitted once')

  // A canvas removed by leaving the panel while a pointer is held must roll back and release the draw lock.
  await cdp.eval(`(()=>{document.querySelectorAll('.gptimg .gallery button')[0].click();return true})()`)
  await cdp.waitFor(`(()=>{const i=document.querySelector('.gptimg .stage img');return i&&i.naturalWidth===180})()`, 10000)
  await ensureEditing()
  await clickButton('局部修改')
  await cdp.waitFor(`!!document.querySelector('.gptimg canvas')`, 5000)
  await setPrompt('held stroke unmount')
  await cdp.eval(`(()=>{const c=document.querySelector('.gptimg canvas'),r=c.getBoundingClientRect();const e=(type,x,y)=>c.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:71,pointerType:'touch',isPrimary:true,clientX:x,clientY:y,button:0,buttons:type==='pointerup'?0:1}));e('pointerdown',r.left+25,r.top+35);e('pointermove',r.left+60,r.top+70);return true})()`)
  await sleep(100)
  await cdp.eval(`(()=>{[...document.querySelectorAll('.gptimg button')].find(b=>b.innerText.trim()==='返回会话').click();return true})()`)
  await cdp.waitFor(`!document.querySelector('.gptimg')`, 5000)
  await sleep(250)
  await openStudio()
  await cdp.waitFor(`(()=>{const i=document.querySelector('.gptimg .stage img');return i&&i.naturalWidth===180})()`, 10000)
  await ensureEditing()
  await clickButton('局部修改')
  await cdp.waitFor(`!!document.querySelector('.gptimg canvas')`, 5000)
  await setPrompt('stroke works after remount')
  const remountRect = await canvasRect()
  await dismissShellDialogs()
  await mouseDraw([remountRect.x + 30, remountRect.y + 30], [remountRect.x + 90, remountRect.y + 90])
  assert.equal(await prepareDisabled(), false)
  await clickButton('取消选区')
  console.log('browser: canvas unmount during active pointer rolled back and released lock')

  // Prepare an edit then leave the panel before the local prepare response arrives; the stale grant must be cancelled without errors on re-entry.
  await clickButton('新画布')
  await cdp.eval(`(()=>{document.querySelectorAll('.gptimg .gallery button')[0].click();return true})()`)
  await cdp.waitFor(`(()=>{const i=document.querySelector('.gptimg .stage img');return i&&i.naturalWidth===180})()`, 10000)
  await ensureEditing()
  await setPrompt('prepare then leave immediately')
  const beforeInflightLeave = (await requests()).length
  await cdp.eval(`(()=>{const bs=[...document.querySelectorAll('.gptimg button')];const p=bs.find(b=>b.innerText.trim()==='应用修改');const back=bs.find(b=>b.innerText.trim()==='返回会话');p.focus();p.click();back.click();return true})()`)
  await cdp.waitFor(`!document.querySelector('.gptimg')`, 5000)
  await sleep(500)
  await openStudio()
  await sleep(300)
  assert.equal(await cdp.eval(`document.querySelector('.gptimg textarea').value`), 'prepare then leave immediately')
  assert.equal(await cdp.eval(`[...document.querySelectorAll('.gptimg button')].some(b=>b.innerText.trim()==='应用修改')`), true)
  await clickPrepare()
  await cdp.waitFor(`(()=>{const d=document.querySelector('.gptimg dialog[aria-labelledby="gptimg-generate-title"]');return d&&d.open&&d.innerText.includes('整图编辑')&&d.innerText.includes('底图：图库作品')})()`, 10000)
  await clickButton('取消', '.gptimg dialog')
  await cdp.waitFor(`![...document.querySelectorAll('.gptimg dialog')].some(d=>d.open)`, 5000)
  assert.equal(await cdp.eval(`!!document.querySelector('.gptimg [role=alert]')`), false)
  assert.equal(await cdp.eval(`[...document.querySelectorAll('.gptimg dialog')].some(d=>d.open)`), false)
  assert.equal((await requests()).length, beforeInflightLeave)
  console.log('browser: in-flight prepare unmount did not leak stale error or modal')

  // Finished request logs can be cleared separately; gallery works and unresolved evidence remain.
  const galleryBeforePurge = await cdp.eval(`document.querySelectorAll('.gptimg .gallery button').length`)
  const beforePurgeRequests = (await requests()).length
  await writeFile(join(galleryRoot, '.recovery', firstId + '.png'), mockPng)
  await writeFile(join(galleryRoot, '.recovery', firstId + '.json'), JSON.stringify({ id: firstId, time: 1, prompt: 'leftover recovery must stay' }))
  await clickButton('清理已结束日志')
  await cdp.waitFor(`(()=>{const d=document.querySelector('.gptimg dialog[aria-labelledby="gptimg-purge-title"]');return d&&d.open})()`, 5000)
  await cdp.waitFor(`(()=>{const d=document.querySelector('.gptimg dialog[aria-labelledby="gptimg-purge-title"]');return d&&d.innerText.includes('已移入废纸篓')&&d.innerText.includes('恢复副本')})()`, 5000)
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 })
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 })
  await cdp.waitFor(`![...document.querySelectorAll('.gptimg dialog')].some(d=>d.open)`, 5000)
  assert.equal((await requests()).length, beforePurgeRequests)
  assert.equal(await cdp.eval(`document.querySelectorAll('.gptimg .gallery button').length`), galleryBeforePurge)
  assert.ok((await stat(join(galleryRoot, '.recovery', firstId + '.png'))).isFile())
  await clickButton('清理已结束日志')
  await cdp.waitFor(`(()=>{const d=document.querySelector('.gptimg dialog[aria-labelledby="gptimg-purge-title"]');return d&&d.open})()`, 5000)
  await clickButton('取消', '.gptimg dialog[aria-labelledby="gptimg-purge-title"]')
  await cdp.waitFor(`![...document.querySelectorAll('.gptimg dialog')].some(d=>d.open)`, 5000)
  assert.equal((await requests()).length, beforePurgeRequests)
  assert.equal(await cdp.eval(`document.querySelectorAll('.gptimg .gallery button').length`), galleryBeforePurge)
  assert.ok((await stat(join(galleryRoot, '.recovery', firstId + '.png'))).isFile())
  await clickButton('清理已结束日志')
  await cdp.waitFor(`(()=>{const d=document.querySelector('.gptimg dialog[aria-labelledby="gptimg-purge-title"]');return d&&d.open})()`, 5000)
  await clickButton('确认清理已结束日志', '.gptimg dialog')
  await cdp.waitFor(`document.querySelector('.gptimg [role=status]').innerText.includes('已清理')`, 15000)
  assert.equal(await cdp.eval(`document.querySelectorAll('.gptimg .gallery button').length`), galleryBeforePurge)
  assert.ok((await stat(join(galleryRoot, '.recovery', firstId + '.png'))).isFile())
  assert.ok((await stat(join(galleryRoot, '.recovery', firstId + '.json'))).isFile())
  await cdp.waitFor(`document.querySelector('.gptimg').innerText.includes(${JSON.stringify(racingGrant.authorizationId)})`, 10000)
  console.log('browser: finished local logs cleared separately while gallery and unresolved evidence stayed')

  // Leave while a lost-receipt reconciliation query is still pending; its late
  // answer must not clear a new draft after re-entry.
  const beforeReconcileLeave = (await requests()).length
  await cdp.eval(`(()=>{const b=[...document.querySelectorAll('.gptimg button')].find(x=>x.innerText.trim()==='新画布');if(b)b.click();return true})()`)
  await setPrompt('reconcile then leave')
  await cdp.eval(`(()=>{window.__gpiReceiptFault=true;window.__gpiReconcileDelay=500;return true})()`)
  await clickPrepare()
  await cdp.waitFor(`(()=>{const d=document.querySelector('.gptimg dialog[aria-labelledby="gptimg-generate-title"]');return d&&d.open})()`, 10000)
  await clickConfirm()
  await sleep(100)
  await cdp.eval(`(()=>{[...document.querySelectorAll('.gptimg button')].find(b=>b.innerText.trim()==='返回会话').click();return true})()`)
  await cdp.waitFor(`!document.querySelector('.gptimg')`, 5000)
  await sleep(100)
  await openStudio()
  await setPrompt('new draft survives old reconciliation')
  await sleep(800)
  assert.equal(await cdp.eval(`document.querySelector('.gptimg textarea').value`), 'new draft survives old reconciliation')
  assert.equal(await cdp.eval(`!!document.querySelector('.gptimg [role=alert]')`), false)
  assert.equal((await requests()).length, beforeReconcileLeave + 1)
  console.log('browser: late receipt reconciliation after unmount did not overwrite a new draft')

  // The browser loses the create response while the server request is still
  // running; reconcile reports in-flight, then polling must show the saved work
  // and clear the unchanged draft without a second paid request.
  await installReceiptFaultWrapper()
  await cdp.eval(`(()=>{const b=[...document.querySelectorAll('.gptimg button')].find(x=>x.innerText.trim()==='新画布');if(b)b.click();return true})()`)
  const galleryBeforeDroppedResponse = await cdp.eval(`document.querySelectorAll('.gptimg .gallery button').length`)
  const beforeDroppedResponse = (await requests()).length
  await setMock('defer')
  await setPrompt('dropped response while server still working')
  await cdp.eval(`(()=>{window.__gpiDropCreateResponse=true;return true})()`)
  await clickPrepare()
  await cdp.waitFor(`(()=>{const d=document.querySelector('.gptimg dialog[aria-labelledby="gptimg-generate-title"]');return d&&d.open})()`, 10000)
  await clickConfirm()
  await waitRequests(beforeDroppedResponse + 1)
  await cdp.waitFor(`document.querySelector('.gptimg').innerText.includes('仍在执行')`, 15000)
  assert.equal(await prepareDisabled(), true)
  assert.equal((await requests()).length, beforeDroppedResponse + 1)
  await writeFile(join(mockDir, 'release'), '1')
  await waitGallery(galleryBeforeDroppedResponse + 1)
  await cdp.waitFor(`document.querySelector('.gptimg textarea').value==='' && document.querySelector('.gptimg [role=status]').innerText.includes('此前的请求已完成')`, 20000)
  assert.equal(await cdp.eval(`[...document.querySelectorAll('.gptimg [role=alert]')].some(el=>el.innerText.includes('仍在执行'))`), false)
  assert.equal((await requests()).length, beforeDroppedResponse + 1)
  await setMock('ok')
  console.log('browser: dropped response during in-flight request was reconciled to saved work by polling without duplicate send')

  // If the user has already typed a new draft while the lost-receipt request finishes, the new draft must be kept.
  await installReceiptFaultWrapper()
  await cdp.eval(`(()=>{const b=[...document.querySelectorAll('.gptimg button')].find(x=>x.innerText.trim()==='新画布');if(b)b.click();return true})()`)
  const galleryBeforeChangedDraft = await cdp.eval(`document.querySelectorAll('.gptimg .gallery button').length`)
  const beforeChangedDraft = (await requests()).length
  await setMock('defer')
  await setPrompt('request pending with an older draft')
  await cdp.eval(`(()=>{window.__gpiDropCreateResponse=true;return true})()`)
  await clickPrepare()
  await cdp.waitFor(`(()=>{const d=document.querySelector('.gptimg dialog[aria-labelledby="gptimg-generate-title"]');return d&&d.open})()`, 10000)
  await clickConfirm()
  await waitRequests(beforeChangedDraft + 1)
  await cdp.waitFor(`document.querySelector('.gptimg').innerText.includes('仍在执行')`, 15000)
  await setPrompt('new draft changed while request pending')
  await writeFile(join(mockDir, 'release'), '1')
  await waitGallery(galleryBeforeChangedDraft + 1)
  await cdp.waitFor(`document.querySelector('.gptimg textarea').value==='new draft changed while request pending' && document.querySelector('.gptimg [role=status]').innerText.includes('新草稿已保留')`, 20000)
  assert.equal((await requests()).length, beforeChangedDraft + 1)
  await setMock('ok')
  console.log('browser: completed lost-receipt request preserved a changed draft and reported the saved work')

  // Leave the workbench while a request is genuinely in flight; re-entering
  // must reconcile the saved request id, wait/poll, clear the unchanged draft
  // and never submit automatically.
  await installReceiptFaultWrapper()
  await cdp.eval(`(()=>{const b=[...document.querySelectorAll('.gptimg button')].find(x=>x.innerText.trim()==='新画布');if(b)b.click();return true})()`)
  const galleryBeforeLeaveGeneration = await cdp.eval(`document.querySelectorAll('.gptimg .gallery button').length`)
  const beforeLeaveGeneration = (await requests()).length
  await setMock('defer')
  await setPrompt('leave generation and return')
  await clickPrepare()
  await cdp.waitFor(`(()=>{const d=document.querySelector('.gptimg dialog[aria-labelledby="gptimg-generate-title"]');return d&&d.open})()`, 10000)
  await clickConfirm()
  await waitRequests(beforeLeaveGeneration + 1)
  await cdp.eval(`(()=>{[...document.querySelectorAll('.gptimg button')].find(b=>b.innerText.trim()==='返回会话').click();return true})()`)
  await cdp.waitFor(`!document.querySelector('.gptimg')`, 5000)
  await sleep(200)
  await openStudio()
  await cdp.waitFor(`document.querySelector('.gptimg').innerText.includes('仍在执行')`, 15000)
  assert.equal(await prepareDisabled(), true)
  assert.equal((await requests()).length, beforeLeaveGeneration + 1)
  await clickButton('刷新')
  await sleep(250)
  assert.equal((await requests()).length, beforeLeaveGeneration + 1)
  await writeFile(join(mockDir, 'release'), '1')
  await waitGallery(galleryBeforeLeaveGeneration + 1)
  await cdp.waitFor(`document.querySelector('.gptimg textarea').value==='' && document.querySelector('.gptimg [role=status]').innerText.includes('此前的请求已完成')`, 20000)
  assert.equal((await requests()).length, beforeLeaveGeneration + 1)
  await setMock('ok')
  console.log('browser: leaving during generation then returning reconciled the in-flight request to saved work without auto-resubmit')

  // The same leave/re-enter flow with a newly written draft must preserve it.
  const galleryBeforeLeaveChangedDraft = await cdp.eval(`document.querySelectorAll('.gptimg .gallery button').length`)
  const beforeLeaveChangedDraft = (await requests()).length
  await setMock('defer')
  await cdp.eval(`(()=>{const b=[...document.querySelectorAll('.gptimg button')].find(x=>x.innerText.trim()==='新画布');if(b)b.click();return true})()`)
  await setPrompt('old draft before leaving while pending')
  await clickPrepare()
  await cdp.waitFor(`(()=>{const d=document.querySelector('.gptimg dialog[aria-labelledby="gptimg-generate-title"]');return d&&d.open})()`, 10000)
  await clickConfirm()
  await waitRequests(beforeLeaveChangedDraft + 1)
  await cdp.eval(`(()=>{[...document.querySelectorAll('.gptimg button')].find(b=>b.innerText.trim()==='返回会话').click();return true})()`)
  await cdp.waitFor(`!document.querySelector('.gptimg')`, 5000)
  await sleep(200)
  await openStudio()
  await cdp.waitFor(`document.querySelector('.gptimg').innerText.includes('仍在执行')`, 15000)
  await setPrompt('new draft after returning while old request pending')
  await writeFile(join(mockDir, 'release'), '1')
  await waitGallery(galleryBeforeLeaveChangedDraft + 1)
  await cdp.waitFor(`document.querySelector('.gptimg textarea').value==='new draft after returning while old request pending' && document.querySelector('.gptimg [role=status]').innerText.includes('新草稿已保留')`, 20000)
  assert.equal((await requests()).length, beforeLeaveChangedDraft + 1)
  await setMock('ok')
  console.log('browser: returning from generation preserved a new draft after the earlier request completed')

  // Receipt is lost and the first query/refresh attempts fail; after connection
  // recovers, bounded polling reconciles the earlier saved request by id.
  const galleryBeforeFailedQueries = await cdp.eval(`document.querySelectorAll('.gptimg .gallery button').length`)
  const beforeFailedQueries = (await requests()).length
  await setPrompt('receipt and first status queries fail')
  await cdp.eval(`(()=>{window.__gpiDropCreateResponse=true;window.__gpiFailStatusQueries=2;return true})()`)
  await clickPrepare()
  await cdp.waitFor(`(()=>{const d=document.querySelector('.gptimg dialog[aria-labelledby="gptimg-generate-title"]');return d&&d.open})()`, 10000)
  await clickConfirm()
  await waitRequests(beforeFailedQueries + 1)
  await cdp.waitFor(`document.querySelector('.gptimg [role=alert]')?.innerText.includes('未能读取完整回执')`, 15000)
  assert.equal(await cdp.eval(`document.querySelector('.gptimg textarea').value`), 'receipt and first status queries fail')
  await waitGallery(galleryBeforeFailedQueries + 1)
  await cdp.waitFor(`document.querySelector('.gptimg textarea').value==='' && document.querySelector('.gptimg [role=status]').innerText.includes('此前的请求已完成')`, 20000)
  assert.equal((await requests()).length, beforeFailedQueries + 1)
  console.log('browser: lost receipt with failed first status checks reconciled after connection recovery')

  // A user who explicitly confirms the same prompt again may generate another image.
  const galleryBeforeExplicitAgain = await cdp.eval(`document.querySelectorAll('.gptimg .gallery button').length`)
  const beforeExplicitAgain = (await requests()).length
  await cdp.eval(`(()=>{const b=[...document.querySelectorAll('.gptimg button')].find(x=>x.innerText.trim()==='新画布');if(b)b.click();return true})()`)
  await setPrompt('leave generation and return')
  await clickPrepare()
  await cdp.waitFor(`(()=>{const d=document.querySelector('.gptimg dialog[aria-labelledby="gptimg-generate-title"]');return d&&d.open})()`, 10000)
  await clickConfirm()
  await waitRequests(beforeExplicitAgain + 1)
  await waitGallery(galleryBeforeExplicitAgain + 1)
  await cdp.waitFor(`document.querySelector('.gptimg [role=status]').innerText.includes('生成完成')`, 15000)
  assert.equal((await requests()).length, beforeExplicitAgain + 1)
  console.log('browser: explicit confirmation of the same prompt again generated one new request as expected')

  // Conflicting valid final/recovery images are preserved, surfaced, and not auto-overwritten by retry.
  const conflictId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
  await writeFile(join(galleryRoot, conflictId + '.png'), mockPng)
  await writeFile(join(galleryRoot, '.recovery', conflictId + '.png'), replacementB)
  await writeFile(join(galleryRoot, '.recovery', conflictId + '.json'), JSON.stringify({ id: conflictId, time: 1, prompt: 'conflict fixture', model: 'gpt-image-2.6-sunburst', usage: { total_tokens: 9 } }))
  await clickButton('刷新')
  await cdp.waitFor(`(()=>{const r=[...document.querySelectorAll('.gptimg .recovery')].find(x=>x.innerText.includes('conflict fixture'));if(!r)return false;const b=[...r.querySelectorAll('button')].find(x=>x.innerText.trim()==='重试本地保存');return r.innerText.includes('多份内容不同')&&b&&b.disabled&&r.querySelectorAll('a').length>=2})()`, 15000)
  await assert.rejects(readFile(join(galleryRoot, conflictId + '.json')), /ENOENT/)
  console.log('browser: conflicting recovery versions preserved, listed with variant downloads and retry disabled')

  // An unreadable existing journal is shown as risk and included in a new confirmation warning.
  const unreadableJournalId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
  await writeFile(join(galleryRoot, '.requests', unreadableJournalId + '.json'), '{broken-journal')
  await clickButton('刷新')
  await cdp.waitFor(`(()=>{const root=document.querySelector('.gptimg');return root.innerText.includes('部分请求日志暂时无法读取')&&root.innerText.includes(${JSON.stringify(unreadableJournalId)})})()`, 15000)
  await setPrompt('journal risk warning')
  await clickPrepare()
  await cdp.waitFor(`(()=>{const d=document.querySelector('.gptimg dialog[aria-labelledby="gptimg-generate-title"]');return d&&d.open&&d.innerText.includes(${JSON.stringify(unreadableJournalId)})&&d.innerText.includes('未决请求')})()`, 10000)
  await clickButton('取消', '.gptimg dialog')
  await rm(join(galleryRoot, '.requests', unreadableJournalId + '.json'))
  await clickButton('刷新')
  await cdp.waitFor(`!document.querySelector('.gptimg').innerText.includes('部分请求日志暂时无法读取')`, 10000)
  console.log('browser: unreadable request journal risk surfaced and invalidated old confirmation')

  // Real English UI in a second fresh browser profile (fixed locale, same server/package).
  cdp.close()
  cdp = null
  chrome.kill('SIGTERM')
  chrome = null
  await sleep(300)
  const enPort = await new Promise((resolve, reject) => {
    import('node:net').then(({ createServer }) => {
      const probe = createServer()
      probe.on('error', reject)
      probe.listen(0, '127.0.0.1', () => {
        const { port } = probe.address()
        probe.close(() => resolve(port))
      })
    })
  })
  chrome = spawn(chromeExecutable, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
    '--lang=en-US', '--accept-lang=en-US',
    `--user-data-dir=${join(base, 'chrome-en')}`, '--remote-debugging-address=127.0.0.1', `--remote-debugging-port=${enPort}`,
    '--window-size=1440,1100', webUrl
  ], { stdio: 'ignore' })
  let enTargets
  for (let i = 0; i < 100; i++) {
    try { enTargets = await (await fetch(`http://127.0.0.1:${enPort}/json/list`)).json() } catch {}
    if (enTargets?.some(item => item.type === 'page' && item.url.includes(`${parsedUrl.host}`))) break
    await sleep(100)
  }
  const enTarget = enTargets?.find(item => item.type === 'page' && item.url.includes(`${parsedUrl.host}`))
  assert.ok(enTarget, 'English Chrome page target not found')
  cdp = await new Cdp(enTarget.webSocketDebuggerUrl).open()
  for (let i = 0; i < 80; i++) {
    if (await cdp.eval(`[...document.querySelectorAll('button')].some(b=>b.getAttribute('aria-label')==='GPT Image Studio')`)) break
    const changed = await cdp.eval(`(()=>{let b=[...document.querySelectorAll('button')].find(x=>x.innerText.trim()==='Continue');if(b){b.click();return true}b=[...document.querySelectorAll('button')].find(x=>x.getAttribute('aria-label')==='Close'&&x.closest('[role=dialog]'));if(b){b.click();return true}return false})()`)
    if (changed) await sleep(250)
    else await sleep(100)
  }
  await cdp.waitFor(`[...document.querySelectorAll('button')].some(b=>b.getAttribute('aria-label')==='GPT Image Studio')`, 20000)
  await cdp.eval(`(()=>{[...document.querySelectorAll('button')].find(b=>b.getAttribute('aria-label')==='GPT Image Studio').click();return true})()`)
  await cdp.waitFor(`!!document.querySelector('.gptimg')`, 10000)
  await sleep(1400)
  await cdp.eval(`(()=>{let b=[...document.querySelectorAll('button')].find(x=>x.innerText.trim()==='Continue');if(b)b.click();b=[...document.querySelectorAll('button')].find(x=>x.getAttribute('aria-label')==='Close'&&x.closest('[role=dialog]'));if(b)b.click();return true})()`)
  await cdp.waitFor(`(()=>{const root=document.querySelector('.gptimg');return root&&root.innerText.includes('GPT Image Studio')&&root.querySelector('textarea')?.placeholder.includes('Describe the subject')&&[...root.querySelectorAll('button')].some(b=>b.innerText.trim()==='Generate image')})()`, 15000)
  assert.equal(await cdp.eval(`document.querySelector('.gptimg').innerText.includes('历史图库')`), false)
  assert.equal(await cdp.eval(`(()=>{const line=[...document.querySelectorAll('.gptimg small')].find(x=>x.innerText.includes('Token coverage'));return !!line&&!line.innerText.includes('（')&&line.innerText.includes('images)')})()`), true)
  await cdp.eval(`(()=>{[...document.querySelectorAll('.gptimg button')].find(b=>b.innerText.trim()==='Clear finished logs').click();return true})()`)
  await cdp.waitFor(`(()=>{const d=document.querySelector('.gptimg dialog[aria-labelledby="gptimg-purge-title"]');return d&&d.open&&d.innerText.includes('confirmed move to Trash succeeded')&&d.innerText.includes('recovery copies')})()`, 10000)
  await cdp.eval(`(()=>{[...document.querySelectorAll('.gptimg dialog[aria-labelledby="gptimg-purge-title"] button')].find(b=>b.innerText.trim()==='Cancel').click();return true})()`)
  await cdp.waitFor(`![...document.querySelectorAll('.gptimg dialog')].some(d=>d.open)`, 5000)
  await cdp.eval(`(()=>{const t=document.querySelector('.gptimg textarea');const s=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set;s.call(t,'English confirmation smoke');t.dispatchEvent(new Event('input',{bubbles:true}));return true})()`)
  await sleep(150)
  await cdp.eval(`(()=>{[...document.querySelectorAll('.gptimg button')].find(b=>b.innerText.trim()==='Generate image').click();return true})()`)
  await cdp.waitFor(`(()=>{const d=document.querySelector('.gptimg dialog[aria-labelledby="gptimg-generate-title"]');return d&&d.open&&d.innerText.includes('Operation: Generate')})()`, 10000)
  assert.equal(await cdp.eval(`document.querySelector('.gptimg dialog[aria-labelledby="gptimg-generate-title"]').innerText.includes('：')`), false)
  await cdp.eval(`(()=>{[...document.querySelectorAll('.gptimg dialog[aria-labelledby="gptimg-generate-title"] button')].find(b=>b.innerText.trim()==='Cancel').click();return true})()`)
  await cdp.waitFor(`![...document.querySelectorAll('.gptimg dialog')].some(d=>d.open)`, 5000)
  await cdp.eval(`(()=>{document.querySelector('.gptimg .gallery button').click();return true})()`)
  await cdp.waitFor(`(()=>{const i=document.querySelector('.gptimg .stage img');return i&&i.naturalWidth>0})()`, 10000)
  await cdp.eval(`document.querySelector('.gptimg .meta summary').click()`)
  await cdp.waitFor(`document.querySelector('.gptimg details[open]')?.innerText.includes('Delete current image')`)
  await cdp.eval(`(()=>{[...document.querySelectorAll('.gptimg button')].find(b=>b.innerText.trim()==='Delete current image').click();return true})()`)
  await cdp.waitFor(`(()=>{const d=document.querySelector('.gptimg dialog[aria-labelledby="gptimg-delete-title"]');return d&&d.open&&d.innerText.includes('Move 1 entry to Trash?')})()`, 5000)
  assert.equal(await cdp.eval(`(()=>{const t=document.querySelector('.gptimg dialog[aria-labelledby="gptimg-delete-title"]').innerText;return t.includes('selected for this confirmation')&&!t.includes('IDs confirmed')})()`), true)
  await cdp.eval(`(()=>{[...document.querySelectorAll('.gptimg dialog[aria-labelledby="gptimg-delete-title"] button')].find(b=>b.innerText.trim()==='Cancel').click();return true})()`)
  console.log('browser: fixed zh-CN full regression and independent en-US UI smoke passed')

  // Uninstall the packaged plugin from the isolated profile.
  cdp.close()
  cdp = null
  chrome.kill('SIGTERM')
  chrome = null
  server.kill('SIGTERM')
  server = null
  await sleep(400)
  await dsh(['plugin', '--profile', 'web', 'remove', 'dsh-gpt-image-studio'])
  const afterManifest = JSON.parse(await readFile(join(home, '.dsh/profiles/web/package.json'), 'utf8'))
  assert.equal(afterManifest.dependencies?.['dsh-gpt-image-studio'], undefined)
  const afterDump = await dsh(['--profile', 'web', '--dump-config'])
  assert.equal(afterDump.stdout.includes('# == dsh-gpt-image-studio'), false)
  console.log('browser regression passed: installed tarball, double-confirm, failed replacement, stale source, multi-touch/cancel/mask upload, unknown persistence, recovery UI and uninstall')
} catch (error) {
  if (cdp) {
    try {
      const shot = await cdp.send('Page.captureScreenshot', { format: 'png' })
      await writeFile(join(base || tmpdir(), 'browser-failure.png'), Buffer.from(shot.data, 'base64'))
    } catch {}
  }
  console.error('browser regression failed; temp=', base)
  console.error(error)
  process.exitCode = 1
} finally {
  try { cdp?.close() } catch {}
  try { chrome?.kill('SIGTERM') } catch {}
  try { server?.kill('SIGTERM') } catch {}
  await sleep(300)
  if (base && !keep) await rm(base, { recursive: true, force: true })
}
