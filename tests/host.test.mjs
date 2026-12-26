import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, writeFile, readFile, rename, stat, symlink, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { existsSync } from 'node:fs'
import { studio, platformFiles } from '../src/studio.js'
import { apply, inject } from '../index.js'

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
const creds = { resolve: async ref => ref === 'OPENAI_API_KEY' ? { value: 'test-key' } : undefined }

async function tempDir(t) {
  const base = await realpath(tmpdir())
  const dir = await mkdtemp(join(base, 'gpt-image-studio-test-'))
  t.after(async () => {
    assert.ok(dir.startsWith(join(base, 'gpt-image-studio-test-')))
    await rm(dir, { recursive: true, force: true })
  })
  return dir
}

test('text generation validates consent, calls official OpenAI Images once and stores private files without a path leak', async t => {
  const dir = await tempDir(t)
  const requests = []
  const send = async (url, opts) => {
    requests.push({ url, ...opts })
    return Response.json({ data: [{ b64_json: PNG }], usage: { input_tokens: 8, output_tokens: 4, total_tokens: 12 } })
  }
  const s = studio(creds, dir, send)

  await assert.rejects(s.run({ prompt: 'night' }), /invalid/)
  assert.equal(requests.length, 0)

  const row = await s.run({ prompt: 'night', confirm: true })
  assert.equal(requests.length, 1)
  assert.equal(requests[0].url, 'https://api.openai.com/v1/images/generations')
  assert.equal(requests[0].headers.Authorization, 'Bearer test-key')
  assert.equal(requests[0].redirect, 'error')
  assert.deepEqual(JSON.parse(requests[0].body), {
    prompt: 'night',
    output_format: 'png',
    model: 'gpt-image-2.6-sunburst',
    quality: 'high',
    complexity: 'high',
    size: 'auto'
  })
  assert.equal(row.path, undefined)
  assert.equal(row.saved, true)
  assert.deepEqual(row.usage, { input_tokens: 8, output_tokens: 4, total_tokens: 12 })
  assert.equal((await stat(join(dir, row.id + '.png'))).mode & 0o777, 0o600)
  assert.equal((await stat(join(dir, row.id + '.json'))).mode & 0o777, 0o600)
  assert.equal((await readFile(join(dir, row.id + '.png'))).toString('base64'), PNG)
  assert.equal(JSON.parse(await readFile(join(dir, row.id + '.json'), 'utf8')).path, undefined)
  assert.deepEqual(await s.list(), [row])
})

test('empty optional fields generate, real references edit, masks stay optional and missing confirmation never charges', async t => {
  const dir = await tempDir(t)
  const requests = []
  const s = studio(creds, dir, async (url, opts) => {
    requests.push({ url, opts })
    return Response.json({ data: [{ b64_json: PNG }] })
  })
  const empty = { prompt: 'Sydney', confirm: true, source: '', reference: '', mask: '' }
  const first = await s.run(empty)
  assert.equal(requests[0].url, 'https://api.openai.com/v1/images/generations')

  await s.run({ ...empty, prompt: 'star', source: first.id, model: 'gpt-image-2.6-flare', mask: 'data:image/png;base64,' + PNG })
  assert.equal(requests[1].url, 'https://api.openai.com/v1/images/edits')
  assert.equal(requests[1].opts.body.get('mask').type, 'image/png')
  assert.equal(requests[1].opts.body.get('model'), 'gpt-image-2.6-flare')
  assert.equal(requests[1].opts.body.getAll('image[]').length, 1)
  assert.equal(Buffer.from(await requests[1].opts.body.get('image[]').arrayBuffer()).toString('base64'), PNG)

  await s.run({ ...empty, prompt: 'logo', reference: 'data:image/png;base64,' + PNG })
  assert.equal(requests[2].url, 'https://api.openai.com/v1/images/edits')
  assert.equal(requests[2].opts.body.getAll('image[]').length, 1)
  assert.equal(requests[2].opts.body.has('mask'), false)
  assert.equal(requests.length, 3)
})

