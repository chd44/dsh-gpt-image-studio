import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { readFile, writeFile, mkdir, rm } from 'node:fs/promises'
import { setTimeout as sleep } from 'node:timers/promises'
import { studio, toolResult } from '../src/studio.js'
import { inspectImage } from '../src/image.js'
import { makePng, okResponse, validKey, tokenUsage, tempDir, storage, fakeFiles, deferred } from './helpers.mjs'

const sha256 = buffer => createHash('sha256').update(buffer).digest('hex')
const id = n => `aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12, '0')}`
const metadata = (idValue, extra = {}) => JSON.stringify({
  id: idValue, time: 1000 + Number(idValue.slice(-2)), prompt: 'recover me',
  model: 'gpt-image-2.6-sunburst', quality: 'high', complexity: 'high', size: '1024x1024',
  output_format: 'png', source: null, usage: tokenUsage, saved: true, ...extra
})
const journal = (idValue, extra = {}) => JSON.stringify({
  id: idValue, time: 1000, startedAt: 1001, status: 'in_flight', mode: 'generate',
  fields: {
    prompt: 'recover me', model: 'gpt-image-2.6-sunburst', quality: 'high', complexity: 'high',
    size: '1024x1024', output_format: 'png'
  },
  source: null, usage: null, ...extra
})
const png = makePng(4, 4, { mode: 'opaque' })
const mask = makePng(4, 4)

test('gallery previews expose content hashes, stale preview hashes are rejected before any send, and sourceHash binds prepare', async t => {
  const dir = await tempDir(t)
  let sends = 0
  const store = studio(validKey, dir, async () => { sends++; return okResponse(png) }, fakeFiles())
  const first = await store.runGrant((await store.prepare({ prompt: 'seed' })).authorizationId)
  assert.equal(first.saved, true)
  assert.equal(sends, 1)
  const status = await store.status()
  const item = status.items.find(entry => entry.id === first.id)
  assert.match(item.imageHash, /^[0-9a-f]{64}$/)
  assert.equal(item.imageHash, sha256(await readFile(join(dir, first.id + '.png'))))
  await assert.rejects(store.png(first.id, '0'.repeat(64)), /stale-source/)
  assert.deepEqual(await store.png(first.id, item.imageHash), png)
  await assert.rejects(store.prepare({ prompt: 'edit A', source: first.id, sourceHash: '0'.repeat(64) }), /stale/)
  assert.equal(sends, 1)
  const prepared = await store.prepare({ prompt: 'edit A', source: first.id, sourceHash: item.imageHash })
  assert.equal(prepared.preview.sourceHash, item.imageHash)
  const second = await store.runGrant(prepared.authorizationId)
  assert.equal(second.saved, true)
  assert.equal(sends, 2)
})

test('requested size and actual output dimensions are recorded separately and mismatch is explicit', async t => {
  const dir = await tempDir(t)
  const actual = makePng(5, 7, { mode: 'opaque' })
  const store = studio(validKey, dir, async () => okResponse(actual), fakeFiles())
  const grant = await store.prepare({ prompt: 'dimension mismatch', size: '1536x1024' })
  const row = await store.runGrant(grant.authorizationId)
  assert.equal(row.size, '1536x1024')
  assert.equal(row.actual_width, 5)
  assert.equal(row.actual_height, 7)
  assert.equal(toolResult(row).size_mismatch, true)
  const item = (await store.status()).items.find(item => item.id === row.id)
  assert.equal(item.size, '1536x1024')
  assert.equal(item.actual_width, 5)
  assert.equal(item.actual_height, 7)
  const request = (await store.status()).requests.find(item => item.id === row.id)
  assert.equal(request.actual_width, 5)
  assert.equal(request.actual_height, 7)
})

test('reference format must match the declared MIME type and preview exposes reference/mask hashes', async t => {
  const dir = await tempDir(t)
  let sends = 0
  const store = studio(validKey, dir, async () => { sends++; return okResponse(png) }, fakeFiles())
  const reference = `data:image/png;base64,${png.toString('base64')}`
  const maskUrl = `data:image/png;base64,${mask.toString('base64')}`
  await assert.rejects(store.prepare({ prompt: 'mislabelled', reference: reference.replace('image/png', 'image/jpeg') }), /invalid/)
  assert.equal(sends, 0)
  const prepared = await store.prepare({ prompt: 'masked', reference, mask: maskUrl })
  assert.equal(prepared.preview.referenceHash, sha256(png))
  assert.equal(prepared.preview.maskHash, sha256(mask))
  assert.match(prepared.preview.sourceHash ?? '', /^$/)
})

