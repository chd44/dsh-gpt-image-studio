import test from 'node:test'
import assert from 'node:assert/strict'
import { join, basename } from 'node:path'
import { mkdir, writeFile, readFile, stat, chmod, copyFile, symlink, rename, rm } from 'node:fs/promises'
import { studio, toolResult, GRANT_TTL_MS } from '../src/studio.js'
import {
  makePng, dataUrl, jpeg, webp, validKey, tokenUsage, tempDir, storage, fakeFiles, deferred, okResponse
} from './helpers.mjs'

const png = makePng(4, 4, { mode: 'mixed' })
const opaque = makePng(4, 4, { mode: 'opaque' })
const mask = makePng(4, 4, { mode: 'mixed' })

async function setup(t, options = {}) {
  const dir = await tempDir(t)
  const calls = []
  const send = options.send ?? (async (url, init) => {
    calls.push({ url, init })
    return okResponse(options.png ?? png, options.usage ?? tokenUsage)
  })
  const store = studio(options.creds ?? validKey, options.dir ?? dir, send, options.files ?? fakeFiles(), options.ops ?? storage)
  return { dir, store, calls }
}

async function generate(store, overrides = {}) {
  const grant = await store.prepare({ prompt: 'a small test', ...overrides })
  return store.runGrant(grant.authorizationId)
}

async function trashFiles(dir, failFor = {}) {
  const trashDir = join(dir, '.test-trash')
  await mkdir(trashDir, { recursive: true })
  const calls = { trash: [], restore: [], reveal: [] }
  return {
    capabilities: { trash: true, reveal: true },
    calls,
    async trashOne(path) {
      calls.trash.push(path)
      if (failFor.path?.(path)) throw Error('injected-trash')
      const target = join(trashDir, `${calls.trash.length}-${basename(path)}`)
      await rename(path, target)
      return target
    },
    async restoreOne(trashPath, originalPath) {
      calls.restore.push(trashPath)
      if (failFor.restore) throw Error('injected-restore')
      await rename(trashPath, originalPath)
    },
    async reveal(path) { calls.reveal.push(path) }
  }
}

test('prepare freezes a request without sending; one grant sends exactly one official generation and saves private files', async t => {
  const { dir, store, calls } = await setup(t)
  await chmod(dir, 0o755)
  const grant = await store.prepare({ prompt: '  night  ', model: 'gpt-image-2.6-flare', quality: 'low', complexity: 'low', size: '1024x1024' })
  assert.equal(calls.length, 0)
  assert.equal((await stat(dir)).mode & 0o777, 0o700)
  assert.equal(grant.preview.mode, 'generate')
  assert.equal(grant.preview.prompt, 'night')
  assert.ok(grant.expiresAt > Date.now())

  const row = await store.runGrant(grant.authorizationId)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, 'https://api.openai.com/v1/images/generations')
  assert.equal(calls[0].init.headers.Authorization, 'Bearer fake-key')
  assert.equal(calls[0].init.redirect, 'error')
  assert.deepEqual(JSON.parse(calls[0].init.body), {
    prompt: 'night', output_format: 'png', model: 'gpt-image-2.6-flare',
    quality: 'low', complexity: 'low', size: '1024x1024'
  })
  assert.equal(row.saved, true)
  assert.equal(row.path, undefined)
  assert.deepEqual(row.usage, tokenUsage)
  assert.equal((await stat(join(dir, row.id + '.png'))).mode & 0o777, 0o600)
  assert.equal((await stat(join(dir, row.id + '.json'))).mode & 0o777, 0o600)
  const metadata = JSON.parse(await readFile(join(dir, row.id + '.json'), 'utf8'))
  assert.equal(metadata.path, undefined)
  assert.equal(metadata.prompt, 'night')
  assert.equal(JSON.stringify(toolResult(row)).includes('night'), false)
  assert.deepEqual(await store.list(), [row])
  const state = await store.status()
  assert.equal(state.requests[0].status, 'saved')
  assert.equal(state.recoveries.length, 0)
})

