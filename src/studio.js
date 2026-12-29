import {
  mkdir, readFile, readdir, writeFile, lstat, realpath, unlink, chmod, rename, rmdir
} from 'node:fs/promises'
import { constants } from 'node:fs'
import { join } from 'node:path'
import { randomUUID, createHash } from 'node:crypto'
import {
  inspectImage, validateMask, decodeImageDataUrl, ImageValidationError,
  MAX_IMAGE_BYTES
} from './image.js'
import { providers } from './providers.js'
import { platformFiles } from './platform.js'

export { platformFiles } from './platform.js'

export const ROUTE = '/dsh-gpt-image-studio'
export { KEY_REF } from './providers.js'
export const TOOL_NAME = 'gpt_image_studio_26'
export const MAX_PROMPT = 32000
export const MAX_BODY_BYTES = 48000000
export const GRANT_TTL_MS = 5 * 60 * 1000
export const MAX_GRANTS = 20
export const CHOICES = Object.freeze({
  model: Object.freeze(['gpt-image-2.6-sunburst', 'gpt-image-2.6-flare']),
  quality: Object.freeze(['high', 'medium', 'low', 'auto']),
  complexity: Object.freeze(['high', 'medium', 'low']),
  size: Object.freeze(['auto', '1024x1024', '1536x1024', '1024x1536', '2048x2048'])
})


const VALID_ID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/
const SAFE_READ = { flag: constants.O_RDONLY | constants.O_NOFOLLOW }
const INPUT_KEYS = ['prompt', 'model', 'quality', 'complexity', 'size', 'source', 'reference', 'mask']
const INPUT_KEYS_V3 = [...INPUT_KEYS, 'sourceHash']
const UNRESOLVED = new Set(['in_flight', 'unknown'])
const HASH = /^[0-9a-f]{64}$/

const defaultStorage = { mkdir, readFile, readdir, writeFile, lstat, realpath, unlink, chmod, rename, rmdir }

export class StudioError extends Error {
  constructor(code, requestId) {
    super(code)
    this.code = code
    if (requestId) this.requestId = requestId
  }
}

export const isId = value => typeof value === 'string' && VALID_ID.test(value)
export function check(value, reason = 'invalid') {
  if (!value) throw new StudioError(reason)
}

export function errorCode(error) {
  if (error instanceof StudioError) return error.message
  if (error instanceof ImageValidationError) return 'invalid'
  return 'local'
}

export function usageOf(raw) {
  const usage = {}
  for (const key of ['input_tokens', 'output_tokens', 'total_tokens']) {
    if (Number.isSafeInteger(raw?.[key]) && raw[key] >= 0) usage[key] = raw[key]
  }
  return Object.keys(usage).length ? usage : null
}

function publicRow(raw, saved = true) {
  if (!raw || !isId(raw.id) || !Number.isFinite(raw.time) || typeof raw.prompt !== 'string') return null
  const row = { id: raw.id, time: raw.time, saved, prompt: raw.prompt }
  for (const key of ['model', 'quality', 'complexity', 'size', 'output_format']) {
    if (typeof raw[key] === 'string') row[key] = raw[key]
  }
  for (const key of ['actual_width', 'actual_height']) {
    if (Number.isSafeInteger(raw[key]) && raw[key] > 0) row[key] = raw[key]
  }
  row.source = isId(raw.source) ? raw.source : null
  row.usage = usageOf(raw.usage)
  return row
}

/** Tool results omit prompt/source text that already belongs in the conversation. */
export function toolResult(row) {
  const result = {
    id: row.id, time: row.time, saved: row.saved, model: row.model,
    quality: row.quality, complexity: row.complexity, size: row.size,
    output_format: row.output_format, usage: row.usage
  }
  if (row.actual_width && row.actual_height) {
    result.actual_width = row.actual_width
    result.actual_height = row.actual_height
    const [wantedWidth, wantedHeight] = typeof row.size === 'string' && row.size.includes('x')
      ? row.size.split('x').map(Number) : [null, null]
    if (wantedWidth && wantedHeight) {
      result.size_mismatch = wantedWidth !== row.actual_width || wantedHeight !== row.actual_height
    }
  }
  if (!row.saved) {
    result.recoveryId = row.recoveryId ?? row.id
    result.saveError = row.saveError
    if (row.ephemeral) result.ephemeral = true
  }
  return result
}

function publicIssue(entry) {
  const issue = { id: entry.id, status: entry.status }
  if (entry.metadataUnreadable) issue.metadataUnreadable = true
  if (entry.row) {
    const { id, time, prompt, model, size } = entry.row
    Object.assign(issue, { time, prompt, model, size })
  }
  return issue
}

function publicRequest(record) {
  const result = {
    id: record.id, time: record.time, status: record.status,
    operation: record.mode ?? (record.source ? 'edit' : 'generate'),
    model: record.fields?.model ?? null, size: record.fields?.size ?? null,
    error: record.error ?? null, usage: usageOf(record.usage),
    actual_width: Number.isSafeInteger(record.actual_width) ? record.actual_width : null,
    actual_height: Number.isSafeInteger(record.actual_height) ? record.actual_height : null,
    trash: record.trash ?? null,
    recoveryAvailable: record.__recoveryAvailable === true,
    imageAvailable: record.__imageAvailable === true,
    loss: record.__loss === true
  }
  return result
}

const sha256 = buffer => createHash('sha256').update(buffer).digest('hex')
const emptyToUndefined = value => value === '' ? undefined : value

