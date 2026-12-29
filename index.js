import { createHash } from 'node:crypto'
import { homedir } from 'node:os'
import { join } from 'node:path'
import {
  studio, CHOICES, ROUTE, TOOL_NAME, MAX_PROMPT, MAX_BODY_BYTES,
  check, errorCode, toolResult, StudioError
} from './src/studio.js'

export const inject = ['tools', 'credentials', 'webServer']

function galleryDir(env = process.env) {
  const profile = createHash('sha256').update(env.DSH_PROFILE_DIR || env.DSH_HOME || 'default').digest('hex').slice(0, 12)
  return join(homedir(), 'Pictures', 'GPT Image Studio', profile)
}

const PAID_ACTION_DESCRIPTION = 'Generate or edit exactly one PNG through the user-selected, paid Images service. The provider and any custom model are fixed in the sidebar. Omit model for custom providers. The host asks the user for a one-time approval for this exact tool call before execution. Never assume approval, never retry, and never instruct the user to bypass approval. If approval is unavailable or declined, use the GPT Image Studio sidebar to confirm a paid request. Requires the active profile’s DSH credential. Omit image inputs for text generation.'

function approvalReason(preview, risk) {
  const mode = preview.mode === 'generate' ? 'generate an image' : preview.mode === 'mask-edit'
    ? 'edit one image using a transparent mask' : 'edit one image'
  const source = preview.sourceId ? `gallery source ${preview.sourceId}` : preview.hasReference ? 'uploaded reference' : 'none'
  const inputSize = preview.width && preview.height ? `${preview.width}x${preview.height}` : 'auto/none'
  const hashes = [
    preview.sourceHash ? `source sha256 ${preview.sourceHash}` : '',
    preview.referenceHash ? `reference sha256 ${preview.referenceHash}` : '',
    preview.maskHash ? `mask sha256 ${preview.maskHash}` : ''
  ].filter(Boolean).join('; ')
  const unresolved = risk?.unresolved?.length ? `; prior unresolved requests: ${risk.unresolved.join(', ')}` : ''
  return `${preview.provider.custom ? 'Paid compatible Images request' : 'Paid OpenAI Images request'}: ${preview.provider.base} (${preview.provider.name}); ${mode}; model ${preview.model}, quality ${preview.quality}${preview.complexity ? ', complexity ' + preview.complexity : ''}, size ${preview.size}; source: ${source}; reference: ${preview.hasReference ? 'yes' : 'no'}; mask: ${preview.hasMask ? 'yes' : 'no'}; input size: ${inputSize}${hashes ? '; ' + hashes : ''}${unresolved}; prompt: ${preview.prompt}`
}