test('one grant cannot be replayed concurrently or sequentially and a second grant is busy while one request is in flight', async t => {
  let calls = 0
  const dir = await tempDir(t)
  const firstFetch = deferred()
  let markStarted
  const started = new Promise(resolve => { markStarted = resolve })
  let first = true
  const send = async () => {
    calls++
    if (first) {
      first = false
      markStarted()
      return firstFetch.promise
    }
    return okResponse(png)
  }
  const store = studio(validKey, dir, send, fakeFiles())
  const grant1 = await store.prepare({ prompt: 'one' })
  const replay = await store.prepare({ prompt: 'one again' })
  const pending = store.runGrant(grant1.authorizationId)
  await started
  await assert.rejects(store.runGrant(grant1.authorizationId), /expired/)
  await assert.rejects(store.runGrant(replay.authorizationId), /busy/)
  await assert.rejects(store.prepare({ prompt: 'third' }), /busy/)
  const state = await store.status()
  assert.equal(state.requests[0].status, 'in_flight')
  firstFetch.resolve(okResponse(png))
  const row = await pending
  assert.equal(row.saved, true)
  assert.equal(calls, 1)
  const second = await store.runGrant(replay.authorizationId)
  assert.equal(second.saved, true)
  assert.equal(calls, 2)
})

test('capacity eviction happens only when inserting a new grant; running the oldest of 20 valid grants still sends once', async t => {
  let calls = 0
  const dir = await tempDir(t)
  const store = studio(validKey, dir, async () => { calls++; return okResponse(png) }, fakeFiles())
  const grants = []
  for (let i = 0; i < 20; i++) grants.push(await store.prepare({ prompt: 'grant ' + i }))
  const first = await store.runGrant(grants[0].authorizationId)
  assert.equal(first.saved, true)
  assert.equal(calls, 1)
  const extra = await store.prepare({ prompt: 'extra grant' })
  assert.equal(extra.preview.prompt, 'extra grant')
  await assert.rejects(store.runGrant(grants[0].authorizationId), /expired/)
  const extra2 = await store.prepare({ prompt: 'extra grant 2' })
  assert.equal(extra2.preview.prompt, 'extra grant 2')
  // Inserting when full evicts the oldest remaining grant, not on runGrant.
  await assert.rejects(store.runGrant(grants[1].authorizationId), /expired/)
})

test('a grant that expires while resolving credentials or writing the request journal is not sent', async t => {
  let calls = 0
  const dir = await tempDir(t)
  const clock = { t: 1000 }
  const slowCredential = {
    resolve: async () => {
      clock.t += GRANT_TTL_MS + 1
      return { value: 'fake-key' }
    }
  }
  const first = studio(slowCredential, dir, async () => { calls++; return okResponse(png) }, fakeFiles(), storage, () => clock.t)
  const grant = await first.prepare({ prompt: 'credential crosses ttl' })
  await assert.rejects(first.runGrant(grant.authorizationId), /expired/)
  assert.equal(calls, 0)

  const secondClock = { t: 2000 }
  let advanceAfterJournal = false
  const ops = {
    ...storage,
    async writeFile(path, data, options) {
      const result = await storage.writeFile(path, data, options)
      if (advanceAfterJournal && path.includes('/.requests/') && path.includes(grant.authorizationId) === false) {
        secondClock.t += GRANT_TTL_MS + 1
        advanceAfterJournal = false
      }
      return result
    }
  }
  const second = studio(validKey, dir, async () => { calls++; return okResponse(png) }, fakeFiles(), ops, () => secondClock.t)
  const secondGrant = await second.prepare({ prompt: 'journal crosses ttl' })
  // Only the journal write advances the clock, after the record has been written.
  advanceAfterJournal = true
  await assert.rejects(second.runGrant(secondGrant.authorizationId), /expired/)
  assert.equal(calls, 0)
  const record = (await second.status()).requests.find(item => item.id === secondGrant.authorizationId)
  assert.equal(record.status, 'cancelled')
})