test('prepare records unresolved-risk signature; a new unresolved request during confirmation rejects the old grant with zero send, while a fresh acknowledgement can proceed', async t => {
  const dir = await tempDir(t)
  const outcomes = ['reject', 'reject', 'ok', 'ok']
  let sends = 0
  const send = async () => {
    sends++
    const outcome = outcomes.shift()
    if (outcome === 'reject') throw Error('simulated network failure')
    return okResponse(png)
  }
  const store = studio(validKey, dir, send, fakeFiles())
  const first = await store.prepare({ prompt: 'first unknown' })
  await assert.rejects(store.runGrant(first.authorizationId), /unknown/)
  const second = await store.prepare({ prompt: 'prepared while first unknown exists' })
  assert.ok(second.risk.unresolved.includes(first.authorizationId))
  assert.match(second.risk.signature, /^[0-9a-f]{64}$/)
  const third = await store.prepare({ prompt: 'new risk during second confirmation' })
  await assert.rejects(store.runGrant(third.authorizationId), /unknown/)
  assert.equal(sends, 2)
  // second was acknowledged before third became unknown; it must now require a fresh confirmation
  await assert.rejects(store.runGrant(second.authorizationId), /risk-changed/)
  assert.equal(sends, 2)
  const fourth = await store.prepare({ prompt: 'fresh acknowledgement' })
  assert.ok(fourth.risk.unresolved.includes(first.authorizationId))
  assert.ok(fourth.risk.unresolved.includes(third.authorizationId))
  assert.equal((await store.runGrant(fourth.authorizationId)).saved, true)
  assert.equal(sends, 3)
  const requestState = await store.requestState(fourth.authorizationId)
  assert.equal(requestState.request.status, 'saved')
  assert.equal(requestState.item.id, fourth.authorizationId)
})

test('an acknowledged unresolved request that resolves before confirmation does not invalidate the grant', async t => {
  const dir = await tempDir(t)
  let sends = 0
  let failNext = true
  const store = studio(validKey, dir, async () => {
    sends++
    if (failNext) { failNext = false; throw Error('simulated unknown') }
    return okResponse(png)
  }, fakeFiles())
  const unknown = await store.prepare({ prompt: 'becomes resolved' })
  await assert.rejects(store.runGrant(unknown.authorizationId), /unknown/)
  const confirmed = await store.prepare({ prompt: 'was warned about that unknown' })
  assert.ok(confirmed.risk.unresolved.includes(unknown.authorizationId))
  const journalPath = join(dir, '.requests', unknown.authorizationId + '.json')
  const record = JSON.parse(await readFile(journalPath, 'utf8'))
  await writeFile(journalPath, JSON.stringify({ ...record, status: 'failed', error: 'HTTP 429', updatedAt: Date.now() + 1000 }))
  const saved = await store.runGrant(confirmed.authorizationId)
  assert.equal(saved.saved, true)
  assert.equal(sends, 2)
})

test('a valid final PNG with corrupt JSON becomes recoverable using the journal, and retry repairs it with zero upstream sends', async t => {
  const dir = await tempDir(t)
  let sends = 0
  const store = studio(validKey, dir, async () => { sends++; return okResponse(png) }, fakeFiles())
  const row = await store.runGrant((await store.prepare({ prompt: 'seed' })).authorizationId)
  await writeFile(join(dir, row.id + '.json'), '{broken')
  const restarted = studio(validKey, dir, async () => { sends++; throw Error('must not send') }, fakeFiles())
  const state = await restarted.status()
  assert.equal(state.items.length, 0)
  assert.ok(state.issues.some(issue => issue.id === row.id && issue.status === 'invalid_metadata'))
  const recovery = state.recoveries.find(item => item.id === row.id)
  assert.ok(recovery, 'valid final PNG + journal metadata should be recoverable')
  assert.equal(recovery.prompt, 'seed')
  assert.equal(recovery.usage.total_tokens, 30)
  assert.ok(recovery.sources.includes('final'))
  assert.deepEqual(await restarted.recoveryImage(row.id), png)
  const repaired = await restarted.retryLocalSave(row.id)
  assert.equal(repaired.saved, true)
  assert.equal(sends, 1)
  const after = await restarted.status()
  assert.equal(after.items.find(item => item.id === row.id)?.prompt, 'seed')
  assert.equal(after.recoveries.some(item => item.id === row.id), false)
})

