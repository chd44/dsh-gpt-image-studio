import { createHash } from 'node:crypto'
import { homedir } from 'node:os'
import { join } from 'node:path'
import {
  studio, CHOICES, ROUTE, KEY_REF, TOOL_NAME, MAX_PROMPT, MAX_BODY_BYTES, check, errorCode
} from './src/studio.js'

export const inject = ['tools', 'credentials', 'webServer']

function galleryDir(env = process.env) {
  const profile = createHash('sha256').update(env.DSH_PROFILE_DIR || env.DSH_HOME || 'default').digest('hex').slice(0, 12)
  return join(homedir(), 'Pictures', 'GPT Image Studio', profile)
}

export function apply(ctx, options = {}) {
  const store = studio(ctx.credentials, options.directory || galleryDir())
  const life = new AbortController()
  ctx.effect(() => () => life.abort())
  ctx.tools.register({
    name: TOOL_NAME,
    description: 'Generate or edit exactly one PNG through paid OpenAI Images. Call only after the user explicitly requests this image and understands API charges. If approval is unclear, ask first; only then set confirm:true. Never retry a paid call automatically. Requires DSH OPENAI_API_KEY. Omit image inputs for generation.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['prompt', 'confirm'],
      properties: {
        prompt: { type: 'string', maxLength: MAX_PROMPT },
        confirm: {
          type: 'boolean',
          const: true,
          description: 'True only after the user has explicitly approved this paid image request.'
        },
        ...Object.fromEntries(Object.entries(CHOICES).map(([key, values]) => [key, { type: 'string', enum: [...values] }])),
        source: { type: 'string', description: 'Previous studio output UUID for editing.' },
        reference: { type: 'string', description: 'User-supplied PNG, JPEG or WebP data URL, not a path.' },
        mask: { type: 'string', description: 'Optional same-size PNG data URL; transparent area marks the edit on the first image.' }
      }
    },
    output: { schema: { type: 'string' }, render: (_, text) => [{ type: 'text', text }] },
    async execute(args, exec) {
      try {
        return JSON.stringify(await store.run(args, AbortSignal.any([exec.signal, life.signal])))
      } catch (error) {
        throw Error('GPT Image: ' + errorCode(error))
      }
    }
  })

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: ROUTE,
    auth: 'required',
    async handler(req, res, peer) {
      res.setHeader('Cache-Control', 'no-store')
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
      const reply = (status, value) => {
        res.statusCode = status
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify(value))
      }
      if (peer?.principal?.kind !== 'owner' || (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')) {
        return reply(403, { error: 'access' })
      }
      try {
        if (req.method === 'GET') {
          const id = new URL(req.url, 'http://localhost').searchParams.get('id')
          if (id !== null) {
            const bytes = await store.png(id)
            res.setHeader('Content-Type', 'image/png')
            res.end(bytes)
            return
          }
          const credentials = await ctx.credentials.describe(KEY_REF)
          return reply(200, { configured: credentials?.configured === true, capabilities: store.capabilities(), items: await store.list() })
        }

        const action = req.headers['x-dsh-image']
        const contentType = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase()
        check(req.method === 'POST' && ['create', 'trash', 'reveal'].includes(action) && contentType === 'application/json', 'access')
        const chunks = []
        let size = 0
        for await (const chunk of req) {
          size += chunk.length
          check(size <= MAX_BODY_BYTES)
          chunks.push(chunk)
        }
        let args
        try {
          args = JSON.parse(Buffer.concat(chunks).toString('utf8'))
        } catch {
          check(false)
        }
        reply(200, action === 'create' ? await store.run(args, life.signal) : await store.manage(action, args))
      } catch (error) {
        reply(400, { error: errorCode(error) })
      }
    }
  }))
}