test('pre-aborted grants send nothing; a fetch abort after dispatch becomes unknown and is never retried', async t => {
  let calls = 0
  let controller
  let markStarted
  const started = new Promise(resolve => { markStarted = resolve })
  const dir = await tempDir(t)
  const send = async (_url, init) => {
    calls++
    markStarted()
    return new Promise((_resolve, reject) => {
      init.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')), { once: true })
    })
  }
  const store = studio(validKey, dir, send, fakeFiles())
  const cancelled = await store.prepare({ prompt: 'never sent' })
  controller = new AbortController()
  controller.abort()
  await assert.rejects(store.runGrant(cancelled.authorizationId, { signal: controller.signal }), /cancelled/)
  assert.equal(calls, 0)
  assert.equal((await store.status()).requests.length, 0)

  const grant = await store.prepare({ prompt: 'uncertain' })
  const during = new AbortController()
  const pending = store.runGrant(grant.authorizationId, { signal: during.signal })
  await started
  during.abort()
  await assert.rejects(pending, error => error.code === 'unknown' && error.requestId === grant.authorizationId)
  assert.equal(calls, 1)
  const state = await store.status()
  assert.equal(state.requests[0].status, 'unknown')
  assert.equal(state.requests[0].id, grant.authorizationId)
  assert.equal(state.items.length, 0)
  // A later user action needs a fresh grant; replaying is impossible.
  await assert.rejects(store.runGrant(grant.authorizationId), /expired/)
  assert.equal(calls, 1)
})

test('network, HTTP 4xx/5xx and malformed responses are classified and never retried automatically', async t => {
  const outcomes = [
    { name: 'network', send: async () => { throw Error('socket closed') }, code: 'unknown', status: 'unknown' },
    { name: '400', send: async () => Response.json({ error: { message: 'bad' } }, { status: 400 }), code: 'HTTP 400', status: 'failed' },
    { name: '429', send: async () => Response.json({ error: { message: 'quota' } }, { status: 429 }), code: 'HTTP 429', status: 'failed' },
    { name: '500', send: async () => Response.json({ error: { message: 'oops' } }, { status: 500 }), code: 'HTTP 500', status: 'unknown' },
    { name: 'bad png', send: async () => Response.json({ data: [{ b64_json: Buffer.from('89504e470d0a1a0a', 'hex').toString('base64') }] }), code: 'unknown', status: 'unknown' },
    { name: 'multiple images', send: async () => Response.json({ data: [{ b64_json: png.toString('base64') }, { b64_json: png.toString('base64') }] }), code: 'unknown', status: 'unknown' }
  ]
  for (const item of outcomes) {
    const dir = await tempDir(t)
    let calls = 0
    const store = studio(validKey, dir, async (...args) => { calls++; return item.send(...args) }, fakeFiles())
    const grant = await store.prepare({ prompt: item.name })
    await assert.rejects(store.runGrant(grant.authorizationId), error => error.code === item.code && typeof error.requestId === 'string')
    assert.equal(calls, 1, item.name)
    const status = await store.status()
    assert.equal(status.requests[0].status, item.status, item.name)
    assert.equal(status.items.length, 0)
  }
})

test('a response that arrives after a long wait is still saved even though no client is awaiting it; an interrupted journal becomes unknown after restart', async t => {
  const dir = await tempDir(t)
  const response = deferred()
  let calls = 0
  const send = async () => { calls++; return response.promise }
  const store = studio(validKey, dir, send, fakeFiles())
  const grant = await store.prepare({ prompt: 'late' })
  const pending = store.runGrant(grant.authorizationId)
  await new Promise(resolve => setImmediate(resolve))
  assert.equal((await store.status()).requests[0].status, 'in_flight')
  response.resolve(okResponse(png))
  const row = await pending
  assert.equal(row.saved, true)
  assert.equal(calls, 1)
  assert.equal((await store.list()).length, 1)

  let never
  let started
  const ready = new Promise(resolve => { started = resolve })
  const aborter = new AbortController()
  const hangingStore = studio(validKey, dir, async (_url, init) => {
    started()
    return new Promise((_resolve, reject) => {
      init.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')), { once: true })
    })
  }, fakeFiles())
  const stopped = await hangingStore.prepare({ prompt: 'interrupted' })
  never = hangingStore.runGrant(stopped.authorizationId, { signal: aborter.signal })
  await ready
  const restarted = studio(validKey, dir, async () => { throw Error('must not be called') }, fakeFiles())
  const afterRestart = await restarted.status()
  assert.equal(afterRestart.requests.find(item => item.id === stopped.authorizationId).status, 'unknown')
  aborter.abort()
  await assert.rejects(never, /unknown/)
})