test('a corrupt recovery PNG never masks a valid final PNG for download or retry', async t => {
  const dir = await tempDir(t)
  const rowId = id(1)
  await mkdir(join(dir, '.requests'), { recursive: true })
  await mkdir(join(dir, '.recovery'), { recursive: true })
  await writeFile(join(dir, rowId + '.png'), png)
  await writeFile(join(dir, rowId + '.json'), metadata(rowId))
  await writeFile(join(dir, '.requests', rowId + '.json'), journal(rowId, { status: 'save_failed', usage: tokenUsage }))
  await writeFile(join(dir, '.recovery', rowId + '.png'), Buffer.from('not a png'))
  await writeFile(join(dir, '.recovery', rowId + '.json'), metadata(rowId))
  const store = studio(validKey, dir, async () => { throw Error('must not send') }, fakeFiles())
  const state = await store.status()
  assert.equal(state.items.length, 1)
  assert.equal(state.recoveries.length, 0)
  // Force the corrupt recovery case by damaging final metadata only.
  await writeFile(join(dir, rowId + '.json'), '{broken')
  const damaged = await store.status()
  const recovery = damaged.recoveries.find(item => item.id === rowId)
  assert.ok(recovery)
  assert.ok(recovery.sources.includes('final'))
  assert.deepEqual(await store.recoveryImage(rowId), png)
  const repaired = await store.retryLocalSave(rowId)
  assert.equal(repaired.saved, true)
  assert.equal(inspectImage(await readFile(join(dir, rowId + '.png'))).width, 4)
})

test('a valid recovery PNG repairs a corrupt final PNG and recoveryImage selects the intact copy', async t => {
  const dir = await tempDir(t)
  const rowId = id(2)
  await mkdir(join(dir, '.recovery'), { recursive: true })
  await writeFile(join(dir, rowId + '.png'), Buffer.from('damaged final'))
  await writeFile(join(dir, rowId + '.json'), metadata(rowId))
  await writeFile(join(dir, '.recovery', rowId + '.png'), png)
  await writeFile(join(dir, '.recovery', rowId + '.json'), metadata(rowId, { saved: false }))
  const store = studio(validKey, dir, async () => { throw Error('must not send') }, fakeFiles())
  const state = await store.status()
  assert.ok(state.recoveries.some(item => item.id === rowId && item.sources.includes('recovery')))
  assert.deepEqual(await store.recoveryImage(rowId), png)
  assert.equal((await store.retryLocalSave(rowId)).saved, true)
  assert.deepEqual(await readFile(join(dir, rowId + '.png')), png)
  assert.equal((await store.status()).items.find(item => item.id === rowId)?.saved, true)
})

test('retry success remains effectively saved when the journal update fails, and the next status still derives saved/usage from the item', async t => {
  const dir = await tempDir(t)
  const flags = { failMeta: null, failJournal: false }
  const ops = {
    ...storage,
    async writeFile(path, data, options) {
      if (flags.failMeta && path.startsWith(flags.failMeta)) throw Object.assign(Error('disk full'), { code: 'ENOSPC' })
      if (flags.failJournal && path.includes('/.requests/')) throw Object.assign(Error('disk full'), { code: 'ENOSPC' })
      return storage.writeFile(path, data, options)
    }
  }
  let sends = 0
  const store = studio(validKey, dir, async () => { sends++; return okResponse(png) }, fakeFiles(), ops)
  const grant = await store.prepare({ prompt: 'metadata fail then retry' })
  flags.failMeta = join(dir, grant.authorizationId + '.json') + '.tmp-'
  const saved = await store.runGrant(grant.authorizationId)
  assert.equal(saved.saved, false)
  flags.failMeta = null
  flags.failJournal = true
  const repaired = await store.retryLocalSave(grant.authorizationId)
  assert.equal(repaired.saved, true)
  const restarted = studio(validKey, dir, async () => { sends++; throw Error('must not send') }, fakeFiles(), ops)
  const state = await restarted.status()
  const request = state.requests.find(item => item.id === grant.authorizationId)
  assert.equal(request.status, 'saved')
  assert.equal(request.usage?.total_tokens, 30)
  assert.equal(state.items.find(item => item.id === grant.authorizationId)?.usage?.total_tokens, 30)
  assert.equal(sends, 1)
  flags.failJournal = false
  await restarted.status()
  const repairedJournal = JSON.parse(await readFile(join(dir, '.requests', grant.authorizationId + '.json'), 'utf8'))
  assert.equal(repairedJournal.status, 'saved')
})

