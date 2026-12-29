import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { apply, inject } from '../index.js'
import { TOOL_NAME, toolResult } from '../src/studio.js'
import { makePng, dataUrl, okResponse, validKey, tokenUsage, tempDir, storage, fakeFiles, deferred } from './helpers.mjs'

const png = makePng(4, 4, { mode: 'mixed' })
const headers = action => ({ 'content-type': 'application/json', 'x-dsh-image': action })
function response() {
  return {
    headers: {}, statusCode: 200, body: undefined,
    setHeader(key, value) { this.headers[key] = value },
    end(value) { this.body = value }
  }
}
async function callRoute(route, method, action, body, principal = { kind: 'owner' }, extra = {}) {
  const res = response()
  const req = {
    method,
    headers: { ...(action ? headers(action) : {}), ...extra.headers },
    url: extra.url || '/dsh-gpt-image-studio',
    async *[Symbol.asyncIterator]() {
      if (body !== undefined) yield Buffer.from(JSON.stringify(body))
    }
  }
  await route.handler(req, res, { principal })
  let json
  if (res.headers['Content-Type'] === 'application/json') json = JSON.parse(res.body)
  return { res, json }
}

async function harness(t, options = {}) {
  const dir = options.dir ?? await tempDir(t)
  let tool
  let route
  let pre
  const effects = []
  const calls = []
  const send = options.send ?? (async (url, init) => {
    calls.push({ url, init })
    return okResponse(options.png ?? png, options.usage ?? tokenUsage)
  })
  const describe = options.describe ?? (async () => ({ configured: true }))
  const ctx = {
    credentials: { resolve: options.resolve ?? validKey.resolve, describe, set: options.set },
    effect(fn) {
      const dispose = fn()
      if (typeof dispose === 'function') effects.push(dispose)
    },
    on(event, handler) {
      assert.equal(event, 'tools/pre-execute')
      pre = handler
      return () => { pre = null }
    },
    tools: { register(definition) { tool = definition } },
    webServer: { register(definition) { route = definition; return () => { route = null } } }
  }
  apply(ctx, { directory: dir, send, files: options.files ?? fakeFiles(), ops: options.ops ?? storage })
  return {
    dir, effects, calls,
    get tool() { return tool },
    get route() { return route },
    get pre() { return pre }
  }
}

test('chat tools require the native pre-execute approval gate; approval is marked on one exec and a stale exec cannot execute', async t => {
  const h = await harness(t)
  assert.deepEqual(inject, ['tools', 'credentials', 'webServer'])
  assert.equal(h.tool.name, 'gpt_image_studio_26')
  assert.deepEqual(h.tool.parameters.required, ['prompt'])
  assert.equal(h.tool.parameters.properties.confirm, undefined)
  const ac = new AbortController()
  const args = { prompt: 'draw a cat', model: 'gpt-image-2.6-flare', quality: 'low', complexity: 'low' }
  const exec = { name: TOOL_NAME, arguments: args, callId: 'call-1', signal: ac.signal, agent: { id: 'a' } }
  const ungated = await h.tool.execute(args, exec)
    .then(() => null, error => error)
  assert.match(ungated.message, /authorization-required/)
  assert.equal(h.calls.length, 0)

  const decision = await h.pre(exec, async () => ({ kind: 'allow' }))
  assert.equal(decision.kind, 'ask')
  assert.match(decision.reason, /Paid OpenAI Images request/)
  assert.match(decision.reason, /draw a cat/)
  assert.match(decision.displayReason.zh, /是否允许这一次付费生图请求/)
  assert.match(decision.displayReason.en, /Approve one paid GPT Image request/)
  const raw = await h.tool.execute(args, exec)
  const result = JSON.parse(raw)
  assert.equal(result.saved, true)
  assert.equal(result.prompt, undefined)
  assert.equal(result.source, undefined)
  assert.equal(h.calls.length, 1)
  await assert.rejects(h.tool.execute(args, exec), /authorization-required/)
  assert.equal(h.calls.length, 1)
  // A fresh model call needs a fresh approval decision.
  const secondExec = { ...exec, callId: 'call-2' }
  const secondDecision = await h.pre(secondExec, async () => ({ kind: 'allow' }))
  assert.equal(secondDecision.kind, 'ask')
  const second = JSON.parse(await h.tool.execute(args, secondExec))
  assert.notEqual(second.id, result.id)
  assert.equal(h.calls.length, 2)
})