test('invalid inputs are rejected before any upstream call and ambiguous network failures are not retried', async t => {
  const dir = await tempDir(t)
  let calls = 0
  let failure
  const s = studio(creds, dir, async () => {
    calls++
    if (failure instanceof Error) throw failure
    return failure
  })
  for (const args of [
    { prompt: '', confirm: true },
    { prompt: 'a'.repeat(32001), confirm: true },
    { prompt: 'a', confirm: 'yes' },
    { prompt: 'a', confirm: true, quality: 'ultra' },
    { prompt: 'a', confirm: true, model: 'other' },
    { prompt: 'a', confirm: true, source: '../bad' },
    { prompt: 'a', confirm: true, reference: 'https://other' },
    { prompt: 'a', confirm: true, mask: 'x' },
    { prompt: 'a', confirm: true, n: 2 }
  ]) await assert.rejects(s.run(args))
  assert.equal(calls, 0)

  failure = new Error('upstream included secret-test-key')
  await assert.rejects(s.run({ prompt: 'a', confirm: true }), e => {
    assert.equal(e.message, 'network')
    assert.equal(e.message.includes('secret-test-key'), false)
    return true
  })
  assert.equal(calls, 1)

  failure = Response.json({ error: { message: 'quota' } }, { status: 429 })
  await assert.rejects(s.run({ prompt: 'a', confirm: true }), /HTTP 429/)
  assert.equal(calls, 2)

  failure = Response.json({ data: [{ b64_json: 'not-a-png' }] })
  await assert.rejects(s.run({ prompt: 'a', confirm: true }), /response/)
  assert.equal(calls, 3)
})

test('gallery reads only known metadata fields and refuses symlinked image files', async t => {
  const dir = await tempDir(t)
  const id = '11111111-1111-4111-8111-111111111111'
  const other = '22222222-2222-4222-8222-222222222222'
  await writeFile(join(dir, id + '.json'), JSON.stringify({
    id, time: 1, prompt: 'safe', path: '/Users/someone/private.png', credential: 'should-not-leak', model: 'gpt-image-2.6-flare', size: 'auto', quality: 'low', complexity: 'low', output_format: 'png', usage: null
  }), { mode: 0o600 })
  await writeFile(join(dir, id + '.png'), Buffer.from(PNG, 'base64'), { mode: 0o600 })
  await writeFile(join(dir, other + '.json'), JSON.stringify({ id: 'not-matching' }))
  const s = studio(creds, dir, undefined, {
    capabilities: { trash: true, reveal: true },
    trash: async () => assert.fail('symlinked files must fail before trash'),
    reveal: async () => assert.fail('symlinked files must fail before reveal')
  })
  const listed = await s.list()
  assert.equal(listed.length, 1)
  assert.equal(listed[0].path, undefined)
  assert.equal(listed[0].credential, undefined)
  assert.equal(listed[0].id, id)
  await assert.rejects(s.png('../secret'), /invalid/)

  const outside = await tempDir(t)
  const target = join(outside, 'outside.png')
  await writeFile(target, Buffer.from(PNG, 'base64'))
  await rm(join(dir, id + '.png'))
  await symlink(target, join(dir, id + '.png'))
  await assert.rejects(s.png(id))
  await assert.rejects(s.manage('trash', { ids: [id], confirmed: true }), /local/)
})

test('gallery management requires confirmation, rejects unsafe targets and only removes confirmed own pairs', async t => {
  const dir = await tempDir(t)
  const calls = []
  const files = {
    capabilities: { trash: true, reveal: true },
    async trash(paths) {
      calls.push(['trash', paths])
      for (const path of paths) await rename(path, path + '.trashed')
    },
    async reveal(path) { calls.push(['reveal', path]) }
  }
  const s = studio(creds, dir, async () => Response.json({ data: [{ b64_json: PNG }] }), files)
  const a = await s.run({ prompt: 'a', confirm: true })
  const b = await s.run({ prompt: 'b', confirm: true })
  const c = await s.run({ prompt: 'c', confirm: true })

  assert.equal(typeof s.manage, 'function')
  await assert.rejects(s.manage('trash', { ids: [a.id] }), /invalid/)
  for (const ids of [[], [a.id, '../x'], [a.id, a.id]]) await assert.rejects(s.manage('trash', { ids, confirmed: true }))
  assert.equal(calls.length, 0)
  await s.manage('reveal', { ids: [a.id] })
  assert.deepEqual(calls[0], ['reveal', join(dir, a.id + '.png')])
  await s.manage('trash', { ids: [a.id, b.id], confirmed: true })
  assert.deepEqual((await s.list()).map(x => x.id), [c.id])
  assert.ok(existsSync(join(dir, c.id + '.png')))
  for (const row of [a, b]) for (const ext of ['.png', '.json']) assert.ok(existsSync(join(dir, row.id + ext + '.trashed')))
  assert.deepEqual(calls[1][1].sort(), [a.id + '.png', a.id + '.json', b.id + '.png', b.id + '.json'].map(x => join(dir, x)).sort())
})