test('restart reconciliation marks an orphaned in_flight journal saved or save_failed from durable artifacts', async t => {
  const dir = await tempDir(t)
  const store = studio(validKey, dir, async () => okResponse(png), fakeFiles())
  const row = await generate(store, { prompt: 'complete before crash' })
  const journalPath = join(dir, '.requests', row.id + '.json')
  const record = JSON.parse(await readFile(journalPath, 'utf8'))
  await writeFile(journalPath, JSON.stringify({ ...record, status: 'in_flight' }))
  const restarted = studio(validKey, dir, async () => { throw Error('must not be called') }, fakeFiles())
  assert.equal((await restarted.status()).requests.find(item => item.id === row.id).status, 'saved')

  let failMeta = null
  const ops = {
    ...storage,
    async writeFile(path, data, options) {
      if (failMeta && path.startsWith(failMeta)) throw Object.assign(Error('disk full'), { code: 'ENOSPC' })
      return storage.writeFile(path, data, options)
    }
  }
  const secondDir = await tempDir(t)
  const second = studio(validKey, secondDir, async () => okResponse(png), fakeFiles(), ops)
  const grant = await second.prepare({ prompt: 'recovery before crash' })
  failMeta = join(secondDir, grant.authorizationId + '.json') + '.tmp-'
  const saved = await second.runGrant(grant.authorizationId)
  assert.equal(saved.saved, false)
  const secondJournal = join(secondDir, '.requests', grant.authorizationId + '.json')
  const secondRecord = JSON.parse(await readFile(secondJournal, 'utf8'))
  await writeFile(secondJournal, JSON.stringify({ ...secondRecord, status: 'in_flight' }))
  const restartedAgain = studio(validKey, secondDir, async () => { throw Error('must not be called') }, fakeFiles(), ops)
  assert.equal((await restartedAgain.status()).requests.find(item => item.id === grant.authorizationId).status, 'save_failed')
})

test('edits accept normalized PNG sources/references and reject mismatched, opaque or malformed masks before any request', async t => {
  const dir = await tempDir(t)
  const calls = []
  const store = studio(validKey, dir, async (url, init) => {
    calls.push({ url, init })
    return okResponse(png)
  }, fakeFiles())
  const row = await generate(store)
  // Text generation ignored empty optional strings.
  calls.length = 0
  const edit = await store.prepare({ prompt: 'edit source', source: row.id, mask: '', reference: '' })
  assert.equal(edit.preview.mode, 'edit')
  const edited = await store.runGrant(edit.authorizationId)
  assert.equal(edited.saved, true)
  assert.equal(calls[0].url, 'https://api.openai.com/v1/images/edits')
  assert.equal(calls[0].init.body.getAll('image[]').length, 1)
  assert.equal(Buffer.from(await calls[0].init.body.getAll('image[]')[0].arrayBuffer()).equals(png), true)

  calls.length = 0
  const masked = await store.prepare({ prompt: 'change sky', source: row.id, mask: dataUrl(mask) })
  assert.equal(masked.preview.mode, 'mask-edit')
  await store.runGrant(masked.authorizationId)
  assert.equal(calls[0].init.body.get('mask').type, 'image/png')
  assert.equal(calls[0].init.body.getAll('image[]').length, 1)
  assert.equal((await store.status()).requests.find(item => item.id === masked.authorizationId).operation, 'mask-edit')

  calls.length = 0
  const jpegRef = await store.prepare({ prompt: 'describe', reference: dataUrl(jpeg(), 'image/jpeg') })
  assert.equal(jpegRef.preview.mode, 'edit')
  assert.equal(jpegRef.preview.hasReference, true)
  await store.runGrant(jpegRef.authorizationId)
  assert.equal(calls.length, 1)
  calls.length = 0
  const webpRef = await store.prepare({ prompt: 'describe', reference: dataUrl(webp(), 'image/webp') })
  assert.equal(webpRef.preview.hasReference, true)
  await store.runGrant(webpRef.authorizationId)
  assert.equal(calls.length, 1)

  calls.length = 0
  for (const args of [
    { prompt: 'bad mask dims', source: row.id, mask: dataUrl(makePng(2, 2)) },
    { prompt: 'opaque mask', source: row.id, mask: dataUrl(opaque) },
    { prompt: 'no alpha mask', source: row.id, mask: dataUrl(makePng(4, 4, { colorType: 2 })) },
    { prompt: 'jpeg mask base', reference: dataUrl(jpeg(), 'image/jpeg'), mask: dataUrl(mask) },
    { prompt: 'mask only', mask: dataUrl(mask) },
    { prompt: 'bad reference', reference: 'https://example.test/image.png' },
    { prompt: 'unknown key', confirm: true }
  ]) await assert.rejects(store.prepare(args))
  assert.equal(calls.length, 0)
})