test('pre-execute respects prior denials, denies invalid requests without asking, and refuses while another paid request is in flight', async t => {
  const gate = deferred()
  const ac = new AbortController()
  let firstSent
  const started = new Promise(resolve => { firstSent = resolve })
  let n = 0
  const h = await harness(t, {
    send: async () => {
      n++
      if (n === 1) { firstSent(); return gate.promise }
      return okResponse(png)
    }
  })
  const exec = { name: TOOL_NAME, arguments: { prompt: 'ok' }, callId: 'c1', signal: ac.signal }
  const priorDeny = { kind: 'deny', reason: 'policy denied' }
  const denied = await h.pre(exec, async () => priorDeny)
  assert.equal(denied.kind, 'deny')
  await assert.rejects(h.tool.execute(exec.arguments, exec), /authorization-required/)
  assert.equal(n, 0)
  const invalid = { name: TOOL_NAME, arguments: { prompt: '' }, callId: 'c2', signal: ac.signal }
  const invalidDecision = await h.pre(invalid, async () => ({ kind: 'allow' }))
  assert.equal(invalidDecision.kind, 'deny')
  assert.match(invalidDecision.reason, /did not pass local validation/)
  assert.equal(n, 0)

  const first = { name: TOOL_NAME, arguments: { prompt: 'first' }, callId: 'c3', signal: ac.signal }
  const d1 = await h.pre(first, async () => ({ kind: 'allow' }))
  assert.equal(d1.kind, 'ask')
  const pending = h.tool.execute(first.arguments, first)
  await started
  const second = { name: TOOL_NAME, arguments: { prompt: 'second' }, callId: 'c4', signal: ac.signal }
  const busy = await h.pre(second, async () => ({ kind: 'allow' }))
  assert.equal(busy.kind, 'deny')
  assert.match(busy.reason, /still in progress/)
  assert.equal(n, 1)
  gate.resolve(okResponse(png))
  const result = JSON.parse(await pending)
  assert.equal(result.saved, true)
  const after = await h.pre(second, async () => ({ kind: 'allow' }))
  assert.equal(after.kind, 'ask')
  const secondResult = JSON.parse(await h.tool.execute(second.arguments, second))
  assert.equal(secondResult.saved, true)
  assert.equal(n, 2)

  const other = await h.pre({ name: 'not_ours', arguments: {}, callId: 'c5', signal: ac.signal }, async () => ({ kind: 'allow' }))
  assert.equal(other.kind, 'allow')
})

test('approval binds the captured source bytes and displays source/mask/size plus the complete long prompt', async t => {
  const h = await harness(t)
  const generated = await callRoute(h.route, 'POST', 'prepare', { prompt: 'seed for edit' })
  const created = await callRoute(h.route, 'POST', 'create', { authorizationId: generated.json.authorizationId })
  assert.equal(created.res.statusCode, 200)
  const sourceId = created.json.id
  assert.equal(h.calls.length, 1)
  const longPrompt = 'approval-prefix ' + 'x'.repeat(260) + ' visible-tail-' + 'y'.repeat(40)
  const exec = {
    name: TOOL_NAME,
    arguments: { prompt: longPrompt, source: sourceId, mask: dataUrl(png), quality: 'low' },
    callId: 'approval-binding', signal: new AbortController().signal
  }
  const decision = await h.pre(exec, async () => ({ kind: 'allow' }))
  assert.equal(decision.kind, 'ask')
  assert.match(decision.reason, new RegExp(sourceId))
  assert.match(decision.reason, /reference: no/)
  assert.match(decision.reason, /mask: yes/)
  assert.match(decision.reason, /input size: 4x4/)
  const expectedHash = createHash('sha256').update(png).digest('hex')
  assert.ok(decision.reason.includes('source sha256 ' + expectedHash))
  assert.ok(decision.reason.includes('mask sha256 ' + expectedHash))
  assert.ok(decision.displayReason.zh.includes('蒙版 SHA-256 ' + expectedHash))
  assert.ok(decision.reason.includes('visible-tail-'))
  assert.ok(decision.reason.includes('y'.repeat(40)))
  assert.ok(decision.displayReason.zh.includes('visible-tail-'))
  assert.match(decision.displayReason.zh, /蒙版：有/)
  assert.match(decision.displayReason.zh, /4×4/)

  // The approval prompt is now open. Replace the source with different valid bytes.
  await writeFile(join(h.dir, sourceId + '.png'), makePng(4, 4, { colorType: 2 }))
  await assert.rejects(h.tool.execute(exec.arguments, exec), /stale/)
  assert.equal(h.calls.length, 1)
})

