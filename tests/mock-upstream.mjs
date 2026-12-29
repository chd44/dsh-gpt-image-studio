import fs from 'node:fs'
import { join } from 'node:path'

// Browser regression helper: loaded into the isolated DSH host with --import.
// It never reads the real network for OpenAI Images and never logs credentials.
const dir = process.env.DSH_GPT_IMAGE_MOCK_DIR
if (dir) {
  const realFetch = globalThis.fetch
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
  globalThis.fetch = async (input, init = {}) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (url === 'https://studio.test/v1/models') {
      if (init.method !== 'GET' || init.body || init.headers.Authorization !== 'Bearer mock-provider-5') return new Response(null, { status: 403 })
      return Response.json({ data: [{ id: 'paint-v5' }] })
    }
    if (url.startsWith('https://studio.test/') || url.startsWith('https://api.openai.com/v1/models')) throw Error('Unexpected mock route')
    if (!url.startsWith('https://api.openai.com/v1/images/')) return realFetch(input, init)
    const control = JSON.parse(fs.readFileSync(join(dir, 'control.json'), 'utf8'))
    const requestDir = join(dir, 'last-request')
    fs.rmSync(requestDir, { recursive: true, force: true })
    fs.mkdirSync(requestDir, { recursive: true })
    const record = { time: Date.now(), url, fields: {}, files: [] }
    const body = init.body
    if (typeof body === 'string') Object.assign(record.fields, JSON.parse(body))
    else if (body instanceof FormData) {
      let index = 0
      for (const [key, value] of body.entries()) {
        if (typeof value === 'string') record.fields[key] = value
        else {
          const bytes = Buffer.from(await value.arrayBuffer())
          const file = `${index}-${key.replace(/[^a-z0-9]/gi, '')}.bin`
          fs.writeFileSync(join(requestDir, file), bytes)
          record.files.push({ key, name: value.name, type: value.type, size: bytes.length, file })
          index++
        }
      }
    }
    fs.appendFileSync(join(dir, 'requests.jsonl'), JSON.stringify(record) + '\n')
    const mode = control.mode ?? 'ok'
    if (mode === 'network-error') throw new TypeError('simulated network failure')
    if (mode === 'http-400') return Response.json({ error: { message: 'simulated bad request' } }, { status: 400 })
    if (mode === 'http-500') return Response.json({ error: { message: 'simulated upstream failure' } }, { status: 500 })
    if (mode === 'invalid') return Response.json({ data: [{ b64_json: Buffer.from('89504e470d0a1a0a', 'hex').toString('base64') }] })
    if (mode === 'defer') {
      const release = join(dir, 'release')
      while (!fs.existsSync(release)) {
        if (init.signal?.aborted) throw new DOMException('aborted', 'AbortError')
        await sleep(100)
      }
      fs.rmSync(release, { force: true })
    }
    const png = fs.readFileSync(control.pngPath).toString('base64')
    const inputTokens = control.inputTokens ?? 34
    const output = control.outputTokens ?? 824
    return Response.json({
      data: [{ b64_json: png }],
      usage: { input_tokens: inputTokens, output_tokens: output, total_tokens: inputTokens + output }
    })
  }
}
