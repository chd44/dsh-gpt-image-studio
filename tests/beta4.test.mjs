import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { studio } from '../src/studio.js'
import { makePng, okResponse, validKey, tokenUsage, tempDir, storage, fakeFiles } from './helpers.mjs'

const sha256 = buffer => createHash('sha256').update(buffer).digest('hex')
const id = n => `bbbbbbbb-bbbb-4bbb-8bbb-${String(n).padStart(12, '0')}`
const pngA = makePng(4, 4, { mode: 'opaque' })
const pngB = makePng(6, 3, { colorType: 2 })
const hashA = sha256(pngA)
const hashB = sha256(pngB)
const meta = (idValue, extra = {}) => JSON.stringify({
  id: idValue, time: 1000, prompt: 'correct prompt', model: 'gpt-image-2.6-sunburst',
  quality: 'high', complexity: 'high', size: 'auto', output_format: 'png', source: null,
  usage: { input_tokens: 3, output_tokens: 4, total_tokens: 7 }, saved: true, ...extra
})
const journal = (idValue, extra = {}) => JSON.stringify({
  id: idValue, time: 1000, startedAt: 1001, status: 'in_flight', mode: 'generate',
  fields: {
    prompt: 'correct prompt', model: 'gpt-image-2.6-sunburst', quality: 'high', complexity: 'high',
    size: 'auto', output_format: 'png'
  },
  source: null, usage: null, ...extra
})
const noSend = async () => { throw Error('must not send') }

test('clearing finished request logs removes only journal files and never recovery images/metadata', async t => {
  const dir = await tempDir(t)
  const rowId = id(1)
  for (const sub of ['.requests', '.recovery']) await mkdir(join(dir, sub), { recursive: true })
  await writeFile(join(dir, rowId + '.png'), pngA)
  await writeFile(join(dir, rowId + '.json'), meta(rowId, { imageHash: hashA }))
  await writeFile(join(dir, '.requests', rowId + '.json'), journal(rowId, { status: 'saved', usage: tokenUsage }))
  await writeFile(join(dir, '.recovery', rowId + '.png'), pngA)
  await writeFile(join(dir, '.recovery', rowId + '.json'), meta(rowId, { imageHash: hashA }))
  await writeFile(join(dir, '.recovery', rowId + '.png.tmp-11111111-1111-4111-8111-111111111111'), pngA)
  const store = studio(validKey, dir, noSend, fakeFiles())
  const result = await store.purgeLocal()
  assert.equal(result.count, 1)
  assert.equal(result.results[0].status, 'purged')
  await assert.rejects(readFile(join(dir, '.requests', rowId + '.json')), /ENOENT/)
  assert.deepEqual(await readFile(join(dir, '.recovery', rowId + '.png')), pngA)
  assert.ok((await readFile(join(dir, '.recovery', rowId + '.json'))).length > 0)
  assert.deepEqual(await readFile(join(dir, '.recovery', rowId + '.png.tmp-11111111-1111-4111-8111-111111111111')), pngA)
  const state = await store.status()
  assert.equal(state.items.some(item => item.id === rowId), true)
  assert.equal(state.requests.some(item => item.id === rowId), false)
})

test('a different valid final PNG does not override the recovery copy identified by the stored content fingerprint', async t => {
  const dir = await tempDir(t)
  const rowId = id(2)
  await mkdir(join(dir, '.recovery'), { recursive: true })
  await writeFile(join(dir, rowId + '.png'), pngB) // external/sync replacement B; final JSON write never completed
  await writeFile(join(dir, '.recovery', rowId + '.png'), pngA)
  await writeFile(join(dir, '.recovery', rowId + '.json'), meta(rowId, { saved: false, imageHash: hashA }))
  const store = studio(validKey, dir, noSend, fakeFiles())
  const state = await store.status()
  const recovery = state.recoveries.find(item => item.id === rowId)
  assert.ok(recovery)
  assert.equal(recovery.imageHash, hashA)
  assert.equal(recovery.conflict, false)
  assert.ok(recovery.sources.includes('recovery'))
  assert.deepEqual(await store.recoveryImage(rowId), pngA)
  const repaired = await store.retryLocalSave(rowId)
  assert.equal(repaired.saved, true)
  assert.deepEqual(await readFile(join(dir, rowId + '.png')), pngA)
  const metaAfter = JSON.parse(await readFile(join(dir, rowId + '.json'), 'utf8'))
  assert.equal(metaAfter.prompt, 'correct prompt')
  assert.equal(metaAfter.usage.total_tokens, 7)
  assert.equal(metaAfter.imageHash, hashA)
  assert.equal(state.recoveries[0].ephemeral, false)
})

test('without a matching fingerprint two valid different images are preserved as a conflict and retry refuses to overwrite', async t => {
  const dir = await tempDir(t)
  const rowId = id(3)
  await mkdir(join(dir, '.recovery'), { recursive: true })
  await writeFile(join(dir, rowId + '.png'), pngB)
  await writeFile(join(dir, '.recovery', rowId + '.png'), pngA)
  await writeFile(join(dir, '.recovery', rowId + '.json'), meta(rowId, { saved: false }))
  const store = studio(validKey, dir, noSend, fakeFiles())
  const state = await store.status()
  const recovery = state.recoveries.find(item => item.id === rowId)
  assert.ok(recovery)
  assert.equal(recovery.conflict, true)
  assert.ok(recovery.variants.some(item => item.hash === hashA))
  assert.ok(recovery.variants.some(item => item.hash === hashB))
  await assert.rejects(store.retryLocalSave(rowId), /conflict/)
  assert.deepEqual(await readFile(join(dir, rowId + '.png')), pngB)
  assert.deepEqual(await readFile(join(dir, '.recovery', rowId + '.png')), pngA)
})