test('web route is owner-only/CSRF guarded, returns gallery state without credential failures blocking browsing, and exposes no local paths', async t => {
  let configuredError = false
  const h = await harness(t, {
    describe: async () => {
      if (configuredError) throw Error('vault unavailable')
      return { configured: true }
    }
  })
  assert.equal(h.route.kind, 'exact')
  assert.equal(h.route.path, '/dsh-gpt-image-studio')
  assert.equal(h.route.auth, 'required')

  const guest = await callRoute(h.route, 'GET', null, undefined, { kind: 'guest' })
  assert.equal(guest.res.statusCode, 403)
  const cross = await callRoute(h.route, 'GET', null, undefined, { kind: 'owner' }, { headers: { 'sec-fetch-site': 'cross-site' } })
  assert.equal(cross.res.statusCode, 403)

  const prepared = await callRoute(h.route, 'POST', 'prepare', { prompt: 'route test', model: 'gpt-image-2.6-flare', quality: 'low', complexity: 'low' })
  assert.equal(prepared.res.statusCode, 200, prepared.res.body)
  assert.equal(prepared.json.preview.mode, 'generate')
  assert.equal(h.calls.length, 0)
  // Client-supplied confirm/authorization cannot bypass prepare/create.
  const forged = await callRoute(h.route, 'POST', 'create', { prompt: 'route test', confirm: true })
  assert.equal(forged.res.statusCode, 400)
  assert.equal(h.calls.length, 0)

  const created = await callRoute(h.route, 'POST', 'create', { authorizationId: prepared.json.authorizationId })
  assert.equal(created.res.statusCode, 200, created.res.body)
  assert.equal(created.json.saved, true)
  assert.equal(h.calls.length, 1)
  const replay = await callRoute(h.route, 'POST', 'create', { authorizationId: prepared.json.authorizationId })
  assert.equal(replay.res.statusCode, 400)
  assert.equal(replay.json.error, 'expired')
  assert.equal(h.calls.length, 1)

  const state = await callRoute(h.route, 'GET', null, undefined)
  assert.equal(state.res.statusCode, 200)
  assert.equal(state.json.configured, true)
  assert.equal(state.json.items.length, 1)
  assert.equal(state.json.items[0].path, undefined)
  assert.equal(JSON.stringify(state.json).includes('/private/'), false)
  assert.equal(state.json.requests[0].status, 'saved')
  const id = state.json.items[0].id
  const pngRes = response()
  await h.route.handler({ method: 'GET', headers: {}, url: '/dsh-gpt-image-studio?id=' + id }, pngRes, { principal: { kind: 'owner' } })
  assert.equal(pngRes.headers['Content-Type'], 'image/png')
  assert.equal(pngRes.body.equals(png), true)

  configuredError = true
  const stillWorks = await callRoute(h.route, 'GET', null, undefined)
  assert.equal(stillWorks.res.statusCode, 200)
  assert.equal(stillWorks.json.configured, null)
  assert.equal(stillWorks.json.credentialError, 'credential-status')
  assert.equal(stillWorks.json.items.length, 1)

  for (const [method, action, body, headersValue] of [
    ['POST', 'create', {}, { 'content-type': 'text/plain', 'x-dsh-image': 'create' }],
    ['POST', 'create', {}, { 'content-type': 'application/json', 'x-dsh-image': 'delete-everything' }]
  ]) {
    const res = response()
    await h.route.handler({ method, headers: headersValue, url: '/dsh-gpt-image-studio' }, res, { principal: { kind: 'owner' } })
    assert.equal(res.statusCode, 400)
  }
  h.effects.forEach(dispose => { try { dispose() } catch {} })
  assert.equal(h.route, null)
})

