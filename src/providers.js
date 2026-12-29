import { createHash, randomUUID } from 'node:crypto'

export const KEY_REF = 'OPENAI_API_KEY'
const official = Object.freeze({ id: 'official', name: 'OpenAI', base: 'https://api.openai.com/v1' })
const uid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/
const validSecret = value => typeof value === 'string' && /^[!-~]{1,4096}$/.test(value)

// No caller can supply a credential reference. A different URL gets a different key slot.
function keyFor(item) {
  if (item.id === official.id) return KEY_REF
  return 'GH_IMG_' + createHash('sha256').update(item.id + ':' + item.base).digest('hex').slice(0, 24).toUpperCase()
}

export function providers({ check, read, write, credentials, send }) {
  function custom({ id, name, base, model }) {
    check(typeof id === 'string' && uid.test(id), 'provider-invalid')
    check(typeof name === 'string' && name.trim() && name.length <= 48 &&
      !/[\p{Cc}\p{Cf}]/u.test(name), 'provider-invalid')
    check(typeof model === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_./:@-]{0,127}$/.test(model), 'provider-model')
    check(typeof base === 'string' && base.length <= 300 &&
      /^https:\/\/[a-z0-9.-]+(?::\d+)?(?:\/[a-z0-9._~-]+)*\/?$/i.test(base), 'provider-url')
    let url
    try { url = new URL(base) } catch { check(false, 'provider-url') }
    const host = url.hostname
    check(host.includes('.') && !/(?:^|\.)(?:localhost|local|internal|\d+)$/i.test(host) &&
      host.split('.').every(part => /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(part)) &&
      !/\/\.{1,2}(?:\/|$)|\/(?:images|generations|edits|models)\/?$/i.test(base), 'provider-url')
    // A bare service origin follows the conventional /v1 path.
    return { id, name: name.trim(), model, base: url.origin + (url.pathname === '/' ? '/v1' : url.pathname.replace(/\/$/, '')) }
  }

  async function load() {
    let raw
    try { raw = await read() } catch (e) {
      if (e.code === 'ENOENT') return { active: official.id, revision: 'initial', items: [official] }
      check(false, 'provider-file')
    }
    try {
      const data = JSON.parse(raw)
      const items = [official, ...data.items.map(custom)]
      check(uid.test(data.revision) && items.some(p => p.id === data.active) &&
        new Set(items.map(p => p.id)).size === items.length)
      return { active: data.active, revision: data.revision, items }
    } catch { check(false, 'provider-file') }
  }

  async function current() {
    const data = await load()
    return { ...data.items.find(p => p.id === data.active), revision: data.revision }
  }

  async function credentialState(item) {
    try {
      const configured = (await credentials.describe(keyFor(item)))?.configured === true
      return { configured, credentialError: null }
    } catch {
      return { configured: null, credentialError: 'credential-status' }
    }
  }

  async function status() {
    const data = await load()
    const items = data.items.map(item => ({ ...item, ref: keyFor(item) }))
    const state = await credentialState(items.find(p => p.id === data.active))
    return { providers: { ...data, items, writable: typeof credentials.set === 'function' }, ...state }
  }

  async function update(args) {
    const data = await load()
    check(args?.revision === data.revision, 'provider-changed')
    const prev = data.items.find(p => p.id === args.id)
    let selected = data.active
    let items = data.items.slice(1)
    if (args.op === 'select') {
      check(prev, 'provider-invalid')
      selected = prev.id
    } else if (args.op === 'remove') {
      check(prev && prev !== official && prev.id !== data.active, 'provider-invalid')
      items = items.filter(p => p.id !== prev.id)
    } else {
      check(args.op === 'save' && (!args.id || (prev && prev !== official)), 'provider-invalid')
      const item = custom({ ...args, id: prev?.id ?? randomUUID() })
      check(![item.base, item.model, item.name].some(value => /(?:^|\/)sk-[a-z0-9_-]{15,}/i.test(value)), 'provider-invalid')
      check(!items.some(p => p.id !== item.id && p.name === item.name) && item.name !== official.name, 'provider-name')
      // Rotate to a fresh reference before committing a changed key. Never rewrite a live key.
      if (prev && prev.base !== item.base) item.id = randomUUID()
      if (args.secret) {
        check(validSecret(args.secret) && typeof credentials.set === 'function', 'provider-key')
        item.id = randomUUID()
        try { await credentials.set(keyFor(item), args.secret) } catch { check(false, 'provider-key') }
      }
      items = prev ? items.map(p => p === prev ? item : p) : [...items, item]
      selected = item.id
    }
    await write(JSON.stringify({ items, active: selected, revision: randomUUID() }))
    return status()
  }

  async function key(item) {
    let token
    try { token = (await credentials.resolve(keyFor(item)))?.value?.trim() } catch { check(false, 'credential') }
    check(validSecret(token), 'credential')
    return token
  }

  async function probe(revision, signal) {
    const item = await current()
    check(item.revision === revision, 'provider-changed')
    const token = await key(item)
    let response
    try {
      response = await send(item.base + '/models', {
        method: 'GET', redirect: 'error', headers: { Authorization: 'Bearer ' + token },
        signal: AbortSignal.any([AbortSignal.timeout(10000), signal])
      })
    } catch { check(false, 'probe-failed') }
    check(response.ok, 'HTTP ' + response.status)
    let body
    try { body = await response.json() } catch { check(false, 'probe-failed') }
    check(Array.isArray(body?.data), 'probe-failed')
    return { revision, listed: item.model ? body.data.some(m => m?.id === item.model) : null }
  }

  return { current, credentialState, status, update, probe, key }
}
