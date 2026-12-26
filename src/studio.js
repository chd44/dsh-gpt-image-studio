import { mkdir, readFile, readdir, writeFile, lstat, realpath, unlink } from 'node:fs/promises'
import { execFile } from 'node:child_process'
import { constants } from 'node:fs'
import { promisify } from 'node:util'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'

export const ROUTE = '/dsh-gpt-image-studio'
export const KEY_REF = 'OPENAI_API_KEY'
export const TOOL_NAME = 'gpt_image_studio_26'
export const MAX_PROMPT = 32000
export const MAX_BODY_BYTES = 48000000
export const CHOICES = Object.freeze({
  model: Object.freeze(['gpt-image-2.6-sunburst', 'gpt-image-2.6-flare']),
  quality: Object.freeze(['high', 'medium', 'low', 'auto']),
  complexity: Object.freeze(['high', 'medium', 'low']),
  size: Object.freeze(['auto', '1024x1024', '1536x1024', '1024x1536', '2048x2048'])
})

const API_BASE = 'https://api.openai.com/v1/images/'
const VALID_ID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/
const MAX_IMAGE_DATA_URL = 24000000
const MAX_RESPONSE_B64 = 134217728
const launch = promisify(execFile)

export class StudioError extends Error {}
export const isId = value => typeof value === 'string' && VALID_ID.test(value)
export function check(value, reason = 'invalid') {
  if (!value) throw new StudioError(reason)
}

/** Turn an internal error into a stable UI code without exposing upstream details. */
export const errorCode = error => error instanceof StudioError ? error.message : 'local'

function imageBlob(data, mask = false) {
  check(typeof data === 'string' && data.length < MAX_IMAGE_DATA_URL)
  const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+=*)$/.exec(data)
  check(match && (!mask || match[1] === 'png'))
  const bytes = Buffer.from(match[2], 'base64')
  check(bytes.length > 12 && ({
    png: bytes.toString('hex', 0, 8) === '89504e470d0a1a0a',
    jpeg: bytes.readUInt16BE() === 65496,
    webp: bytes.toString('ascii', 8, 12) === 'WEBP'
  })[match[1]])
  return new Blob([bytes], { type: 'image/' + match[1] })
}

export function usageOf(raw) {
  const usage = {}
  for (const key of ['input_tokens', 'output_tokens', 'total_tokens']) {
    if (Number.isSafeInteger(raw?.[key]) && raw[key] >= 0) usage[key] = raw[key]
  }
  return Object.keys(usage).length ? usage : null
}

/** Only known metadata leaves the host. Old personal builds wrote absolute paths. */
function publicRow(raw) {
  if (!raw || !isId(raw.id) || !Number.isFinite(raw.time)) return null
  const row = { id: raw.id, time: raw.time, saved: true }
  for (const key of ['prompt', 'model', 'quality', 'complexity', 'size', 'output_format']) {
    if (typeof raw[key] === 'string') row[key] = raw[key]
  }
  row.source = isId(raw.source) ? raw.source : null
  row.usage = usageOf(raw.usage)
  return row
}

export function platformFiles(platform = process.platform) {
  const capabilities = { trash: platform === 'darwin', reveal: platform === 'darwin' }
  return {
    capabilities,
    async trash(paths) {
      check(capabilities.trash, 'platform')
      const script = `ObjC.import('Foundation');function run(paths){
        for(const p of paths){
          const error=Ref();
          if(!$.NSFileManager.defaultManager.trashItemAtURLResultingItemURLError($.NSURL.fileURLWithPath(p),null,error))throw Error('trash failed');
        }
      }`
      for (let i = 0; i < paths.length; i += 100) {
        await launch('/usr/bin/osascript', ['-l', 'JavaScript', '-e', script, ...paths.slice(i, i + 100)], { timeout: 60000 })
      }
    },
    async reveal(path) {
      check(capabilities.reveal, 'platform')
      await launch('/usr/bin/open', ['-R', path], { timeout: 15000 })
    }
  }
}

/**
 * Create one gallery store. Paid network requests are made at most once per run().
 * `confirm: true` is a required guardrail; callers must still obtain real user consent.
 */