test('route unknown response includes requestId and leaves a persistent unresolved request visible after refresh', async t => {
  let n = 0
  const h = await harness(t, {
    send: async () => { n++; throw Error('socket closed') }
  })
  const prepared = await callRoute(h.route, 'POST', 'prepare', { prompt: 'uncertain' })
  const created = await callRoute(h.route, 'POST', 'create', { authorizationId: prepared.json.authorizationId })
  assert.equal(created.res.statusCode, 400)
  assert.equal(created.json.error, 'unknown')
  assert.equal(created.json.requestId, prepared.json.authorizationId)
  assert.equal(n, 1)
  const state = await callRoute(h.route, 'GET', null, undefined)
  assert.equal(state.json.items.length, 0)
  assert.equal(state.json.requests[0].id, prepared.json.authorizationId)
  assert.equal(state.json.requests[0].status, 'unknown')
  assert.equal(state.json.requests[0].prompt, undefined)
})

test('route prepare/cancel rejects stale and busy grants; retry-save never calls upstream and recovery bytes are downloadable', async t => {
  const dir = await tempDir(t)
  let failMetaPath = null
  const ops = {
    ...storage,
    async writeFile(path, data, options) {
      if (failMetaPath && path.startsWith(failMetaPath)) throw Object.assign(Error('disk full'), { code: 'ENOSPC' })
      return storage.writeFile(path, data, options)
    }
  }
  let calls = 0
  const h = await harness(t, { dir, ops, send: async () => { calls++; return okResponse(png) } })
  const first = await callRoute(h.route, 'POST', 'prepare', { prompt: 'recover' })
  const canceled = await callRoute(h.route, 'POST', 'cancel', { authorizationId: first.json.authorizationId })
  assert.equal(canceled.json.cancelled, true)
  const expired = await callRoute(h.route, 'POST', 'create', { authorizationId: first.json.authorizationId })
  assert.equal(expired.json.error, 'expired')
  assert.equal(calls, 0)

  const second = await callRoute(h.route, 'POST', 'prepare', { prompt: 'recover' })
  failMetaPath = join(dir, second.json.authorizationId + '.json') + '.tmp-'
  const created = await callRoute(h.route, 'POST', 'create', { authorizationId: second.json.authorizationId })
  assert.equal(created.res.statusCode, 200, created.res.body)
  assert.equal(created.json.saved, false)
  assert.equal(created.json.recoveryId, second.json.authorizationId)
  assert.equal(calls, 1)
  const state = await callRoute(h.route, 'GET', null, undefined)
  assert.equal(state.json.items.length, 0)
  assert.equal(state.json.recoveries.length, 1)
  const recoveryPng = response()
  await h.route.handler({ method: 'GET', headers: {}, url: '/dsh-gpt-image-studio?recovery=' + created.json.recoveryId }, recoveryPng, { principal: { kind: 'owner' } })
  assert.equal(recoveryPng.body.equals(png), true)
  failMetaPath = null
  const retried = await callRoute(h.route, 'POST', 'retry-save', { id: created.json.recoveryId })
  assert.equal(retried.res.statusCode, 200, retried.res.body)
  assert.equal(retried.json.saved, true)
  assert.equal(calls, 1)
})