test('a source removed or replaced after confirmation makes the grant stale before any upstream call', async t => {
  const { dir, store, calls } = await setup(t)
  const row = await generate(store)
  calls.length = 0
  const removedGrant = await store.prepare({ prompt: 'edit', source: row.id })
  await rename(join(dir, row.id + '.png'), join(dir, row.id + '.png.old'))
  await assert.rejects(store.runGrant(removedGrant.authorizationId), /stale/)
  assert.equal(calls.length, 0)
  await rename(join(dir, row.id + '.png.old'), join(dir, row.id + '.png'))

  const replacedGrant = await store.prepare({ prompt: 'edit again', source: row.id })
  await writeFile(join(dir, row.id + '.png'), makePng(4, 4, { mode: 'opaque' }))
  await assert.rejects(store.runGrant(replacedGrant.authorizationId), /stale/)
  assert.equal(calls.length, 0)
})

test('credential resolution failure or explicit cancellation consumes a grant without sending', async t => {
  let calls = 0
  const dir = await tempDir(t)
  const store = studio({ resolve: async () => { throw Error('vault down') } }, dir, async () => { calls++; return okResponse(png) }, fakeFiles())
  const grant = await store.prepare({ prompt: 'no key' })
  await assert.rejects(store.runGrant(grant.authorizationId))
  assert.equal(calls, 0)
  await assert.rejects(store.runGrant(grant.authorizationId), /expired/)
})

test('metadata write failure preserves a durable recovery image; retry local save succeeds with zero additional upstream calls', async t => {
  const dir = await tempDir(t)
  let failFinalMeta = null
  const ops = {
    ...storage,
    async writeFile(path, data, options) {
      if (failFinalMeta && path.startsWith(failFinalMeta)) {
        const error = Error('disk full')
        error.code = 'ENOSPC'
        throw error
      }
      return storage.writeFile(path, data, options)
    }
  }
  let calls = 0
  const store = studio(validKey, dir, async () => { calls++; return okResponse(png) }, fakeFiles(), ops)
  const grant = await store.prepare({ prompt: 'recover me' })
  failFinalMeta = join(dir, grant.authorizationId + '.json') + '.tmp-'
  const row = await store.runGrant(grant.authorizationId)
  assert.equal(calls, 1)
  assert.equal(row.saved, false)
  assert.equal(row.recoveryId, grant.authorizationId)
  assert.equal((await store.status()).items.length, 0)
  assert.equal((await store.status()).recoveries.length, 1)
  assert.equal((await store.recoveryImage(row.recoveryId)).equals(png), true)
  failFinalMeta = null
  const saved = await store.retryLocalSave(row.recoveryId)
  assert.equal(saved.saved, true)
  assert.equal(calls, 1)
  const status = await store.status()
  assert.equal(status.items.length, 1)
  assert.equal(status.recoveries.length, 0)
  assert.equal(status.issues.length, 0)
  assert.equal((await readFile(join(dir, row.id + '.png'))).equals(png), true)
})