export function studio(credentials, dir, send = fetch, files = platformFiles()) {
  let root = dir
  const prepare = async () => {
    await mkdir(dir, { recursive: true, mode: 0o700 })
    root = await realpath(dir)
  }
  const read = async (id, extension) => {
    check(isId(id))
    return readFile(join(root, id + extension), { flag: constants.O_RDONLY | constants.O_NOFOLLOW })
  }

  async function list() {
    await prepare()
    const items = []
    for (const name of await readdir(dir)) {
      if (!name.endsWith('.json') || !isId(name.slice(0, -5))) continue
      try {
        const row = publicRow(JSON.parse(await read(name.slice(0, -5), '.json')))
        if (row) items.push(row)
      } catch {
        // Ignore incomplete or unreadable metadata; never let one bad row break the gallery.
      }
    }
    return items.sort((a, b) => b.time - a.time)
  }

  async function run(args, signal) {
    check(args?.confirm === true)
    check(typeof args?.prompt === 'string' && args.prompt.trim() && args.prompt.length <= MAX_PROMPT)
    for (const key of Object.keys(args)) {
      check(['prompt', 'confirm', 'model', 'quality', 'complexity', 'size', 'source', 'reference', 'mask'].includes(key))
    }
    const fields = { prompt: args.prompt.trim(), output_format: 'png' }
    for (const [key, values] of Object.entries(CHOICES)) {
      fields[key] = args[key] ?? values[0]
      check(values.includes(fields[key]))
    }

    // Some chat clients serialize omitted optional fields as empty strings.
    const [source, reference, mask] = [args.source, args.reference, args.mask].map(value => value === '' ? undefined : value)
    const edit = source !== undefined || reference !== undefined
    check(edit || mask === undefined)
    await prepare()
    let body = JSON.stringify(fields)
    if (edit) {
      body = new FormData()
      for (const [key, value] of Object.entries(fields)) body.set(key, value)
      if (source !== undefined) {
        check(isId(source))
        body.append('image[]', new Blob([await read(source, '.png')], { type: 'image/png' }), 'source.png')
      }
      if (reference !== undefined) {
        const blob = imageBlob(reference)
        body.append('image[]', blob, 'reference.' + blob.type.split('/')[1])
      }
      if (mask !== undefined) body.set('mask', imageBlob(mask, true), 'mask.png')
    }

    const key = (await credentials.resolve(KEY_REF))?.value?.trim()
    check(key && /^[!-~]+$/.test(key), 'credential')
    const headers = { Authorization: 'Bearer ' + key }
    if (!edit) headers['Content-Type'] = 'application/json'

    let res
    try {
      res = await send(API_BASE + (edit ? 'edits' : 'generations'), {
        method: 'POST',
        headers,
        body,
        redirect: 'error',
        signal: AbortSignal.any([AbortSignal.timeout(600000), ...(signal ? [signal] : [])])
      })
    } catch {
      throw new StudioError('network')
    }
    check(res.ok, 'HTTP ' + res.status)
    let result
    try {
      result = await res.json()
    } catch {
      throw new StudioError('response')
    }
    const encoded = result?.data?.[0]?.b64_json
    check(Array.isArray(result?.data) && result.data.length === 1 && typeof encoded === 'string' && encoded.length < MAX_RESPONSE_B64, 'response')
    const bytes = Buffer.from(encoded, 'base64')
    check(bytes.toString('hex', 0, 8) === '89504e470d0a1a0a', 'response')

    const id = randomUUID()
    const png = join(root, id + '.png')
    const metadata = join(root, id + '.json')
    const row = publicRow({ id, time: Date.now(), ...fields, source: source ?? null, usage: usageOf(result.usage) })
    const options = { mode: 0o600, flag: 'wx' }
    try {
      await writeFile(png, bytes, options)
      await writeFile(metadata, JSON.stringify(row), options)
    } catch {
      await unlink(png).catch(() => {})
      throw new StudioError('save')
    }
    return row
  }

  async function manage(action, { ids, confirmed } = {}) {
    check(Array.isArray(ids) && ids.length && ids.every(isId) && new Set(ids).size === ids.length)
    check(action === 'trash' ? confirmed === true : action === 'reveal' && ids.length === 1)
    check(action === 'trash' || action === 'reveal')
    check(files.capabilities?.[action] === true, 'platform')
    await prepare()

    const paths = []
    for (const id of ids) {
      const png = join(root, id + '.png')
      const metadata = join(root, id + '.json')
      check((await lstat(metadata)).isFile(), 'local')
      const row = JSON.parse(await read(id, '.json'))
      check(row.id === id, 'local')
      const image = await lstat(png).catch(error => {
        if (error.code === 'ENOENT') return null
        throw error
      })
      if (image) {
        check(image.isFile(), 'local')
        paths.push(png)
      } else {
        check(action === 'trash', 'local')
      }
      if (action === 'trash') paths.push(metadata)
    }

    if (action === 'trash') await files.trash(paths)
    else await files.reveal(paths[0])
    return { count: ids.length }
  }

  return {
    run,
    list,
    manage,
    png: async id => { await prepare(); return read(id, '.png') },
    capabilities: () => ({ ...files.capabilities })
  }
}