test('route serves previews only for the requested content hash and exposes request reconciliation by authorization id', async t => {
  const h = await harness(t)
  const prepared = await callRoute(h.route, 'POST', 'prepare', { prompt: 'hash-bound' })
  const authorizationId = prepared.json.authorizationId
  const created = await callRoute(h.route, 'POST', 'create', { authorizationId })
  assert.equal(created.res.statusCode, 200)
  const id = created.json.id
  const state = await callRoute(h.route, 'GET', null, undefined)
  const item = state.json.items.find(entry => entry.id === id)
  assert.match(item.imageHash, /^[0-9a-f]{64}$/)
  const wrong = await callRoute(h.route, 'GET', null, undefined, { kind: 'owner' }, { url: `/dsh-gpt-image-studio?id=${id}&hash=${'0'.repeat(64)}` })
  assert.equal(wrong.res.statusCode, 400)
  assert.equal(wrong.json.error, 'stale-source')
  const right = await callRoute(h.route, 'GET', null, undefined, { kind: 'owner' }, { url: `/dsh-gpt-image-studio?id=${id}&hash=${item.imageHash}` })
  assert.equal(right.res.statusCode, 200)
  assert.equal(right.res.headers['Content-Type'], 'image/png')
  assert.deepEqual(right.res.body, png)
  const reconciled = await callRoute(h.route, 'GET', null, undefined, { kind: 'owner' }, { url: `/dsh-gpt-image-studio?request=${id}` })
  assert.equal(reconciled.res.statusCode, 200)
  assert.equal(reconciled.json.request.status, 'saved')
  assert.equal(reconciled.json.item.prompt, 'hash-bound')
})

async function profileHarness(t, options = {}) {
  const keys = new Map([['OPENAI_API_KEY', 'mock-official']])
  const h = await harness(t, {
    resolve: async name => ({ value: keys.get(name) }),
    describe: async name => ({ configured: keys.has(name) }),
    set: async (name, secret) => keys.set(name, secret),
    ...options
  })
  const status = async () => (await callRoute(h.route, 'GET')).json
  const post = async (op, args) => (await callRoute(h.route, 'POST', op, args)).json
  const change = async args => post('provider', { revision: (await status()).providers.revision, ...args })
  const add = (name, secret) => change({ op: 'save', name, base: 'https://' + name + '.test/v1/', model: 'custom-1', secret })
  const exec = (args = {}) => ({ name: TOOL_NAME, arguments: { prompt: 'test image', ...args }, signal: new AbortController().signal })
  const approve = e => h.pre(e, async () => ({ kind: 'allow' }))
  return { ...h, keys, status, post, change, add, exec, approve }
}

test('Beta 5: shared provider in chat and sidebar, dedicated key and custom generation/edit model, no secret in responses', async t => {
  const h = await profileHarness(t)
  const result = await h.add('first', 'mock-first')
  assert.equal(result.configured, true)
  const { providers } = await h.status()
  assert.equal(providers.active, result.providers.active)
  assert.equal(providers.items[1].base, 'https://first.test/v1')
  assert.ok(providers.items[1].ref.startsWith('GH_IMG_'))
  assert.equal(h.keys.get('OPENAI_API_KEY'), 'mock-official')
  const e = h.exec()
  const decision = await h.approve(e)
  for (const message of [decision.reason, decision.displayReason.zh, decision.displayReason.en]) {
    assert.match(message, /https:\/\/first\.test\/v1/)
    assert.match(message, /custom-1/)
    assert.doesNotMatch(message, /undefined|mock-first/)
  }
  const row = JSON.parse(await h.tool.execute(e.arguments, e))
  assert.equal(row.model, 'custom-1')
  assert.equal(h.calls[0].url, 'https://first.test/v1/images/generations')
  assert.equal(h.calls[0].init.headers.Authorization, 'Bearer mock-first')
  const body = JSON.parse(h.calls[0].init.body)
  assert.equal(body.model, 'custom-1')
  assert.equal(body.complexity, undefined)
  const edit = await h.post('prepare', { prompt: 'change', source: row.id, mask: dataUrl(png), providerRevision: providers.revision })
  assert.equal(edit.preview.provider.base, 'https://first.test/v1')
  assert.equal(edit.preview.mode, 'mask-edit')
  const saved = await h.post('create', { authorizationId: edit.authorizationId })
  assert.equal(saved.saved, true)
  assert.equal(h.calls[1].url, 'https://first.test/v1/images/edits')
  assert.ok(h.calls[1].init.body.has('mask') && h.calls[1].init.body.has('image'))
  assert.equal(h.calls[1].init.redirect, 'error')
  const state = await h.status()
  assert.equal(state.issues.length, 0)
  assert.equal(state.items.length, 2)
  const persisted = await Promise.all(['.providers.json', row.id+'.json', '.requests/'+row.id+'.json'].map(f=>readFile(join(h.dir,f),'utf8')))
  assert.doesNotMatch(JSON.stringify([persisted, result, state, edit, saved, body, row]), /mock-first|mock-official/)
  const reopened = await profileHarness(t, {dir:h.dir})
  assert.deepEqual((await reopened.status()).providers, providers)
})