export function apply(ctx, options = {}) {
  const store = studio(
    ctx.credentials, options.directory || galleryDir(),
    options.send || fetch, options.files, options.ops, options.clock
  )
  const life = new AbortController()
  const gatedExecutions = new WeakSet()
  const capturedApprovals = new WeakMap()
  ctx.effect(() => () => life.abort())

  ctx.effect(() => ctx.on('tools/pre-execute', async (exec, next) => {
    if (exec.name !== TOOL_NAME) return next()
    const prior = await next()
    if (prior.kind === 'deny' || prior.kind === 'cancel') return prior
    if (store.busy()) {
      return { kind: 'deny', reason: 'Another paid GPT Image request is still in progress. Wait for it to settle before asking the user to approve a new request.' }
    }
    let captured
    try {
      captured = await store.capture(exec.arguments, { requireCredential: true })
    } catch (error) {
      const code = errorCode(error)
      if (code === 'credential' || code === 'credential-status') {
        const reason = code === 'credential'
          ? '当前服务商未配置密钥。The active provider has no API key.'
          : '无法读取当前服务商的凭据状态。Cannot check the active provider’s credentials.'
        return { kind: 'deny', reason: reason + ' 请在光绘「API 服务商 → 管理」检查凭据后重试。Check API provider → Manage in Studio. Never paste a key into chat.' }
      }
      return { kind: 'deny', reason: 'GPT Image request did not pass local validation: ' + code }
    }
    const preview = captured.preview
    gatedExecutions.add(exec)
    capturedApprovals.set(exec, captured)
    const reason = approvalReason(preview, captured.risk)
    const sourceZh = preview.sourceId ? `图库底图 ${preview.sourceId}` : preview.hasReference ? '上传的参考图' : '无底图'
    const inputZh = preview.width && preview.height ? `${preview.width}×${preview.height}` : '无'
    const hashZh = [
      preview.sourceHash ? `底图 SHA-256 ${preview.sourceHash}` : '',
      preview.referenceHash ? `参考图 SHA-256 ${preview.referenceHash}` : '',
      preview.maskHash ? `蒙版 SHA-256 ${preview.maskHash}` : ''
    ].filter(Boolean).join('；')
    const riskZh = captured.risk?.unresolved?.length
      ? `已有未决请求：${captured.risk.unresolved.join('、')}；本次批准后若状态发生变化会要求重新确认。`
      : ''
    const displayReason = {
      en: `Approve one paid GPT Image request? ${reason}. The selected provider will be called once and API charges apply.`,
      zh: `是否允许这一次付费生图请求？接收方 ${preview.provider.base}（${preview.provider.name}）。${preview.mode === 'generate' ? '生成新图' : preview.mode === 'mask-edit' ? '用透明蒙版编辑图片' : '编辑图片'}；模型 ${preview.model}，画质 ${preview.quality}${preview.complexity ? '，复杂度 ' + preview.complexity : ''}，尺寸 ${preview.size}；底图：${sourceZh}；参考图：${preview.hasReference ? '有' : '无'}；蒙版：${preview.hasMask ? '有' : '无'}；输入尺寸：${inputZh}。${hashZh ? hashZh + '。' : ''}${riskZh}完整提示词：${preview.prompt}。将调用一次所选服务的图片 API 并按用量计费。`
    }
    if (prior.kind === 'ask') {
      return {
        kind: 'ask',
        reason: prior.reason ? `${reason}; ${prior.reason}` : reason,
        displayReason
      }
    }
    return { kind: 'ask', reason, displayReason }
  }))

  ctx.tools.register({
    name: TOOL_NAME,
    description: PAID_ACTION_DESCRIPTION,
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['prompt'],
      properties: {
        prompt: { type: 'string', maxLength: MAX_PROMPT },
        ...Object.fromEntries(Object.entries(CHOICES).map(([key, values]) => [key, { type: 'string', enum: [...values] }])),
        source: { type: 'string', description: 'Previous studio output UUID for editing. Chat mask edits require this PNG source (gallery works are PNG).' },
        reference: { type: 'string', description: 'User-supplied PNG, JPEG or WebP data URL, not a path; max 16 MiB and 16 million pixels. Whole-image edits accept all three. To include a mask, the first input (source or reference) must be PNG; JPEG/WebP bases need whole-image or studio PNG normalization.' },
        mask: { type: 'string', description: 'Optional transparent PNG data URL only: 8-bit, non-interlaced, RGBA or gray+alpha, matching the first input image dimensions, with both transparent and opaque pixels. Requires a PNG source/reference. The workbench normalizes uploaded images to PNG.' }
      }
    },
    output: { schema: { type: 'string' }, render: (_, text) => [{ type: 'text', text }] },
    async execute(args, exec) {
      const captured = capturedApprovals.get(exec)
      capturedApprovals.delete(exec)
      if (!gatedExecutions.delete(exec) || !captured) {
        throw Error('GPT Image: authorization-required')
      }
      try {
        // The approved bytes/fingerprint captured before the approval prompt are
        // installed as-is. A source changed while waiting for approval will be
        // rejected by runGrant's fingerprint check, never silently replaced.
        const grant = await store.installCaptured(captured)
        const row = await store.runGrant(grant.authorizationId, {
          signal: AbortSignal.any([exec.signal, life.signal])
        })
        return JSON.stringify(toolResult(row))
      } catch (error) {
        const request = error instanceof StudioError && error.requestId ? ` (request ${error.requestId})` : ''
        throw Error('GPT Image: ' + errorCode(error) + request)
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
          const query = new URL(req.url, 'http://localhost').searchParams
          const id = query.get('id')
          if (id !== null) {
            const bytes = await store.png(id, query.get('hash') ?? undefined)
            res.setHeader('Content-Type', 'image/png')
            res.end(bytes)
            return
          }
          const recovery = query.get('recovery')
          if (recovery !== null) {
            const bytes = await store.recoveryImage(recovery, query.get('hash') ?? undefined)
            res.setHeader('Content-Type', 'image/png')
            res.end(bytes)
            return
          }
          const request = query.get('request')
          if (request !== null) {
            return reply(200, await store.requestState(request))
          }
          const state = await store.status()
          let providerState
          try { providerState = await store.providerStatus() } catch {
            providerState = { configured: null, credentialError: 'provider-file', providers: null }
          }
          return reply(200, { ...providerState, capabilities: store.capabilities(), ...state })
        }

        const action = req.headers['x-dsh-image']
        const contentType = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase()
        check(req.method === 'POST' && ['prepare', 'create', 'cancel', 'trash', 'reveal', 'retry-save', 'purge-local', 'provider', 'probe'].includes(action) && contentType === 'application/json', 'access')
        const management = action === 'provider' || action === 'probe'
        const chunks = []
        let size = 0
        for await (const chunk of req) {
          size += chunk.length
          check(size <= (management ? 16384 : MAX_BODY_BYTES))
          chunks.push(chunk)
        }
        let args
        try {
          args = JSON.parse(Buffer.concat(chunks).toString('utf8'))
        } catch {
          check(false)
        }
        let value
        if (management) value = await store.providerAction(action, args, life.signal)
        else if (action === 'prepare') {
          const { providerRevision, ...draft } = args ?? {}
          value = await store.prepare(draft, providerRevision)
        }
        else if (action === 'create') {
          check(typeof args?.authorizationId === 'string')
          // Paid requests are not tied to the browser HTTP connection. A
          // disconnect must not make the plugin send a second request.
          value = await store.runGrant(args.authorizationId, { signal: life.signal })
        } else if (action === 'cancel') value = await store.cancelGrant(args?.authorizationId)
        else if (action === 'retry-save') value = await store.retryLocalSave(args?.id)
        else if (action === 'purge-local') value = await store.purgeLocal()
        else value = await store.manage(action, args)
        reply(200, value)
      } catch (error) {
        reply(400, {
          error: errorCode(error),
          ...(error instanceof StudioError && error.requestId ? { requestId: error.requestId } : {})
        })
      }
    }
  }))
}