test('a transient final-metadata read error does not overwrite the existing prompt/usage with empty fallback metadata', async t => {
  const dir = await tempDir(t)
  const flags = { fail: false }
  const ops = {
    ...storage,
    async readFile(path, ...args) {
      if (flags.fail && String(path).endsWith('.json') && String(path).includes(rowId)) throw Object.assign(Error('temporary read failure'), { code: 'EACCES' })
      return storage.readFile(path, ...args)
    }
  }
  const rowId = id(4)
  const store = studio(validKey, dir, noSend, fakeFiles(), ops)
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, rowId + '.png'), pngA)
  await writeFile(join(dir, rowId + '.json'), meta(rowId, { prompt: 'keep this prompt', imageHash: hashA, usage: tokenUsage }))
  await mkdir(join(dir, '.requests'), { recursive: true })
  // normal finished works may have had their completed journal cleared
  flags.fail = true
  await assert.rejects(store.retryLocalSave(rowId), /metadata-unreadable/)
  flags.fail = false
  const after = JSON.parse(await readFile(join(dir, rowId + '.json'), 'utf8'))
  assert.equal(after.prompt, 'keep this prompt')
  assert.deepEqual(after.usage, tokenUsage)
})

test('an existing but unreadable journal is surfaced as risk and rejects an old confirmation instead of assuming no unresolved requests', async t => {
  const dir = await tempDir(t)
  const journalId = id(5)
  const flags = { fail: false }
  const ops = {
    ...storage,
    async readFile(path, ...args) {
      if (flags.fail && String(path).endsWith(join('.requests', journalId + '.json'))) throw Object.assign(Error('read failure'), { code: 'EACCES' })
      return storage.readFile(path, ...args)
    }
  }
  let sends = 0
  const store = studio(validKey, dir, async () => { sends++; return okResponse(pngA) }, fakeFiles(), ops)
  const old = await store.prepare({ prompt: 'old confirmation before hidden risk' })
  await mkdir(join(dir, '.requests'), { recursive: true })
  await writeFile(join(dir, '.requests', journalId + '.json'), journal(journalId, { status: 'unknown', error: 'unknown', updatedAt: 100 }))
  flags.fail = true
  await assert.rejects(store.runGrant(old.authorizationId), /risk-changed/)
  assert.equal(sends, 0)
  const state = await store.status()
  assert.ok(state.journalIssues.some(issue => issue.id === journalId && issue.status === 'unreadable_journal'))
  flags.fail = false
  const fresh = await store.prepare({ prompt: 'fresh after explicit risk warning' })
  assert.ok(fresh.risk.unresolved.includes(journalId))
  assert.equal((await store.runGrant(fresh.authorizationId)).saved, true)
  assert.equal(sends, 1)
})

test('corrupt journal JSON without a valid journal copy is also reported as unreadable risk and blocks an older grant', async t => {
  const dir = await tempDir(t)
  const journalId = id(6)
  const store = studio(validKey, dir, noSend, fakeFiles())
  const old = await store.prepare({ prompt: 'must be invalidated by corrupt log' })
  await mkdir(join(dir, '.requests'), { recursive: true })
  await writeFile(join(dir, '.requests', journalId + '.json'), '{broken-json')
  await assert.rejects(store.runGrant(old.authorizationId), /risk-changed/)
  const state = await store.status()
  assert.ok(state.journalIssues.some(issue => issue.id === journalId))
})

test('ephemeral memory warning is shown only when no verified disk candidate exists', async t => {
  const dir = await tempDir(t)
  // The store's generated id is not known before prepare; once known, enable only recovery and final-meta failures.
  let failRecovery = false
  let failFinalMeta = false
  const controlled = {
    ...storage,
    async writeFile(path, data, options) {
      const value = String(path)
      if (failRecovery && value.includes('/.recovery/')) throw Object.assign(Error('injected recovery failure'), { code: 'ENOSPC' })
      if (failFinalMeta && value.endsWith('.json.tmp-' + value.split('.tmp-')[1]) && !value.includes('/.requests/') && !value.includes('/.recovery/')) throw Object.assign(Error('injected final meta failure'), { code: 'ENOSPC' })
      return storage.writeFile(path, data, options)
    }
  }
  const store = studio(validKey, dir, async () => okResponse(pngA), fakeFiles(), controlled)
  const grant = await store.prepare({ prompt: 'memory plus final png' })
  failRecovery = true
  failFinalMeta = true
  const row = await store.runGrant(grant.authorizationId)
  assert.equal(row.saved, false)
  assert.equal(row.ephemeral, true)
  failRecovery = false
  failFinalMeta = false
  const state = await store.status()
  const recovery = state.recoveries.find(item => item.id === grant.authorizationId)
  assert.ok(recovery)
  assert.ok(recovery.sources.includes('final'))
  assert.equal(recovery.ephemeral, false)
})