test('Beta 5: switching away and back invalidates both approvals, stale forms cannot change config', async t => {
  const h = await profileHarness(t)
  const first = (await h.add('one', 'mock-1')).providers
  const a = await h.post('prepare', { prompt: 'test' })
  const e = h.exec()
  assert.equal((await h.approve(e)).kind, 'ask')
  const second = (await h.add('two', 'mock-2')).providers
  await h.change({ op: 'select', id: first.active })
  assert.equal((await h.post('create', {authorizationId:a.authorizationId})).error, 'provider-changed')
  await assert.rejects(h.tool.execute(e.arguments, e), /provider-changed/)
  assert.equal((await h.post('prepare', {prompt:'a',providerRevision:first.revision})).error, 'provider-changed')
  assert.equal((await h.post('provider', {revision:first.revision,op:'select',id:'official'})).error, 'provider-changed')
  assert.equal(h.calls.length, 0)
  await h.change({op:'remove',id:second.active})
  assert.equal((await h.status()).providers.items.length,2)
  const other = await h.post('prepare',{prompt:'allowed'})
  await h.post('create', {authorizationId: other.authorizationId})
  assert.equal(h.calls[0].init.headers.Authorization,'Bearer mock-1')
  await h.change({op:'select', id:'official'})
  const original = await h.post('prepare',{prompt:'back'})
  await h.post('create',{authorizationId: original.authorizationId})
  assert.equal(h.calls[1].init.headers.Authorization,'Bearer mock-official')
  assert.equal(h.calls[1].url,'https://api.openai.com/v1/images/generations')
})

test('Beta 5: changed addresses cannot use previous or official keys, chat arguments cannot redirect',async t=>{
  const h=await profileHarness(t)
  const first=(await h.add('a','mock-1')).providers
  const changed=await h.change({op:'save',id:first.active,name:'changed',model:'test',base:'https://b.test',ref:'OPENAI_API_KEY'})
  assert.equal(changed.configured,false)
  assert.notEqual(first.items[1].ref,changed.providers.items[1].ref)
  assert.equal((await h.post('probe',{revision:changed.providers.revision})).error,'credential')
  const a=await h.post('prepare',{prompt:'test'})
  assert.equal((await h.post('create',{authorizationId:a.authorizationId})).error,'credential')
  for (const field of ['base','provider','ref','secret','providerRevision']) {
    assert.equal((await h.approve(h.exec({[field]:'other'}))).kind,'deny')
  }
  assert.equal(h.calls.length,0)
})

test('Beta 5: connection probe is manual GET only, never forwards text, keys or redirects to another endpoint', async t=>{
  const calls=[]
  const h=await profileHarness(t,{send:async(url,init)=>{
    calls.push({url,init})
    return Response.json({data:[{id:'custom-1'}]})
  }})
  const {providers}=await h.add('a','mock-1')
  assert.equal(calls.length,0)
  const result=await h.post('probe',{revision:providers.revision,prompt:'ignored'})
  assert.deepEqual(result,{revision:providers.revision,listed:true})
  assert.equal(calls.length,1)
  assert.equal(calls[0].url,'https://a.test/v1/models')
  assert.equal(calls[0].init.headers.Authorization,'Bearer mock-1')
  assert.equal(calls[0].init.method,'GET')
  assert.equal(calls[0].init.body,undefined)
  assert.equal(calls[0].init.redirect,'error')
})