test('a valid un-renamed PNG/metadata temp file and an orphan PNG without metadata remain downloadable and recoverable', async t => {
  const dir = await tempDir(t)
  const tempId = id(3)
  const orphanId = id(4)
  await mkdir(join(dir, '.requests'), { recursive: true })
  await writeFile(join(dir, tempId + '.png.tmp-11111111-1111-4111-8111-111111111111'), png)
  await writeFile(join(dir, '.requests', tempId + '.json'), journal(tempId, { status: 'in_flight' }))
  await writeFile(join(dir, orphanId + '.png'), png)
  const store = studio(validKey, dir, async () => { throw Error('must not send') }, fakeFiles())
  const state = await store.status()
  for (const rowId of [tempId, orphanId]) {
    const recovery = state.recoveries.find(item => item.id === rowId)
    assert.ok(recovery, `missing recovery for ${rowId}`)
    assert.deepEqual(await store.recoveryImage(rowId), png)
    const repaired = await store.retryLocalSave(rowId)
    assert.equal(repaired.saved, true)
    assert.equal((await store.status()).items.some(item => item.id === rowId), true)
  }
  assert.ok(state.recoveries.find(item => item.id === tempId).sources.includes('temp-final'))
  assert.ok(state.recoveries.find(item => item.id === orphanId).sources.includes('final'))
  assert.equal(state.recoveries.find(item => item.id === orphanId).metadataMissing, true)
})

test('a save_failed request whose generated bytes are gone is reported as lost, not as a normal failure or silent success', async t => {
  const dir = await tempDir(t)
  const rowId = id(5)
  await mkdir(join(dir, '.requests'), { recursive: true })
  await writeFile(join(dir, '.requests', rowId + '.json'), journal(rowId, {
    status: 'save_failed', error: 'save', usage: tokenUsage, mode: 'generate'
  }))
  const store = studio(validKey, dir, async () => { throw Error('must not send') }, fakeFiles())
  const state = await store.status()
  const request = state.requests.find(item => item.id === rowId)
  assert.equal(request.status, 'save_failed')
  assert.equal(request.loss, true)
  assert.equal(request.recoveryAvailable, false)
  assert.equal(state.recoveries.length, 0)
})

test('one status scan reads and inspects each complete PNG once, not once per gallery/recovery pass', async t => {
  const dir = await tempDir(t)
  const count = 12
  for (let i = 1; i <= count; i++) {
    const rowId = id(20 + i)
    await writeFile(join(dir, rowId + '.png'), png)
    await writeFile(join(dir, rowId + '.json'), metadata(rowId))
  }
  let reads = 0
  let inspections = 0
  const ops = { ...storage, async readFile(...args) { reads++; return storage.readFile(...args) } }
  const inspect = buffer => { inspections++; return inspectImage(buffer) }
  const store = studio(validKey, dir, async () => { throw Error('must not send') }, fakeFiles(), ops, Date.now, inspect)
  const state = await store.status()
  assert.equal(state.items.length, count)
  assert.equal(inspections, count)
  assert.equal(reads, count * 2)
})

test('a Trash call whose reply is lost after the system moved the directory is reported uncertain, not failed or rolled back', async t => {
  const dir = await tempDir(t)
  const files = {
    capabilities: { trash: true, reveal: true },
    async trashOne(path) {
      await rm(path, { recursive: true, force: true })
      throw Error('simulated lost Trash reply')
    },
    async reveal() {}
  }
  const store = studio(validKey, dir, async () => okResponse(png), files)
  const row = await store.runGrant((await store.prepare({ prompt: 'uncertain trash' })).authorizationId)
  const result = await store.manage('trash', { ids: [row.id], confirmed: true })
  assert.equal(result.count, 0)
  assert.equal(result.results[0].status, 'uncertain')
  assert.equal(result.results[0].error, 'trash-response')
  const after = await store.status()
  assert.equal(after.items.some(item => item.id === row.id), false)
  assert.equal(after.recoveries.length, 0)
})