export function studio(credentials, dir, send = fetch, files = platformFiles(), ops = defaultStorage, now = Date.now, inspect = inspectImage) {
  let root = dir
  let lock = Promise.resolve()
  let activeRequestId = null
  const grants = new Map()
  const salvage = new Map()

  function serial(fn) {
    const next = lock.then(fn, fn)
    lock = next.then(() => {}, () => {})
    return next
  }

  async function prepareRoot() {
    await ops.mkdir(dir, { recursive: true, mode: 0o700 })
    root = await ops.realpath(dir)
    if (process.platform !== 'win32') await ops.chmod(root, 0o700)
    for (const name of ['.recovery', '.requests', '.trash-staging']) {
      const path = join(root, name)
      await ops.mkdir(path, { recursive: true, mode: 0o700 })
      if (process.platform !== 'win32') await ops.chmod(path, 0o700)
    }
    await recoverStaging()
  }

  async function recoverStaging() {
    const stagingRoot = join(root, '.trash-staging')
    for (const name of await ops.readdir(stagingRoot)) {
      if (!isId(name)) continue
      const staging = join(stagingRoot, name)
      const stat = await pathStat(staging)
      if (!stat?.isDirectory()) continue
      for (const extension of ['.png', '.json']) {
        const staged = join(staging, name + extension)
        const stagedStat = await pathStat(staged)
        if (!stagedStat?.isFile()) continue
        const final = join(root, name + extension)
        if (!(await pathStat(final))) await ops.rename(staged, final).catch(() => {})
      }
      await ops.rmdir(staging).catch(() => {})
    }
  }

  const safeRead = path => ops.readFile(path, SAFE_READ)
  const finalPng = id => join(root, id + '.png')
  const finalMeta = id => join(root, id + '.json')
  const recoveryPng = id => join(root, '.recovery', id + '.png')
  const recoveryMeta = id => join(root, '.recovery', id + '.json')
  const requestFile = id => join(root, '.requests', id + '.json')

  async function pathStat(path) {
    try {
      return await ops.lstat(path)
    } catch (error) {
      if (error?.code === 'ENOENT') return null
      throw error
    }
  }

  async function writeAtomic(path, data, mode = 0o600) {
    const temp = `${path}.tmp-${randomUUID()}`
    try {
      await ops.writeFile(temp, data, { mode, flag: 'wx' })
      await ops.rename(temp, path)
    } catch (error) {
      await ops.unlink(temp).catch(() => {})
      throw error
    }
  }

  async function removeIfPresent(path) {
    await ops.unlink(path).catch(() => {})
  }

  async function unlinkStrict(path) {
    try {
      await ops.unlink(path)
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error
    }
  }

  async function readFinal(id, extension) {
    check(isId(id))
    return safeRead(join(root, id + extension))
  }

  const services = providers({
    check, credentials, send,
    read: () => safeRead(join(root, '.providers.json')),
    write: value => writeAtomic(join(root, '.providers.json'), value)
  })
  const providerAction = (action, args, signal) => serial(async () => {
    await prepareRoot()
    check(!activeRequestId, 'busy')
    if (action === 'probe') return services.probe(args?.revision, signal)
    return services.update(args)
  })

  async function ensureProvider(snapshot) {
    const live = await services.current()
    check(live.revision === snapshot.provider.revision && live.base === snapshot.provider.base &&
      live.id === snapshot.provider.id && live.model === snapshot.provider.model, 'provider-changed')
  }

  function validateInput(args) {
    check(args && typeof args === 'object' && !Array.isArray(args))
    for (const key of Object.keys(args)) check(INPUT_KEYS_V3.includes(key))
    check(typeof args.prompt === 'string' && args.prompt.trim() && args.prompt.length <= MAX_PROMPT)
    const fields = { prompt: args.prompt.trim(), output_format: 'png' }
    for (const [key, values] of Object.entries(CHOICES)) {
      fields[key] = args[key] ?? values[0]
      check(values.includes(fields[key]))
    }
    const source = emptyToUndefined(args.source)
    const reference = emptyToUndefined(args.reference)
    const mask = emptyToUndefined(args.mask)
    const sourceHash = emptyToUndefined(args.sourceHash)
    check(sourceHash === undefined || (source !== undefined && HASH.test(sourceHash)))
    return { fields, source, reference, mask, sourceHash }
  }

  async function buildSnapshot(args, revision) {
    const provider = await services.current()
    check(revision === undefined || provider.revision === revision, 'provider-changed')
    const { fields, source, reference, mask, sourceHash: expectedSourceHash } = validateInput(args)
    if (provider.model) {
      fields.model = provider.model
      // DSH's official complexity option is not part of the compatible API.
      delete fields.complexity
    }
    check(source === undefined || isId(source))
    const edit = source !== undefined || reference !== undefined
    check(edit || mask === undefined)

    let sourceFingerprint
    let firstInfo
    let sourceBuffer
    let referenceBlob
    let maskBlob
    let referenceInfo
    let referenceHash
    let maskHash
    if (source !== undefined) {
      try {
        sourceBuffer = await readFinal(source, '.png')
        firstInfo = inspect(sourceBuffer)
      } catch {
        throw new StudioError('invalid-source')
      }
      check(firstInfo.format === 'png', 'invalid-source')
      sourceFingerprint = sha256(sourceBuffer)
      if (expectedSourceHash !== undefined && sourceFingerprint !== expectedSourceHash) throw new StudioError('stale')
    }
    if (reference !== undefined) {
      let decoded
      try {
        decoded = decodeImageDataUrl(reference)
        const info = inspect(decoded.buffer)
        if (info.format !== decoded.format) throw new Error('image-type')
        referenceBlob = new Blob([decoded.buffer], { type: info.mime })
        referenceInfo = info
        referenceHash = sha256(decoded.buffer)
        if (!firstInfo) firstInfo = info
      } catch {
        throw new StudioError('invalid')
      }
      if (source === undefined) firstInfo = referenceInfo
    }
    if (mask !== undefined) {
      check(firstInfo, 'invalid')
      check(firstInfo.format === 'png', 'mask-base')
      try {
        const decoded = decodeImageDataUrl(mask)
        validateMask(decoded.buffer, firstInfo)
        maskBlob = new Blob([decoded.buffer], { type: 'image/png' })
        maskHash = sha256(decoded.buffer)
      } catch {
        throw new StudioError('invalid-mask')
      }
    }

    let body
    if (edit) {
      body = new FormData()
      for (const [key, value] of Object.entries(fields)) body.set(key, value)
      if (source !== undefined) body.append(provider.model ? 'image' : 'image[]', new Blob([sourceBuffer], { type: 'image/png' }), 'source.png')
      if (referenceBlob) body.append(provider.model ? 'image' : 'image[]', referenceBlob, referenceBlob.type === 'image/jpeg' ? 'reference.jpeg' : referenceBlob.type === 'image/webp' ? 'reference.webp' : 'reference.png')
      if (maskBlob) body.set('mask', maskBlob, 'mask.png')
    } else {
      body = JSON.stringify(fields)
    }
    const preview = {
      provider: { name: provider.name, base: provider.base, custom: !!provider.model },
      mode: mask !== undefined ? 'mask-edit' : edit ? 'edit' : 'generate',
      prompt: fields.prompt, model: fields.model, quality: fields.quality,
      complexity: fields.complexity, size: fields.size, output_format: fields.output_format,
      sourceId: source ?? null, hasReference: reference !== undefined,
      hasMask: mask !== undefined, width: firstInfo?.width ?? null, height: firstInfo?.height ?? null,
      sourceHash: sourceFingerprint ?? null, referenceHash: referenceHash ?? null,
      maskHash: maskHash ?? null
    }
    return {
      snapshot: {
        provider, fields, edit, body, sourceId: source ?? null, sourceFingerprint,
        referenceHash: referenceHash ?? null, maskHash: maskHash ?? null
      },
      preview
    }
  }

  function pruneExpired(current = now()) {
    for (const [id, grant] of grants) if (grant.expiresAt <= current) grants.delete(id)
  }

  function makeRoom() {
    while (grants.size >= MAX_GRANTS) grants.delete(grants.keys().next().value)
  }

  function riskOf(state) {
    const unresolved = state.requests.filter(request => UNRESOLVED.has(request.status))
      .map(request => `${request.id}:${request.status}`).sort()
    const unreadable = state.journalIssues?.map(issue => issue.id) ?? state.unreadableJournals ?? []
    for (const id of unreadable) unresolved.push(`${id}:unreadable-journal`)
    unresolved.sort()
    return {
      unresolved: [...new Set(unresolved.map(value => value.split(':')[0]))],
      unreadable: [...unreadable],
      signature: sha256(Buffer.from(unresolved.join('\n')))
    }
  }

  function riskGrew(approvedRisk, currentRisk) {
    if (!approvedRisk || !Array.isArray(approvedRisk.unresolved)) return true
    const acknowledged = new Set(approvedRisk.unresolved)
    return currentRisk.unresolved.some(id => !acknowledged.has(id))
  }

  /**
   * Capture immutable, validated request bytes for a specific pending approval
   * without inserting a consumable grant. The host keeps this object on the
   * exact exec; installCaptured() registers it only if approval allows.
   */
  const capture = (args, { requireCredential = false } = {}) => serial(async () => {
    await prepareRoot()
    const risk = riskOf(await statusInternal())
    const built = await buildSnapshot(args)
    if (requireCredential) {
      const state = await services.credentialState(built.snapshot.provider)
      check(state.configured, state.credentialError || 'credential')
    }
    return { ...built, capturedAt: now(), risk }
  })

  const describe = async args => (await capture(args)).preview

  const installCaptured = captured => serial(async () => {
    pruneExpired()
    check(captured?.snapshot?.body && captured.preview && Number.isFinite(captured.capturedAt), 'invalid')
    await ensureProvider(captured.snapshot)
    const expiresAt = captured.capturedAt + GRANT_TTL_MS
    check(expiresAt > now(), 'expired')
    check(activeRequestId === null, 'busy')
    check(!riskGrew(captured.risk, riskOf(await statusInternal())), 'risk-changed')
    makeRoom()
    const id = randomUUID()
    grants.set(id, {
      id, createdAt: captured.capturedAt, expiresAt,
      snapshot: captured.snapshot, preview: captured.preview, risk: captured.risk
    })
    return { authorizationId: id, expiresAt, preview: captured.preview, risk: captured.risk }
  })

  const prepare = (args, revision) => serial(async () => {
    await prepareRoot()
    pruneExpired()
    check(activeRequestId === null, 'busy')
    const risk = riskOf(await statusInternal())
    const { snapshot, preview } = await buildSnapshot(args, revision)
    makeRoom()
    const id = randomUUID()
    const createdAt = now()
    const expiresAt = createdAt + GRANT_TTL_MS
    grants.set(id, { id, createdAt, expiresAt, snapshot, preview, risk })
    return { authorizationId: id, expiresAt, preview, risk }
  })

  const cancelGrant = id => serial(async () => {
    if (isId(id)) grants.delete(id)
    return { cancelled: true }
  })

  async function listNames(path) {
    try {
      return await ops.readdir(path)
    } catch (error) {
      if (error?.code === 'ENOENT') return []
      throw error
    }
  }

  function journalFileNames(names, id) {
    const result = []
    if (names.includes(id + '.json')) result.push(id + '.json')
    for (const name of names) {
      if (name.startsWith(id + '.json.tmp-')) result.push(name)
    }
    return result
  }

  async function readJournalState(id, names) {
    if (!isId(id)) return { record: null, unreadable: false }
    let best = null
    let bestStamp = -Infinity
    let failed = false
    for (const name of journalFileNames(names, id)) {
      let text
      try {
        text = await safeRead(join(root, '.requests', name))
      } catch (error) {
        if (error?.code !== 'ENOENT') failed = true
        continue
      }
      try {
        const record = JSON.parse(text.toString('utf8'))
        if (record?.id === id && typeof record.status === 'string' && record.fields) {
          const stamp = Number(record.updatedAt ?? record.startedAt ?? record.time ?? 0)
          if (!best || stamp > bestStamp) { best = record; bestStamp = stamp }
        } else failed = true
      } catch { failed = true }
    }
    return { record: best, unreadable: failed && !best }
  }

  async function readJournalFrom(id, names) {
    return (await readJournalState(id, names)).record
  }

  async function readJournal(id) {
    if (!isId(id)) return null
    return readJournalFrom(id, await listNames(join(root, '.requests')))
  }

  async function writeJournal(record) {
    await writeAtomic(requestFile(record.id), JSON.stringify(record), 0o600)
  }

  async function updateJournal(id, patch) {
    const old = await readJournal(id)
    if (!old) return null
    const record = { ...old, ...patch, updatedAt: Date.now() }
    await writeJournal(record)
    return record
  }

  async function finishRequest(id, status, extra = {}) {
    await serial(async () => {
      if (activeRequestId === id) activeRequestId = null
      await updateJournal(id, { status, ...extra }).catch(() => {})
    })
  }

  async function runGrant(id, { signal } = {}) {
    let grant
    let key
    let initial
    try {
      initial = await serial(async () => {
        await prepareRoot()
        pruneExpired()
        grant = grants.get(id)
        check(grant, 'expired')
        check(activeRequestId === null, 'busy')
        await ensureProvider(grant.snapshot)
        const currentRisk = riskOf(await statusInternal())
        check(!riskGrew(grant.risk, currentRisk), 'risk-changed')
        if (grant.snapshot.sourceId) {
          let currentHash
          try {
            currentHash = sha256(await readFinal(grant.snapshot.sourceId, '.png'))
          } catch {
            currentHash = null
          }
          if (currentHash !== grant.snapshot.sourceFingerprint) throw new StudioError('stale')
        }
        try {
          key = await services.key(grant.snapshot.provider)
        } catch {
          grants.delete(id)
          throw new StudioError('credential')
        }
        if (now() >= grant.expiresAt) {
          grants.delete(id)
          throw new StudioError('expired')
        }
        if (signal?.aborted) {
          grants.delete(id)
          throw new StudioError('cancelled')
        }
        grants.delete(id)
        const startedAt = now()
        const record = {
          id, time: grant.createdAt, startedAt, status: 'in_flight',
          mode: grant.preview.mode, fields: grant.snapshot.fields, source: grant.snapshot.sourceId,
          usage: null
        }
        activeRequestId = id
        try {
          await writeJournal(record)
        } catch {
          activeRequestId = null
          throw new StudioError('journal')
        }
        // Credential lookup and the journal write are asynchronous. A grant
        // that expired or was cancelled during them must not reach upstream.
        if (now() >= grant.expiresAt || signal?.aborted) {
          const code = now() >= grant.expiresAt ? 'expired' : 'cancelled'
          await updateJournal(id, { status: 'cancelled', error: code }).catch(() => {})
          activeRequestId = null
          throw new StudioError(code)
        }
        return record
      })
    } catch (error) {
      if (error instanceof StudioError && ['expired', 'stale', 'credential', 'cancelled', 'risk-changed', 'provider-changed'].includes(error.message)) {
        await serial(async () => { grants.delete(id) })
      }
      throw error
    }

    let res
    try {
      res = await send(grant.snapshot.provider.base + '/images/' + (grant.snapshot.edit ? 'edits' : 'generations'), {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + key, ...(grant.snapshot.edit ? {} : { 'Content-Type': 'application/json' }) },
        body: grant.snapshot.body,
        redirect: 'error',
        signal: AbortSignal.any([AbortSignal.timeout(600000), ...(signal ? [signal] : [])])
      })
    } catch {
      await finishRequest(id, 'unknown', { error: 'unknown' })
      throw new StudioError('unknown', id)
    }

    if (!res.ok) {
      const ambiguous = res.status >= 500 || res.status === 408
      await finishRequest(id, ambiguous ? 'unknown' : 'failed', { error: 'HTTP ' + res.status })
      throw new StudioError('HTTP ' + res.status, id)
    }

    let result
    try {
      result = await res.json()
      check(Array.isArray(result?.data) && result.data.length === 1)
      const encoded = result.data[0]?.b64_json
      check(typeof encoded === 'string' && encoded.length < 134217728)
      const bytes = Buffer.from(encoded, 'base64')
      const info = inspect(bytes)
      check(info.format === 'png')
      const row = publicRow({
        id, time: Date.now(), ...initial.fields, source: initial.source ?? null,
        usage: usageOf(result.usage), saved: true,
        actual_width: info.width, actual_height: info.height
      })
      check(row)
      row.imageHash = sha256(bytes)
      const savedRow = await serial(async () => {
        const value = await persistGenerated(row, bytes)
        await updateJournal(id, {
          status: value.saved ? 'saved' : 'save_failed',
          usage: row.usage, error: value.saved ? null : 'save', recovery: !value.saved,
          actual_width: row.actual_width, actual_height: row.actual_height,
          imageHash: row.imageHash
        }).catch(() => {})
        if (activeRequestId === id) activeRequestId = null
        return value
      })
      return savedRow
    } catch (error) {
      await finishRequest(id, 'unknown', { error: 'response' })
      throw new StudioError('unknown', id)
    } finally {
      await serial(async () => { if (activeRequestId === id) activeRequestId = null })
    }
  }

  async function persistGenerated(row, bytes) {
    const meta = JSON.stringify(row)
    let recoverySaved = false
    try {
      await writeAtomic(recoveryPng(row.id), bytes)
      await writeAtomic(recoveryMeta(row.id), meta)
      recoverySaved = true
    } catch {
      recoverySaved = false
    }
    if (recoverySaved) {
      try {
        await writeAtomic(finalPng(row.id), bytes)
        await writeAtomic(finalMeta(row.id), meta)
        await removeIfPresent(recoveryPng(row.id))
        await removeIfPresent(recoveryMeta(row.id))
        return { ...row, saved: true }
      } catch {
        return { ...row, saved: false, recoveryId: row.id, saveError: 'save' }
      }
    }
    // Recovery writes failed too. Try the final pair directly and never unlink
    // bytes that reached the final image path.
    try {
      await writeAtomic(finalPng(row.id), bytes)
      await writeAtomic(finalMeta(row.id), meta)
      await removeIfPresent(recoveryPng(row.id))
      await removeIfPresent(recoveryMeta(row.id))
      return { ...row, saved: true }
    } catch {
      salvage.set(row.id, { bytes, row })
      return { ...row, saved: false, recoveryId: row.id, saveError: 'save', ephemeral: true }
    }
  }

  async function readJsonState(path) {
    let text
    try {
      text = await safeRead(path)
    } catch (error) {
      return { state: error?.code === 'ENOENT' ? 'missing' : 'unreadable', value: null }
    }
    try {
      const value = JSON.parse(text.toString('utf8'))
      if (!value || typeof value !== 'object' || Array.isArray(value)) return { state: 'invalid', value: null }
      return { state: 'ok', value }
    } catch {
      return { state: 'invalid', value: null }
    }
  }

  async function readJsonValue(path) {
    return (await readJsonState(path)).value
  }

  function idFromArtifactName(name) {
    const match = /^([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})\.(?:png|json)(?:\.tmp-.*)?$/i.exec(name)
    return match && isId(match[1]) ? match[1] : null
  }

  function artifactsFor(id, rootNames, recoveryNames, requestNames) {
    const files = {
      finalPng: null, finalMeta: null, tempPng: [], tempMeta: [],
      recoveryPng: null, recoveryMeta: null, recoveryTempPng: [], recoveryTempMeta: [],
      journal: null, journalTemps: []
    }
    for (const name of rootNames) {
      if (name === id + '.png') files.finalPng = join(root, name)
      else if (name === id + '.json') files.finalMeta = join(root, name)
      else if (name.startsWith(id + '.png.tmp-')) files.tempPng.push(join(root, name))
      else if (name.startsWith(id + '.json.tmp-')) files.tempMeta.push(join(root, name))
    }
    for (const name of recoveryNames) {
      if (name === id + '.png') files.recoveryPng = join(root, '.recovery', name)
      else if (name === id + '.json') files.recoveryMeta = join(root, '.recovery', name)
      else if (name.startsWith(id + '.png.tmp-')) files.recoveryTempPng.push(join(root, '.recovery', name))
      else if (name.startsWith(id + '.json.tmp-')) files.recoveryTempMeta.push(join(root, '.recovery', name))
    }
    for (const name of requestNames) {
      if (name === id + '.json') files.journal = join(root, '.requests', name)
      else if (name.startsWith(id + '.json.tmp-')) files.journalTemps.push(join(root, '.requests', name))
    }
    return files
  }

  async function listContext() {
    const recoveryDir = join(root, '.recovery')
    const requestDir = join(root, '.requests')
    const [rootNames, recoveryNames, requestNames] = await Promise.all([
      listNames(root), listNames(recoveryDir), listNames(requestDir)
    ])
    return { rootNames, recoveryNames, requestNames }
  }

  function collectIds(ctx, includeRequests = true, includeSalvage = true) {
    const ids = new Set(includeSalvage ? salvage.keys() : [])
    const groups = includeRequests ? [ctx.rootNames, ctx.recoveryNames, ctx.requestNames] : [ctx.rootNames, ctx.recoveryNames]
    for (const names of groups) {
      for (const name of names) {
        const id = idFromArtifactName(name)
        if (id) ids.add(id)
      }
    }
    return [...ids].sort()
  }

  async function inspectAt(path, stat) {
    try {
      if (!stat) stat = await pathStat(path)
      if (!stat) return { ok: false, missing: true }
      if (!stat.isFile()) return { ok: false, unsafe: true }
      const bytes = await safeRead(path)
      const info = inspect(bytes)
      if (info.format !== 'png') return { ok: false, invalid: true }
      return { ok: true, bytes, info, hash: sha256(bytes) }
    } catch {
      return { ok: false, invalid: true }
    }
  }

  function inspectBytes(bytes) {
    if (!Buffer.isBuffer(bytes)) return { ok: false, invalid: true }
    try {
      const info = inspect(bytes)
      if (info.format !== 'png') return { ok: false, invalid: true }
      return { ok: true, bytes, info, hash: sha256(bytes) }
    } catch {
      return { ok: false, invalid: true }
    }
  }

  async function inspectFinalEntry(id, files) {
    const [pngStat, metaStat] = await Promise.all([
      files.finalPng ? pathStat(files.finalPng) : null,
      files.finalMeta ? pathStat(files.finalMeta) : null
    ])
    if (!pngStat && !metaStat) return { id, status: 'missing_entry', files }
    if ((pngStat && !pngStat.isFile()) || (metaStat && !metaStat.isFile())) return { id, status: 'unsafe', files }
    const image = pngStat ? await inspectAt(files.finalPng, pngStat) : null
    const metaState = metaStat ? await readJsonState(files.finalMeta) : { state: 'missing', value: null }
    const raw = metaState.value
    const row = raw?.id === id ? publicRow(raw) : null
    const expectedHash = HASH.test(raw?.imageHash) ? raw.imageHash : null
    const hasImage = image?.ok === true
    const base = { id, files, finalImage: image, hasImage, expectedHash }
    if (metaStat && !row) {
      return { ...base, status: 'invalid_metadata', ...(metaState.state === 'unreadable' ? { metadataUnreadable: true } : {}) }
    }
    if (!pngStat) return { ...base, status: 'missing_image', ...(row ? { row } : {}) }
    if (!image.ok) return { ...base, status: 'invalid_image', ...(row ? { row } : {}) }
    if (!metaStat) return { ...base, status: 'orphan_image' }
    const finalImage = { ok: true, info: image.info, hash: image.hash }
    return { ...base, finalImage, status: 'complete', row: { ...row, imageHash: image.hash } }
  }

  async function loadRequestsFrom(ctx) {
    const ids = new Set()
    for (const name of ctx.requestNames) {
      const id = idFromArtifactName(name)
      if (id) ids.add(id)
    }
    const records = []
    const unreadable = []
    for (const id of ids) {
      const state = await readJournalState(id, ctx.requestNames)
      if (state.record) records.push(state.record)
      else if (state.unreadable) unreadable.push(id)
    }
    return {
      records: records.sort((a, b) => (b.time ?? 0) - (a.time ?? 0)),
      unreadable
    }
  }

  async function scanSnapshot() {
    await prepareRoot()
    const ctx = await listContext()
    const entries = []
    const byId = new Map()
    for (const id of collectIds(ctx, false, false)) {
      const entry = await inspectFinalEntry(id, artifactsFor(id, ctx.rootNames, ctx.recoveryNames, ctx.requestNames))
      entries.push(entry)
      byId.set(id, entry)
    }
    const loaded = await loadRequestsFrom(ctx)
    return { ...ctx, entries, byId, requests: loaded.records, unreadableJournals: loaded.unreadable }
  }

  async function validImageCandidates(id, files, finalImage, snapshot) {
    const candidates = []
    const add = (source, image) => {
      if (image?.ok && !candidates.some(item => item.source === source)) candidates.push({ source, ...image })
    }
    add('memory', inspectBytes(salvage.get(id)?.bytes))
    add('final', finalImage)
    if (files.recoveryPng) add('recovery', await inspectAt(files.recoveryPng))
    for (const path of files.tempPng) add('temp-final', await inspectAt(path))
    for (const path of files.recoveryTempPng) add('temp-recovery', await inspectAt(path))
    return candidates
  }

  function selectImageCandidate(images, expectedHash) {
    const distinct = new Set(images.map(image => image.hash))
    let primary = null
    if (distinct.size <= 1) {
      primary = images[0] ?? null
    } else if (expectedHash) {
      primary = images.find(image => image.hash === expectedHash) ?? null
    }
    return {
      primary,
      conflict: primary === null && images.length > 0,
      variants: images.map(image => ({
        source: image.source, hash: image.hash, width: image.info.width, height: image.info.height
      }))
    }
  }

  async function metadataRowFor(id, files, entry, record) {
    if (entry?.row) return { row: entry.row, source: 'final', metadataMissing: false, expectedHash: entry.expectedHash ?? null }
    const salvageRow = salvage.get(id)?.row
    if (salvageRow) {
      return {
        row: publicRow(salvageRow) ?? salvageRow, source: 'memory', metadataMissing: false,
        expectedHash: HASH.test(salvageRow.imageHash) ? salvageRow.imageHash : null
      }
    }
    const candidates = [
      ['recovery', files.recoveryMeta ? [files.recoveryMeta] : []],
      ['temp-recovery', files.recoveryTempMeta],
      ['temp-final', files.tempMeta]
    ]
    for (const [source, paths] of candidates) {
      for (const path of paths) {
        const raw = await readJsonValue(path)
        if (raw?.id === id) {
          const row = publicRow(raw)
          if (row) return {
            row, source, metadataMissing: false,
            expectedHash: HASH.test(raw.imageHash) ? raw.imageHash : null
          }
        }
      }
    }
    if (record?.fields) {
      const row = publicRow({
        id, time: record.time ?? now(), ...record.fields, source: record.source ?? null,
        usage: record.usage, actual_width: record.actual_width, actual_height: record.actual_height
      })
      if (row) return {
        row, source: 'journal', metadataMissing: false,
        expectedHash: HASH.test(record.imageHash) ? record.imageHash : null
      }
    }
    return {
      row: publicRow({ id, time: now(), prompt: '' }),
      source: null, metadataMissing: true, expectedHash: null
    }
  }

  async function scanRecoveries(completeIds, snapshot) {
    const records = new Map(snapshot.requests.map(record => [record.id, record]))
    const ids = new Set([
      ...collectIds(snapshot),
      ...snapshot.entries.map(entry => entry.id),
      ...snapshot.requests.map(record => record.id)
    ])
    const rows = []
    for (const id of ids) {
      if (completeIds.has(id)) continue
      const entry = snapshot.byId.get(id)
      const files = entry?.files ?? artifactsFor(id, snapshot.rootNames, snapshot.recoveryNames, snapshot.requestNames)
      const metadata = await metadataRowFor(id, files, entry, records.get(id))
      if (!metadata.row) continue
      const finalImage = entry ? entry.finalImage : await inspectAt(files.finalPng)
      const images = await validImageCandidates(id, files, finalImage, snapshot)
      if (!images.length) continue
      const selection = selectImageCandidate(images, metadata.expectedHash)
      const preview = selection.primary ?? images[0]
      rows.push({
        ...metadata.row, saved: false, recoveryId: id,
        imageHash: preview.hash, sources: images.map(item => item.source),
        metadataSource: metadata.source, metadataMissing: metadata.metadataMissing,
        metadataUnreadable: entry?.metadataUnreadable === true,
        conflict: selection.conflict, variants: selection.variants,
        ephemeral: images.every(item => item.source === 'memory')
      })
    }
    return rows.sort((a, b) => b.time - a.time)
  }

  function journalPatch(record, effective) {
    const patch = {}
    if (record.status !== effective.status) patch.status = effective.status
    if ((record.error ?? null) !== (effective.error ?? null)) patch.error = effective.error ?? null
    if ((record.recovery ?? false) !== (effective.recovery ?? false)) patch.recovery = effective.recovery ?? false
    if (JSON.stringify(record.usage ?? null) !== JSON.stringify(effective.usage ?? null)) patch.usage = effective.usage ?? null
    if ((record.actual_width ?? null) !== (effective.actual_width ?? null)) patch.actual_width = effective.actual_width ?? null
    if ((record.actual_height ?? null) !== (effective.actual_height ?? null)) patch.actual_height = effective.actual_height ?? null
    return patch
  }

  async function statusInternal() {
    const snapshot = await scanSnapshot()
    const items = snapshot.entries.filter(entry => entry.status === 'complete')
      .map(entry => entry.row).sort((a, b) => b.time - a.time)
    const completeIds = new Set(items.map(item => item.id))
    const recoveries = await scanRecoveries(completeIds, snapshot)
    const recoveryById = new Map(recoveries.map(item => [item.id, item]))
    const recoveryIds = new Set(recoveryById.keys())
    const issues = snapshot.entries.filter(entry => entry.status !== 'complete' && !(entry.status === 'missing_entry' && recoveryIds.has(entry.id)))
      .map(entry => ({ ...publicIssue(entry), recoverable: recoveryIds.has(entry.id) }))
    const itemById = new Map(items.map(item => [item.id, item]))
    const settled = []
    for (const original of snapshot.requests) {
      const effective = { ...original }
      const item = itemById.get(original.id)
      const recovery = recoveryById.get(original.id)
      if (item) {
        effective.status = 'saved'
        effective.error = null
        effective.recovery = false
        if (!usageOf(effective.usage) && item.usage) effective.usage = item.usage
        if (item.actual_width) effective.actual_width = item.actual_width
        if (item.actual_height) effective.actual_height = item.actual_height
      } else if (recovery) {
        effective.status = 'save_failed'
        effective.error = 'save'
        effective.recovery = true
        if (!usageOf(effective.usage) && recovery.usage) effective.usage = recovery.usage
        if (recovery.actual_width) effective.actual_width = recovery.actual_width
        if (recovery.actual_height) effective.actual_height = recovery.actual_height
      } else if (effective.status === 'in_flight' && effective.id !== activeRequestId) {
        effective.status = 'unknown'
        effective.error = 'interrupted'
      }
      const available = completeIds.has(original.id) || recoveryIds.has(original.id)
      effective.__imageAvailable = available
      effective.__recoveryAvailable = recoveryIds.has(original.id)
      effective.__loss = !available && effective.trash !== 'trashed' && effective.trash !== 'uncertain' &&
        (effective.status === 'save_failed' || effective.status === 'saved')
      const patch = journalPatch(original, effective)
      if (Object.keys(patch).length) {
        await updateJournal(original.id, patch).catch(() => {})
      }
      settled.push(effective)
    }
    return {
      items, issues, recoveries,
      requests: settled.map(publicRequest),
      journalIssues: (snapshot.unreadableJournals ?? []).map(id => ({ id, status: 'unreadable_journal' }))
    }
  }

  const status = () => serial(statusInternal)
  const list = async () => (await status()).items

  async function requestState(id) {
    check(isId(id))
    const state = await serial(statusInternal)
    return {
      request: state.requests.find(item => item.id === id) ?? null,
      item: state.items.find(item => item.id === id) ?? null,
      recovery: state.recoveries.find(item => item.id === id) ?? null
    }
  }

  async function removeArtifactFiles(files) {
    const paths = [
      files.recoveryPng, files.recoveryMeta, ...files.tempPng, ...files.tempMeta,
      ...files.recoveryTempPng, ...files.recoveryTempMeta
    ].filter(Boolean)
    for (const path of paths) await removeIfPresent(path)
  }

  async function retrySave(id) {
    check(isId(id))
    await prepareRoot()
    const ctx = await listContext()
    const files = artifactsFor(id, ctx.rootNames, ctx.recoveryNames, ctx.requestNames)
    const finalMetaState = files.finalMeta ? await readJsonState(files.finalMeta) : { state: 'missing', value: null }
    if (finalMetaState.state === 'unreadable') throw new StudioError('metadata-unreadable')
    const finalImage = await inspectAt(files.finalPng)
    const images = await validImageCandidates(id, files, finalImage, null)
    const rawFinal = finalMetaState.value
    const entry = {
      row: rawFinal?.id === id ? publicRow(rawFinal) : null,
      expectedHash: HASH.test(rawFinal?.imageHash) ? rawFinal.imageHash : null
    }
    const record = await readJournalFrom(id, ctx.requestNames)
    const metadata = await metadataRowFor(id, files, entry, record)
    if (!metadata.row) throw new StudioError('local')
    if (finalMetaState.state === 'invalid' && metadata.metadataMissing) throw new StudioError('metadata-invalid')
    const selection = selectImageCandidate(images, metadata.expectedHash)
    if (selection.conflict) throw new StudioError('conflict')
    check(selection.primary, 'local')
    const primary = selection.primary
    const width = primary.info.width
    const height = primary.info.height
    const row = { ...metadata.row, saved: true, actual_width: width, actual_height: height, imageHash: primary.hash }
    try {
      await writeAtomic(finalPng(id), primary.bytes)
      await writeAtomic(finalMeta(id), JSON.stringify(row))
    } catch {
      throw new StudioError('save')
    }
    await removeArtifactFiles(files)
    salvage.delete(id)
    let journalUpdated = true
    if (record) {
      try {
        await writeJournal({
          ...record, status: 'saved', error: null, recovery: false,
          usage: row.usage ?? usageOf(record.usage), actual_width: width, actual_height: height,
          imageHash: primary.hash,
          updatedAt: Date.now()
        })
      } catch {
        journalUpdated = false
      }
    }
    if (journalUpdated) {
      for (const path of files.journalTemps) await removeIfPresent(path)
    }
    return {
      ...row,
      ...(metadata.metadataMissing ? { metadataMissing: true } : {}),
      ...(journalUpdated ? {} : { journalUpdated: false })
    }
  }

  const retryLocalSave = id => serial(() => retrySave(id))

  const recoveryImage = (id, preferredHash) => serial(async () => {
    check(isId(id))
    await prepareRoot()
    const ctx = await listContext()
    const files = artifactsFor(id, ctx.rootNames, ctx.recoveryNames, ctx.requestNames)
    const finalImage = await inspectAt(files.finalPng)
    const images = await validImageCandidates(id, files, finalImage, null)
    check(images.length > 0, 'local')
    const rawFinal = files.finalMeta ? await readJsonValue(files.finalMeta) : null
    const entry = {
      row: rawFinal?.id === id ? publicRow(rawFinal) : null,
      expectedHash: HASH.test(rawFinal?.imageHash) ? rawFinal.imageHash : null
    }
    const record = await readJournalFrom(id, ctx.requestNames)
    const metadata = await metadataRowFor(id, files, entry, record)
    if (preferredHash !== undefined) {
      check(typeof preferredHash === 'string' && HASH.test(preferredHash), 'local')
      const preferred = images.find(image => image.hash === preferredHash)
      check(preferred, 'local')
      return preferred.bytes
    }
    const selection = selectImageCandidate(images, metadata.expectedHash)
    return (selection.primary ?? images[0]).bytes
  })

  const png = (id, expectedHash) => serial(async () => {
    check(isId(id))
    await prepareRoot()
    const bytes = await readFinal(id, '.png')
    let info
    try {
      info = inspect(bytes)
    } catch {
      throw new StudioError('invalid-image')
    }
    if (info.format !== 'png') throw new StudioError('invalid-image')
    if (expectedHash !== undefined && expectedHash !== null) {
      if (typeof expectedHash !== 'string' || !HASH.test(expectedHash) || sha256(bytes) !== expectedHash) {
        throw new StudioError('stale-source')
      }
    }
    return bytes
  })

  async function manageOne(action, id) {
    if (!isId(id)) return { id, status: 'invalid', error: 'invalid' }
    const imagePath = finalPng(id)
    const metadataPath = finalMeta(id)
    let imageStat
    let metaStat
    try {
      imageStat = await pathStat(imagePath)
      metaStat = await pathStat(metadataPath)
    } catch {
      return { id, status: 'failed', error: 'local' }
    }
    if ((imageStat && !imageStat.isFile()) || (metaStat && !metaStat.isFile())) {
      return { id, status: 'refused', error: 'local' }
    }
    if (!imageStat && !metaStat) return { id, status: 'not_found', error: 'local' }
    if (action === 'reveal') {
      if (!imageStat) return { id, status: 'missing_image', error: 'local' }
      try {
        await files.reveal(imagePath)
        return { id, status: 'revealed' }
      } catch {
        return { id, status: 'failed', error: 'reveal' }
      }
    }
    const staging = join(root, '.trash-staging', id)
    const moved = []
    const rollback = async () => {
      let restored = true
      for (const item of [...moved].reverse()) {
        try {
          if (!(await pathStat(item.original))) await ops.rename(item.staged, item.original)
        } catch {
          restored = false
        }
      }
      return restored
    }
    try {
      await ops.mkdir(staging, { recursive: true, mode: 0o700 })
      if (process.platform !== 'win32') await ops.chmod(staging, 0o700)
      if (imageStat) {
        const staged = join(staging, id + '.png')
        await ops.rename(imagePath, staged)
        moved.push({ original: imagePath, staged })
      }
      if (metaStat) {
        const staged = join(staging, id + '.json')
        await ops.rename(metadataPath, staged)
        moved.push({ original: metadataPath, staged })
      }
      // Move one validated directory as a unit. If the system call fails, both
      // files are still present in our hidden staging directory and can be put
      // back with no loss. prepareRoot() also restores a crashed staging dir.
      await files.trashOne(staging)
      await updateJournal(id, { trash: 'trashed' }).catch(() => {})
      return { id, status: 'trashed' }
    } catch {
      if (!moved.length) return { id, status: 'failed', error: 'trash' }
      // The system call may have completed and removed the staging directory
      // even though its reply was lost. Do not claim failure or attempt a
      // rollback from a directory that no longer exists.
      if (!(await pathStat(staging))) {
        await updateJournal(id, { trash: 'uncertain' }).catch(() => {})
        return { id, status: 'uncertain', error: 'trash-response' }
      }
      const restored = await rollback()
      if (restored) await ops.rmdir(staging).catch(() => {})
      return { id, status: restored ? 'failed' : 'partial', error: restored ? 'trash' : 'cleanup' }
    }
  }

  const manage = (action, { ids, confirmed } = {}) => serial(async () => {
    check(Array.isArray(ids) && ids.length && ids.every(isId) && new Set(ids).size === ids.length)
    check(action === 'trash' ? confirmed === true : action === 'reveal' && ids.length === 1)
    check(action === 'trash' || action === 'reveal')
    check(files.capabilities?.[action] === true, 'platform')
    await prepareRoot()
    const results = []
    for (const id of ids) results.push(await manageOne(action, id))
    return { count: results.filter(result => result.status === (action === 'trash' ? 'trashed' : 'revealed')).length, results }
  })

  const purgeLocal = () => serial(async () => {
    const state = await statusInternal()
    const itemIds = new Set(state.items.map(item => item.id))
    const ctx = await listContext()
    const results = []
    for (const request of state.requests) {
      const finished = request.status === 'saved' && (itemIds.has(request.id) || request.trash === 'trashed')
        || ['failed', 'cancelled'].includes(request.status) && !request.imageAvailable
      if (!finished) {
        results.push({ id: request.id, status: 'kept', reason: request.status })
        continue
      }
      const files = artifactsFor(request.id, ctx.rootNames, ctx.recoveryNames, ctx.requestNames)
      const paths = [
        files.journal, ...files.journalTemps
      ].filter(Boolean)
      let removed = 0
      try {
        for (const path of paths) {
          await unlinkStrict(path)
          removed++
        }
        results.push({ id: request.id, status: 'purged' })
      } catch {
        results.push({ id: request.id, status: removed ? 'partial' : 'failed', error: 'local' })
      }
    }
    return { count: results.filter(result => result.status === 'purged').length, results }
  })

  return {
    providerStatus: () => serial(async () => { await prepareRoot(); return services.status() }),
    providerAction, capture, installCaptured, prepare, cancelGrant, runGrant, describe, status, list, manage,
    retryLocalSave, recoveryImage, png, requestState, purgeLocal,
    capabilities: () => ({ ...files.capabilities }),
    busy: () => activeRequestId !== null
  }
}