test('Beta 5: invalid addresses, guest changes, unreadable preferences and unauthenticated model probes fail closed', async t=>{
  const h=await profileHarness(t)
  for (const base of ['http://bad.test','https://name@bad.test','https://127.0.0.1','https://a.test?key=foo','https://a.test/v1/images/edits','https://a.test/../v1']) {
    assert.equal((await h.change({op:'save',name:'bad',model:'test',base,secret:'fake'})).error,'provider-url')
  }
  for (const op of ['provider','probe']) {
    assert.equal((await callRoute(h.route,'POST',op,{}, {kind:'guest'})).res.statusCode,403)
    assert.equal((await callRoute(h.route,'POST',op,{}, {kind:'owner'}, {headers:{'sec-fetch-site':'cross-site'}})).res.statusCode,403)
  }
  assert.equal(h.keys.size,1)
  await writeFile(join(h.dir,'.providers.json'),'{')
  assert.equal((await h.status()).credentialError,'provider-file')
  assert.equal((await h.approve(h.exec())).kind,'deny')
  assert.equal(h.calls.length,0)
})

test('Beta 5: replacing a key invalidates approvals and never writes over the official slot', async t => {
  const h = await profileHarness(t)
  const first = (await h.add('studio', 'mock-one')).providers
  const before = await h.post('prepare', { prompt: 'test' })
  const edit = { op: 'save', id: first.active, name: 'studio', base: 'https://studio.test/v1', model: 'next-model' }
  const updated = await h.change({ ...edit, secret: 'mock-two' })
  assert.notEqual(updated.providers.active, first.active)
  assert.equal((await h.post('create', { authorizationId: before.authorizationId })).error, 'provider-changed')
  assert.equal(h.calls.length, 0)
  const now = await h.post('prepare', { prompt: 'new' })
  await h.post('create', { authorizationId: now.authorizationId })
  assert.equal(h.calls[0].init.headers.Authorization, 'Bearer mock-two')
  const chat = h.exec()
  assert.equal((await h.approve(chat)).kind, 'ask')
  await h.tool.execute(chat.arguments, chat)
  assert.equal(h.calls[1].init.headers.Authorization, 'Bearer mock-two')
  assert.equal((await h.change({ ...edit, id: 'official', secret: 'overwrite' })).error, 'provider-invalid')
  assert.equal(h.keys.get('OPENAI_API_KEY'), 'mock-official')
})

test('chat blocks missing or unreadable credentials before approval and never reads the secret early', async t => {
  let reads = 0
  for (const describe of [async () => ({ configured: false }), async () => { throw Error('vault offline') }]) {
    const h = await profileHarness(t, { describe, resolve: async () => { reads++; return { value: 'mock' } } })
    const e = h.exec()
    const result = await h.approve(e)
    assert.equal(result.kind, 'deny')
    assert.match(result.reason, /API 服务商/)
    await assert.rejects(h.tool.execute(e.arguments, e), /authorization-required/)
    assert.equal(h.calls.length, 0)
  }
  assert.equal(reads, 0)
})

test('chat checks the active custom credential before asking, and resolves it again only at dispatch', async t => {
  const h = await profileHarness(t)
  const empty = await h.add('blank', '')
  assert.equal(empty.configured, false)
  const denied = await h.approve(h.exec())
  assert.equal(denied.kind, 'deny')
  assert.match(denied.reason, /API 服务商/)
  const { providers } = await h.add('ready', 'dedicated-key')
  const e = h.exec()
  assert.equal((await h.approve(e)).kind, 'ask')
  h.keys.delete(providers.items.find(item => item.id === providers.active).ref)
  await assert.rejects(h.tool.execute(e.arguments, e), /credential/)
  assert.equal(h.calls.length, 0)
  assert.equal((await h.approve(h.exec())).kind, 'deny')
  await h.change({ op: 'select', id: 'official' })
  assert.equal((await h.approve(h.exec())).kind, 'ask')
})