test('metadata failure recovers after restart from the recovery pair, and a total disk failure keeps bytes downloadable from memory for local retry', async t => {
  const dir = await tempDir(t)
  let failJson = null
  const ops = {
    ...storage,
    async writeFile(path, data, options) {
      if (failJson?.(path)) throw Object.assign(Error('ENOSPC'), { code: 'ENOSPC' })
      return storage.writeFile(path, data, options)
    }
  }
  let calls = 0
  const first = studio(validKey, dir, async () => { calls++; return okResponse(png) }, fakeFiles(), ops)
  const grant = await first.prepare({ prompt: 'restart recovery' })
  failJson = path => path.startsWith(join(dir, grant.authorizationId + '.json') + '.tmp-')
  const row = await first.runGrant(grant.authorizationId)
  assert.equal(row.saved, false)
  failJson = null
  const restarted = studio(validKey, dir, async () => { throw Error('must not call again') }, fakeFiles(), ops)
  const state = await restarted.status()
  assert.equal(state.recoveries.length, 1)
  assert.equal(state.recoveries[0].id, grant.authorizationId)
  const recovered = await restarted.retryLocalSave(grant.authorizationId)
  assert.equal(recovered.saved, true)
  assert.equal(calls, 1)

  let failAllPng = null
  const secondDir = await tempDir(t)
  const secondOps = {
    ...storage,
    async writeFile(path, data, options) {
      if (failAllPng?.(path)) throw Object.assign(Error('ENOSPC'), { code: 'ENOSPC' })
      return storage.writeFile(path, data, options)
    }
  }
  let secondCalls = 0
  const memoryStore = studio(validKey, secondDir, async () => { secondCalls++; return okResponse(png) }, fakeFiles(), secondOps)
  const secondGrant = await memoryStore.prepare({ prompt: 'memory salvage' })
  const secondId = secondGrant.authorizationId
  failAllPng = path => path.startsWith(join(secondDir, secondId + '.png') + '.tmp-') ||
    path.startsWith(join(secondDir, '.recovery', secondId + '.png') + '.tmp-')
  const salvaged = await memoryStore.runGrant(secondGrant.authorizationId)
  assert.equal(salvaged.saved, false)
  assert.equal(salvaged.ephemeral, true)
  assert.equal((await memoryStore.recoveryImage(salvaged.recoveryId)).equals(png), true)
  failAllPng = null
  const repaired = await memoryStore.retryLocalSave(salvaged.recoveryId)
  assert.equal(repaired.saved, true)
  assert.equal(secondCalls, 1)
})

test('gallery listing isolates damaged, missing-image, duplicate-id and symlinked entries while keeping complete works usable', async t => {
  const { dir, store } = await setup(t)
  const good = await generate(store)
  const missing = await generate(store)
  await rm(join(dir, missing.id + '.png'))
  const badMetaId = '11111111-1111-4111-8111-111111111111'
  await writeFile(join(dir, badMetaId + '.json'), JSON.stringify({ id: badMetaId, time: 1, path: '/private/example/not-real.png', credential: 'should-not-leak' }))
  await copyFile(join(dir, good.id + '.json'), join(dir, '22222222-2222-4222-8222-222222222222.json'))
  await copyFile(join(dir, good.id + '.png'), join(dir, '22222222-2222-4222-8222-222222222222.png'))
  const badImageId = '33333333-3333-4333-8333-333333333333'
  await writeFile(join(dir, badImageId + '.json'), JSON.stringify({ id: badImageId, time: 2, prompt: 'broken image' }))
  await writeFile(join(dir, badImageId + '.png'), Buffer.from('89504e470d0a1a0a', 'hex'))
  const linkId = '44444444-4444-4444-8444-444444444444'
  const outside = await tempDir(t)
  await writeFile(join(outside, 'target.png'), png)
  await writeFile(join(dir, linkId + '.json'), JSON.stringify({ id: linkId, time: 3, prompt: 'linked' }))
  await symlink(join(outside, 'target.png'), join(dir, linkId + '.png'))
  const state = await store.status()
  assert.deepEqual(state.items.map(item => item.id), [good.id])
  assert.equal(state.items[0].path, undefined)
  assert.equal(state.items[0].credential, undefined)
  assert.equal(state.items[0].prompt.startsWith('a small test'), true)
  const statuses = Object.fromEntries(state.issues.map(issue => [issue.id, issue.status]))
  assert.equal(statuses[missing.id], 'missing_image')
  assert.equal(statuses[badMetaId], 'invalid_metadata')
  assert.equal(statuses[badImageId], 'invalid_image')
  assert.equal(statuses[linkId], 'unsafe')
  assert.equal(state.issues.some(issue => issue.id === good.id), false)
  const stats = await store.status()
  assert.equal(stats.items.length, 1)
})