test('finished-log cleanup removes only saved-with-item, failed and cancelled records; unresolved evidence and gallery works remain', async t => {
  const dir = await tempDir(t)
  await mkdir(join(dir, '.requests'), { recursive: true })
  let sends = 0
  const store = studio(validKey, dir, async () => { sends++; return okResponse(png) }, fakeFiles())
  const saved = await store.runGrant((await store.prepare({ prompt: 'keep work' })).authorizationId)
  const failedId = id(30)
  const cancelledId = id(31)
  const unknownId = id(32)
  await writeFile(join(dir, '.requests', failedId + '.json'), journal(failedId, { status: 'failed', error: 'HTTP 400' }))
  await writeFile(join(dir, '.requests', cancelledId + '.json'), journal(cancelledId, { status: 'cancelled', error: 'expired' }))
  await writeFile(join(dir, '.requests', unknownId + '.json'), journal(unknownId, { status: 'unknown', error: 'unknown' }))
  const result = await store.purgeLocal()
  assert.equal(result.count, 3)
  assert.equal(result.results.find(item => item.id === unknownId).status, 'kept')
  assert.equal((await readFile(join(dir, saved.id + '.png'))).equals(png), true)
  await assert.rejects(readFile(join(dir, '.requests', saved.id + '.json')), /ENOENT/)
  await assert.rejects(readFile(join(dir, '.requests', failedId + '.json')), /ENOENT/)
  await assert.rejects(readFile(join(dir, '.requests', cancelledId + '.json')), /ENOENT/)
  assert.equal((await readFile(join(dir, '.requests', unknownId + '.json'))).length > 0, true)
  const state = await store.status()
  assert.equal(state.items.some(item => item.id === saved.id), true)
  assert.ok(state.requests.some(item => item.id === unknownId && item.status === 'unknown'))
  assert.equal(sends, 1)
})

test('HTTP 400/401/403/429 are definitive failures; 408/500/503, empty, malformed JSON and interrupted response bodies are unknown with the original request id', async t => {
  const dir = await tempDir(t)
  const outcomes = [
    [400, 'failed'], [401, 'failed'], [403, 'failed'], [429, 'failed'],
    [408, 'unknown'], [500, 'unknown'], [503, 'unknown'],
    ['empty', 'unknown'], ['bad-json', 'unknown'], ['body-interrupt', 'unknown']
  ]
  let sends = 0
  const send = async () => {
    sends++
    const outcome = outcomes[sends - 1][0]
    if (typeof outcome === 'number') return new Response(JSON.stringify({ error: 'simulated' }), { status: outcome, headers: { 'Content-Type': 'application/json' } })
    if (outcome === 'empty') return new Response('', { status: 200 })
    if (outcome === 'bad-json') return new Response('{"data":', { status: 200 })
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{"data":[{'))
        controller.error(new Error('simulated response body interruption'))
      }
    })
    return new Response(stream, { status: 200 })
  }
  const store = studio(validKey, dir, send, fakeFiles())
  for (const [outcome, expected] of outcomes) {
    const grant = await store.prepare({ prompt: 'outcome ' + outcome })
    let failure
    try {
      await store.runGrant(grant.authorizationId)
      assert.fail('runGrant unexpectedly resolved for ' + outcome)
    } catch (error) {
      failure = error
    }
    assert.equal(failure.requestId, grant.authorizationId)
    assert.match(failure.message, typeof outcome === 'number' ? /^HTTP \d+$/ : /unknown/)
    const state = await store.status()
    const record = state.requests.find(item => item.id === grant.authorizationId)
    assert.equal(record.status, expected, String(outcome))
    assert.equal(record.id, grant.authorizationId)
    if (expected === 'failed') assert.equal(record.error, 'HTTP ' + outcome)
    else assert.ok(['unknown', 'response', 'HTTP ' + outcome].includes(record.error), String(record.error))
    assert.equal(record.loss, false)
  }
  assert.equal(sends, outcomes.length)
})