test('a gallery reached through a symlinked home directory still supports safe cleanup on its canonical root', async t => {
  const base = await tempDir(t)
  const actual = join(base, 'actual-gallery')
  const linked = join(base, 'linked-home-gallery')
  await mkdir(actual)
  await symlink(actual, linked)
  const files = {
    capabilities: { trash: true, reveal: true },
    async trash(paths) { for (const path of paths) await rename(path, path + '.trashed') },
    async reveal(path) { assert.ok(path.startsWith(actual + '/')) }
  }
  const s = studio(creds, linked, async () => Response.json({ data: [{ b64_json: PNG }] }), files)
  const row = await s.run({ prompt: 'a', confirm: true })
  assert.equal(await realpath(linked), actual)
  await s.manage('reveal', { ids: [row.id] })
  await s.manage('trash', { ids: [row.id], confirmed: true })
  assert.deepEqual(await s.list(), [])
  assert.ok(existsSync(join(actual, row.id + '.png.trashed')))
})

test('platform capabilities disable destructive and reveal actions instead of pretending to succeed', async t => {
  const dir = await tempDir(t)
  const files = { capabilities: { trash: false, reveal: false }, trash: async () => assert.fail('must not call'), reveal: async () => assert.fail('must not call') }
  const s = studio(creds, dir, async () => Response.json({ data: [{ b64_json: PNG }] }), files)
  const row = await s.run({ prompt: 'a', confirm: true })
  await assert.rejects(s.manage('trash', { ids: [row.id], confirmed: true }), /platform/)
  await assert.rejects(s.manage('reveal', { ids: [row.id] }), /platform/)
})

test('host route is owner-only, requires the explicit paid flag and returns no local path in API responses', async t => {
  const dir = await tempDir(t)
  let tool, route
  const effects = []
  const ctx = {
    credentials: { resolve: async () => undefined, describe: async () => ({ configured: false }) },
    effect: f => effects.push(f()),
    tools: { register: value => { tool = value } },
    webServer: { register: value => { route = value; return () => { route = null } } }
  }
  assert.deepEqual(inject, ['tools', 'credentials', 'webServer'])
  apply(ctx, { directory: dir })
  assert.equal(tool.name, 'gpt_image_studio_26')
  assert.deepEqual(tool.parameters.required, ['prompt', 'confirm'])
  assert.equal(tool.parameters.properties.confirm.const, true)
  assert.equal(route.auth, 'required')
  await assert.rejects(tool.execute({ prompt: 'x' }, { signal: new AbortController().signal }), /invalid/)
  await assert.rejects(tool.execute({ prompt: 'x', confirm: true }, { signal: new AbortController().signal }), /credential/)

  const response = { headers: {}, statusCode: 200, setHeader(k, v) { this.headers[k] = v }, end(v) { this.body = v } }
  await route.handler({ method: 'GET', headers: {} }, response, { principal: { kind: 'guest' } })
  assert.equal(response.statusCode, 403)

  const ok = { headers: {}, statusCode: 200, setHeader(k, v) { this.headers[k] = v }, end(v) { this.body = v } }
  await route.handler({ method: 'GET', headers: {} }, ok, { principal: { kind: 'owner' } })
  assert.equal(ok.statusCode, 200)
  const payload = JSON.parse(ok.body)
  assert.equal(payload.configured, false)
  assert.deepEqual(payload.capabilities, { trash: process.platform === 'darwin', reveal: process.platform === 'darwin' })
  assert.ok(Array.isArray(payload.items))
  assert.equal(JSON.stringify(payload).includes('/Users/'), false)
  assert.equal(ok.headers['Cache-Control'], 'no-store')

  for (const headers of [
    { 'sec-fetch-site': 'cross-site' },
    { 'content-type': 'text/plain', 'x-dsh-image': 'create' },
    { 'content-type': 'application/json', 'x-dsh-image': 'delete-everything' }
  ]) {
    const denied = { headers: {}, statusCode: 200, setHeader(k, v) { this.headers[k] = v }, end(v) { this.body = v } }
    await route.handler({ method: 'POST', headers }, denied, { principal: { kind: 'owner' } })
    assert.notEqual(denied.statusCode, 200)
  }
  effects.forEach(f => f())
  assert.equal(route, null)
})

test('platform file adapter exposes macOS support explicitly', () => {
  const mac = platformFiles('darwin')
  assert.deepEqual(mac.capabilities, { trash: true, reveal: true })
  const other = platformFiles('win32')
  assert.deepEqual(other.capabilities, { trash: false, reveal: false })
})