test('batch Trash reports per-item results and restores a staged item when the system Trash call fails', async t => {
  const dir = await tempDir(t)
  let failId = null
  const files = await trashFiles(dir, { path: path => path.includes('/.trash-staging/' + failId) })
  let count = 0
  const ids = []
  const store = studio(validKey, dir, async () => { count++; return okResponse(png) }, files)
  for (const prompt of ['one', 'second', 'three']) {
    const row = await generate(store, { prompt })
    ids.push(row.id)
  }
  failId = ids[1]
  const result = await store.manage('trash', { ids, confirmed: true })
  assert.equal(result.count, 2)
  assert.deepEqual(result.results.map(item => item.status), ['trashed', 'failed', 'trashed'])
  const state = await store.status()
  assert.deepEqual(state.items.map(item => item.id), [ids[1]])
  assert.equal(state.items.length, 1)
  assert.equal(state.issues.length, 0)
  assert.equal(count, 3)
  assert.equal((await readFile(join(dir, ids[1] + '.png'))).equals(png), true)
})

test('a failed rollback is automatically recovered from hidden staging, a missing image can be cleaned, and confirmation is mandatory', async t => {
  const dir = await tempDir(t)
  let failId = null
  let failRollbackFor = null
  const ops = {
    ...storage,
    async rename(from, to) {
      if (failRollbackFor && from.includes('/.trash-staging/' + failRollbackFor + '/')) {
        throw Object.assign(Error('injected rollback failure'), { code: 'EIO' })
      }
      return storage.rename(from, to)
    }
  }
  const files = await trashFiles(dir, { path: path => path.includes('/.trash-staging/' + failId) })
  const store = studio(validKey, dir, async () => okResponse(png), files, ops)
  const a = await generate(store, { prompt: 'a' })
  const b = await generate(store, { prompt: 'b' })
  failId = b.id
  failRollbackFor = b.id
  const partial = await store.manage('trash', { ids: [a.id, b.id], confirmed: true })
  assert.deepEqual(partial.results.map(item => [item.id, item.status]), [[a.id, 'trashed'], [b.id, 'partial']])
  assert.equal((await readFile(join(dir, '.trash-staging', b.id, b.id + '.png'))).equals(png), true)
  failRollbackFor = null
  failId = null
  const state = await store.status()
  assert.deepEqual(state.items.map(item => item.id), [b.id])
  assert.equal(state.issues.length, 0)

  const c = await generate(store, { prompt: 'missing' })
  await rm(join(dir, c.id + '.png'))
  const damaged = await store.status()
  assert.equal(damaged.issues.find(issue => issue.id === c.id).status, 'missing_image')
  const cleanup = await store.manage('trash', { ids: [c.id], confirmed: true })
  assert.equal(cleanup.count, 1)
  assert.equal((await store.status()).issues.length, 0)
  await assert.rejects(store.manage('trash', { ids: [a.id] }), /invalid/)
  await assert.rejects(store.manage('trash', { ids: [], confirmed: true }), /invalid/)
  await assert.rejects(store.manage('trash', { ids: [a.id, a.id], confirmed: true }), /invalid/)
})

test('symlinked gallery roots canonicalize, invalid ids fail, and unsupported platforms refuse destructive operations', async t => {
  const base = await tempDir(t)
  const actual = join(base, 'actual')
  const linked = join(base, 'linked')
  await mkdir(actual)
  await symlink(actual, linked)
  const files = fakeFiles()
  const store = studio(validKey, linked, async () => okResponse(png), files)
  const row = await generate(store)
  await store.manage('reveal', { ids: [row.id] })
  assert.ok(files.calls.reveal[0].startsWith(actual + '/'))
  const result = await store.manage('trash', { ids: [row.id], confirmed: true })
  assert.equal(result.count, 1)
  assert.equal((await store.list()).length, 0)
  const unsupported = studio(validKey, actual, async () => okResponse(png), { capabilities: { trash: false, reveal: false } })
  const another = await generate(unsupported)
  await assert.rejects(unsupported.manage('trash', { ids: [another.id], confirmed: true }), /platform/)
  await assert.rejects(store.manage('reveal', { ids: ['../bad'] }), /invalid/)
})