test('a preview read during a Trash transaction waits for the lock and cannot resurrect staged files', async t => {
  const dir = await tempDir(t)
  const entered = deferred()
  const release = deferred()
  const files = {
    capabilities: { trash: true, reveal: true },
    async trashOne(path) {
      entered.resolve()
      await release.promise
      await rm(path, { recursive: true, force: true })
    },
    async reveal() {}
  }
  const store = studio(validKey, dir, async () => okResponse(png), files)
  const row = await store.runGrant((await store.prepare({ prompt: 'trash lock' })).authorizationId)
  const trashing = store.manage('trash', { ids: [row.id], confirmed: true })
  await entered.promise
  const reading = store.png(row.id, row.imageHash)
  const raced = await Promise.race([
    reading.then(() => 'resolved', () => 'rejected'),
    sleep(80).then(() => 'pending')
  ])
  assert.equal(raced, 'pending')
  release.resolve()
  const result = await trashing
  assert.equal(result.results[0].status, 'trashed')
  await assert.rejects(reading)
  await assert.rejects(readFile(join(dir, row.id + '.png')), /ENOENT/)
  await assert.rejects(readFile(join(dir, row.id + '.json')), /ENOENT/)
})

test('finished-log cleanup reports failure instead of false success when unlinking the journal fails', async t => {
  const dir = await tempDir(t)
  const flags = { fail: false }
  const ops = {
    ...storage,
    async unlink(path, ...args) {
      if (flags.fail && path.includes('/.requests/')) throw Object.assign(Error('denied'), { code: 'EACCES' })
      return storage.unlink(path, ...args)
    }
  }
  const store = studio(validKey, dir, async () => okResponse(png), fakeFiles(), ops)
  const row = await store.runGrant((await store.prepare({ prompt: 'purge failure' })).authorizationId)
  flags.fail = true
  const result = await store.purgeLocal()
  assert.equal(result.count, 0)
  assert.ok(['failed', 'partial'].includes(result.results.find(item => item.id === row.id).status))
  assert.ok((await readFile(join(dir, '.requests', row.id + '.json'))).length > 0)
})

test('Trash outcome is persisted for later cleanup, uncertain evidence is kept, and a later newer journal temp wins over canonical', async t => {
  const dir = await tempDir(t)
  const trashFiles = {
    capabilities: { trash: true, reveal: true },
    async trashOne(path) { await rm(path, { recursive: true, force: true }) },
    async reveal() {}
  }
  const store = studio(validKey, dir, async () => okResponse(png), trashFiles)
  const row = await store.runGrant((await store.prepare({ prompt: 'completed then trashed' })).authorizationId)
  assert.equal((await store.manage('trash', { ids: [row.id], confirmed: true })).count, 1)
  let state = await store.status()
  assert.equal(state.requests.find(item => item.id === row.id).trash, 'trashed')
  assert.equal(state.requests.find(item => item.id === row.id).loss, false)
  assert.equal((await store.purgeLocal()).count, 1)
  await assert.rejects(readFile(join(dir, '.requests', row.id + '.json')), /ENOENT/)

  const uncertainId = id(40)
  await mkdir(join(dir, '.requests'), { recursive: true })
  await writeFile(join(dir, uncertainId + '.json'), journal(uncertainId, { status: 'in_flight', updatedAt: 100 }))
  const uncertainFiles = {
    capabilities: { trash: true, reveal: true },
    async trashOne(path) { await rm(path, { recursive: true, force: true }); throw Error('lost reply') },
    async reveal() {}
  }
  const second = studio(validKey, dir, async () => okResponse(png), uncertainFiles)
  const secondRow = await second.runGrant((await second.prepare({ prompt: 'uncertain persisted' })).authorizationId)
  const uncertain = await second.manage('trash', { ids: [secondRow.id], confirmed: true })
  assert.equal(uncertain.results[0].status, 'uncertain')
  state = await second.status()
  const record = state.requests.find(item => item.id === secondRow.id)
  assert.equal(record.trash, 'uncertain')
  assert.equal(record.loss, false)
  assert.equal((await second.purgeLocal()).results.find(item => item.id === secondRow.id).status, 'kept')

  const journalId = id(41)
  await writeFile(join(dir, '.requests', journalId + '.json'), journal(journalId, { status: 'in_flight', updatedAt: 100 }))
  await writeFile(join(dir, '.requests', journalId + '.json.tmp-11111111-1111-4111-8111-111111111111'), journal(journalId, { status: 'cancelled', error: 'expired', updatedAt: 200 }))
  const finalState = await store.status()
  assert.equal(finalState.requests.find(item => item.id === journalId).status, 'cancelled')
  assert.equal(finalState.requests.find(item => item.id === journalId).error, 'expired')
})
