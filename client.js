window.__ModuleLoader__.load({
  id: 'dsh-gpt-image-studio',
  factory(require) {
    const R = require('react')
    const h = R.createElement
    const SLOT_ID = 'dsh-gpt-image-studio:studio'
    const URL_BASE = '/dsh-gpt-image-studio'
    const css = `.gptimg{height:100%;overflow:auto;container-type:inline-size;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-size:14px;line-height:1.55;--line:var(--dsw-alias-border-l1);--layer:var(--dsw-alias-bg-layer-1);--accent:var(--dsw-alias-brand-primary);--muted:var(--dsw-alias-label-secondary)}
    .gptimg *{box-sizing:border-box;min-width:0}.gptimg article{max-width:1120px;margin:auto;padding:24px clamp(14px,4cqw,48px)}
    .gptimg .row{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.gptimg h2,.gptimg h3{margin:0 auto 0 0;font-weight:600}.gptimg h2{font-size:20px}.gptimg h3{font-size:16px}
    .gptimg .grid{display:grid;grid-template-columns:minmax(260px,36%) 1fr;gap:24px;margin:24px 0}.gptimg .stack{display:flex;flex-direction:column;gap:14px}
    .gptimg :is(button,select,textarea,a){font:inherit;color:inherit;border:1px solid var(--line);border-radius:9px;background:var(--layer);padding:7px 12px;text-decoration:none;cursor:pointer;max-width:100%}
    .gptimg :is(button,a):hover{background:var(--dsw-alias-bg-layer-2)}.gptimg :focus-visible{outline:2px solid var(--accent);outline-offset:2px}.gptimg button:disabled{cursor:default;opacity:.48}
    .gptimg :is(select,textarea){width:100%;display:block;margin-top:5px}.gptimg textarea{resize:vertical;cursor:text;min-height:122px;padding:12px}.gptimg .params{display:grid;grid-template-columns:1fr 1fr;gap:10px}
    .gptimg .primary{background:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-base);font-weight:600;padding:10px}.gptimg .primary:hover{background:var(--dsw-alias-label-primary);opacity:.85}
    .gptimg .stage{display:grid;place-items:center;min-height:320px;flex:1;background:radial-gradient(var(--line) 1px,transparent 1px) 0 0/16px 16px,var(--layer);border-radius:14px;border:1px solid var(--line);overflow:hidden;text-align:center}
    .gptimg .stage img{display:block;max-width:100%;max-height:58vh}.gptimg .stage canvas{position:absolute;inset:0;width:100%;height:100%;touch-action:none;cursor:crosshair;opacity:.5}
    .gptimg small{display:block;color:var(--muted);font-size:12px;overflow-wrap:anywhere}.gptimg .err{color:var(--dsw-alias-state-error-primary)}.gptimg progress{width:100%;accent-color:var(--accent)}
    .gptimg .gallery{display:grid;grid-template-columns:repeat(auto-fill,minmax(125px,1fr));gap:12px;margin-top:14px}.gptimg .gallery button{padding:4px;text-align:left}.gptimg .gallery img{display:block;width:100%;aspect-ratio:1;object-fit:cover;border-radius:6px}.gptimg .gallery small{margin:5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.gptimg [aria-pressed=true]{border-color:var(--accent)}
    .gptimg .badge{font-size:11px;color:var(--muted);border:1px solid var(--line);border-radius:999px;padding:2px 8px}
    .gptimg .notice{margin-top:8px}.gptimg .actions{margin-bottom:16px}.gptimg .meta{margin-top:8px}
    .gptimg dialog{width:min(440px,90vw);padding:20px;background:var(--layer);color:inherit;border:1px solid var(--line);border-radius:14px}
    .gptimg dialog::backdrop{background:rgb(0 0 0 / .36)}.gptimg dialog p{margin:10px 0 18px;color:var(--muted)}
    @container(max-width:720px){.gptimg .grid{grid-template-columns:1fr}.gptimg .stage{min-height:210px}}`

    function Icon({ size = 20 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true
      }, h('path', {
        d: 'M13 3H6a3 3 0 0 0-3 3v12a3 3 0 0 0 3 3h12a3 3 0 0 0 3-3v-7M3 17l6-6 6 6 3-3 3 3M18 2q.6 3.4 4 4-3.4.6-4 4-.6-3.4-4-4 3.4-.6 4-4Z'
      }))
    }

    return {
      inject: ['slots', 'layout', 'locale'],
      apply(ctx) {
        const t = (zh, en) => ctx.locale.getLocale().active.startsWith('zh') ? zh : en
        const title = () => t('AI 绘图', 'GPT Image Studio')
        const leave = () => {
          if (ctx.layout.panelInfo.getSnapshot().activePanelId === SLOT_ID) ctx.layout.selectPanel(null)
        }
        let state = {
          items: [], picked: [], multi: false, capabilities: { trash: false, reveal: false },
          prompt: '', model: 'gpt-image-2.6-sunburst', size: 'auto', quality: 'high',
          complexity: 'high', busy: false, configured: null, natural: null
        }
        let version = 0
        const listeners = new Set()
        const subscribe = fn => { listeners.add(fn); return () => listeners.delete(fn) }
        const update = patch => { state = { ...state, ...patch }; listeners.forEach(fn => fn()) }
        const life = new AbortController()

        async function api(options) {
          const response = await fetch(URL_BASE, { ...options, signal: life.signal })
          const text = await response.text()
          let data = null
          try { data = text ? JSON.parse(text) : null } catch { /* DSH may return plain text for auth failures. */ }
          if (!response.ok) {
            if (data?.error) throw Error(data.error)
            if (response.status === 401 || response.status === 403) throw Error('access')
            throw Error('local')
          }
          if (!data) throw Error('local')
          return data
        }

        async function refresh() {
          const current = ++version
          try {
            const data = await api()
            if (current !== version) return
            const ids = new Set(data.items.map(item => item.id))
            const removed = state.selected && !ids.has(state.selected)
            update({
              ...data, error: null,
              picked: state.picked.filter(id => ids.has(id)),
              ...(removed ? { selected: null, edit: false, mark: false, painted: null, natural: null } : {})
            })
          } catch {
            if (current === version) update({ error: 'local' })
          }
        }

        function Page() {
          const s = R.useSyncExternalStore(subscribe, () => state)
          const latest = R.useRef(s)
          latest.current = s
          const upload = R.useRef()
          const paint = R.useRef()
          const picture = R.useRef()
          const last = R.useRef()
          const deleteDialog = R.useRef()
          const generateDialog = R.useRef()
          const [pendingDelete, setPendingDelete] = R.useState(null)
          const [pendingGenerate, setPendingGenerate] = R.useState(false)
          const [notice, setNotice] = R.useState('')

          R.useEffect(() => {
            if (!state.busy) refresh()
            return () => {
              const recent = latest.current
              if (recent.mark) update({ mark: false, painted: null })
            }
          }, [])
          R.useEffect(() => { if (pendingDelete) deleteDialog.current?.showModal() }, [pendingDelete])
          R.useEffect(() => { if (pendingGenerate) generateDialog.current?.showModal() }, [pendingGenerate])

          const btn = (label, onClick, props = {}) => h('button', { type: 'button', onClick, disabled: s.busy, ...props }, label)
          const current = s.items.find(item => item.id === s.selected)
          const image = s.reference || (current && URL_BASE + '?id=' + current.id)
          const editing = !!s.reference || s.edit
          const clear = { reference: null, edit: false, selected: null, mark: false, painted: null, natural: null, error: null }
          const select = (field, label, options) => h('label', null, label,
            h('select', { value: s[field], disabled: s.busy, onChange: e => update({ [field]: e.target.value }) },
              options.map(([key, value]) => h('option', { key, value: key }, value))))
          const levels = [['high', t('高', 'High')], ['medium', t('中', 'Medium')], ['low', t('低', 'Low')]]
          const auto = ['auto', t('自动', 'Auto')]
          const modelLabel = s.model === 'gpt-image-2.6-sunburst' ? 'Sunburst' : 'Flare'

          async function manage(action, ids) {
            if (state.busy || !ids.length) return
            const trash = action === 'trash'
            ++version
            update({ busy: true })
            setNotice('')
            setPendingDelete(null)
            try {
              const result = await api({
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'X-DSH-Image': action },
                body: JSON.stringify({ ids, confirmed: trash })
              })
              if (trash) {
                const removed = new Set(ids)
                update({ items: state.items.filter(item => !removed.has(item.id)), multi: false, picked: [], ...(removed.has(state.selected) ? clear : {}) })
                setNotice(t(`已将 ${result.count} 张图片及记录移入废纸篓。`, `${result.count} items moved to Trash.`))
              }
            } catch (error) {
              setNotice(error?.message === 'platform'
                ? t('当前系统不支持该图库操作；可继续生成和下载，删除目前仅支持 macOS。', 'This gallery action is unavailable here. Generation and download still work; deletion currently requires macOS.')
                : trash
                ? t('未能全部移入废纸篓，请核对图库和废纸篓并检查访问权限。', 'Could not trash all items. Check the gallery, Trash and permissions.')
                : t('无法定位原图，请检查文件和访问权限。', 'Cannot reveal image. Check file and permissions.'))
            } finally {
              if (trash) await refresh()
              update({ busy: false })
            }
          }

          function file(event) {
            const input = event.target
            const selected = input.files[0]
            input.value = ''
            if (!selected) return
            if (selected.size > 16 * 1024 * 1024 || !/^image\/(png|jpeg|webp)$/.test(selected.type)) {
              return update({ error: 'invalid' })
            }
            const reader = new FileReader()
            update({ busy: true })
            reader.onload = () => update({ ...clear, reference: reader.result, busy: false })
            reader.onerror = () => update({ error: 'invalid', busy: false })
            reader.readAsDataURL(selected)
          }

          function stroke(event) {
            if (s.busy || !last.current) return
            const canvas = event.currentTarget
            const box = canvas.getBoundingClientRect()
            const context = canvas.getContext('2d')
            const x = (event.clientX - box.left) * canvas.width / box.width
            const y = (event.clientY - box.top) * canvas.height / box.height
            context.strokeStyle = getComputedStyle(canvas).getPropertyValue('--dsw-alias-brand-primary')
            context.lineWidth = 32 * canvas.width / box.width
            context.lineCap = 'round'
            context.beginPath()
            context.moveTo(...(last.current.length ? last.current : [x + 0.01, y]))
            context.lineTo(x, y)
            context.stroke()
            last.current = [x, y]
          }

          function finishStroke() {
            if (!last.current) return
            last.current = null
            update({ painted: paint.current.toDataURL() })
          }

          function mask() {
            const canvas = paint.current
            const target = document.createElement('canvas')
            target.width = canvas.width
            target.height = canvas.height
            const context = target.getContext('2d')
            context.fillRect(0, 0, target.width, target.height)
            context.globalCompositeOperation = 'destination-out'
            context.drawImage(canvas, 0, 0)
            return target.toDataURL()
          }

          async function create() {
            if (state.busy) return
            const { prompt, model, size, quality, complexity } = s
            ++version
            setPendingGenerate(false)
            setNotice('')
            update({ busy: true, error: null })
            try {
              const row = await api({
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'X-DSH-Image': 'create' },
                body: JSON.stringify({
                  prompt, model, size, quality, complexity, confirm: true,
                  reference: s.reference || undefined,
                  source: s.edit ? current.id : undefined,
                  mask: s.mark && s.painted ? mask() : undefined
                })
              })
              update({ ...clear, selected: row.id, items: [row, ...state.items] })
              setNotice(t('生成完成，已自动保存到本地图库。', 'Generated and saved to your local gallery.'))
            } catch (error) {
              update({ error: error.message })
            } finally {
              update({ busy: false })
            }
          }

          function prepareGenerate() {
            if (s.busy || s.configured !== true || !s.prompt.trim() || (s.mark && !s.painted)) return
            setNotice('')
            setPendingGenerate(true)
          }

          const stats = s.items.filter(item => item.usage)
          const sum = key => {
            const values = stats.map(item => item.usage[key]).filter(Number.isFinite)
            return values.length ? values.reduce((total, value) => total + value, 0).toLocaleString() : '—'
          }
          const errors = {
            credential: t('请先在 DSH 中配置 OPENAI_API_KEY。', 'Configure OPENAI_API_KEY in DSH first.'),
            invalid: t('请检查提示词和参考图（PNG、JPEG、WebP，最大 16 MB）。', 'Check prompt and reference (PNG, JPEG or WebP, up to 16 MB).'),
            local: t('无法读取本机图库或凭据，请检查访问权限。', 'Check local gallery and credential access.'),
            save: t('生成已完成，但本机保存失败。', 'Generation completed but local save failed.'),
            platform: t('当前系统不支持该图库文件操作。', 'File actions are not supported on this platform.'),
            access: t('请求被拒绝，请刷新后重试。', 'Request was denied. Refresh and try again.')
          }
          const errorText = s.error && (errors[s.error] || (/^HTTP \d+$/.test(s.error)
            ? s.error + ' · ' + t('请检查模型权限、额度及图片参数。', 'Check model access, quota and image settings.')
            : t('结果未确认，请先检查图库，避免重复计费。', 'Result unknown. Check the gallery before retrying.')))
          const canTrash = s.capabilities?.trash === true
          const canReveal = s.capabilities?.reveal === true

          return h('div', { className: 'gptimg' }, h('style', null, css), h('article', null,
            h('div', { className: 'row' },
              h(Icon, { size: 24 }),
              h('h2', null, title()),
              h('span', { className: 'badge' }, 'GPT Image 2.6'),
              btn(t('返回会话', 'Back to chat'), leave, { disabled: false })),
            h('div', { className: 'grid' }, h('div', { className: 'stack' },
              select('model', t('模型', 'Model'), [
                ['gpt-image-2.6-sunburst', 'Sunburst · ' + t('精细', 'Detailed')],
                ['gpt-image-2.6-flare', 'Flare · ' + t('快速', 'Fast')]
              ]),
              h('label', null, editing ? t('修改说明', 'Edit instructions') : t('画面描述', 'Prompt'),
                h('textarea', {
                  value: s.prompt, maxLength: 32000, disabled: s.busy,
                  onChange: e => update({ prompt: e.target.value }),
                  placeholder: editing
                    ? t('想改哪里？哪些细节需要保留？', 'What should change or stay?')
                    : t('描述主体、构图、光线与风格…', 'Describe the subject, framing, light and style…')
                })),
              h('div', { className: 'row' },
                h('input', { type: 'file', hidden: true, ref: upload, accept: 'image/png,image/jpeg,image/webp', onChange: file }),
                btn(t('＋ 参考图', '＋ Reference'), () => upload.current.click()),
                image && btn(t('新画布', 'New canvas'), () => update({ ...clear, prompt: '' }))),
              h('div', { className: 'params' },
                select('size', t('尺寸', 'Size'), [auto, ...['1024x1024', '1536x1024', '1024x1536', '2048x2048'].map(value => [value, value.replace('x', ' × ')])]),
                select('quality', t('画质', 'Quality'), [...levels, auto]),
                select('complexity', t('复杂度', 'Complexity'), levels),
                h('label', null, t('输出', 'Output'), h('select', { disabled: true }, h('option', null, 'PNG')))),
              btn(s.busy ? t('处理中…', 'Working…') : editing ? t('应用修改', 'Apply edit') : t('生成图片', 'Generate image'),
                prepareGenerate, {
                  className: 'primary',
                  disabled: s.busy || s.configured !== true || !s.prompt.trim() || !!(s.mark && !s.painted)
                }),
              s.busy && h('progress', { 'aria-label': t('处理中', 'Working') }),
              h('small', null, t(
                '提交后将提示词和所选图片发送至 OpenAI，按 API 用量计费。结果、提示词和用量记录保存在本机。',
                'Sends your prompt and selected images to OpenAI. API charges apply. Results, prompts and usage records are saved locally.'
              )),
              s.configured === false && h('small', { className: 'err' }, errors.credential),
              errorText && h('small', { className: 'err', role: 'alert' }, errorText)),
              h('div', { className: 'stack' },
                h('div', { className: 'stage' }, image
                  ? h('div', { style: { position: 'relative', maxWidth: '100%' } },
                    h('img', {
                      src: image, ref: picture, alt: t('图片预览', 'Preview'),
                      onLoad: event => update({
                        natural: { width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight },
                        painted: null
                      }),
                      onError: () => update({ ...clear, error: 'invalid' })
                    }),
                    s.mark && s.natural && h('canvas', {
                      ref: paint, width: s.natural.width, height: s.natural.height,
                      tabIndex: 0, role: 'application',
                      'aria-label': t('局部修改选区画布。使用指针涂抹要修改的区域；无法使用指针时可点击取消选区并整图修改。', 'Edit selection canvas. Paint with a pointer. Keyboard users can cancel the selection and edit the whole image.'),
                      onKeyDown: e => { if (e.key === 'Escape') update({ mark: false, painted: null }) },
                      onPointerDown: e => {
                        e.currentTarget.setPointerCapture(e.pointerId)
                        last.current = []
                        stroke(e)
                      },
                      onPointerMove: stroke, onPointerUp: finishStroke, onPointerCancel: finishStroke
                    }))
                  : h('div', null, h(Icon, { size: 42 }),
                    h('small', null, t('生成图片，或上传参考图开始编辑', 'Generate or add a reference to begin')))),
                image && h('div', { className: 'row' },
                  current && h('a', { href: image, download: current.id + '.png' }, t('下载 PNG', 'Download PNG')),
                  current && !editing && btn(t('继续编辑', 'Continue editing'), () => update({ edit: true, prompt: '' })),
                  editing && btn(s.mark ? t('取消选区', 'Clear selection') : t('局部修改', 'Edit area'), () => {
                    if (s.natural) update({ mark: !s.mark, painted: null })
                  }, { disabled: s.busy || (!s.mark && !s.natural) })),
                s.mark && h('small', null, t(
                  '在预览上涂抹要修改的区域，再描述修改内容。也可以取消选区，直接整图修改。',
                  'Paint the area to change, then describe the edit. You can also cancel the selection and edit the whole image.'
                )),
                current && h('small', { className: 'meta' },
                  current.prompt, h('br'),
                  current.model, ' · ', current.size, ' · ', current.usage?.total_tokens ?? '—', ' tokens', h('br'),
                  t('本地图库 · 自动保存', 'Local gallery · auto-saved')))),
            current && !s.multi && (canReveal || canTrash) && h('div', { className: 'row actions' },
              canReveal && btn(t('在 Finder 中显示', 'Show in Finder'), () => manage('reveal', [current.id])),
              canTrash && btn(t('删除当前图片', 'Delete current image'), () => setPendingDelete([current.id]), { className: 'err' })),
            h('div', { className: 'row' },
              h('h3', null, t('历史图库', 'Gallery'), ' · ', s.items.length),
              btn(t('刷新', 'Refresh'), () => { setNotice(''); refresh() }),
              canTrash && (s.items.length > 0 || s.multi) && btn(
                s.multi ? t('退出多选', 'Done') : t('多选', 'Select'),
                () => { setNotice(''); update({ multi: !s.multi, picked: [] }) }),
              s.multi && btn(t('删除所选', 'Delete selected') + ' (' + s.picked.length + ')',
                () => setPendingDelete(s.picked), { disabled: s.busy || !s.picked.length, className: 'err' }),
              canTrash && !s.multi && s.items.length > 0 && btn(t('清空图库', 'Clear gallery'),
                () => setPendingDelete(s.items.map(item => item.id)), { className: 'err' })),
            s.items.length > 0 && !canTrash && h('small', null, t(
              '当前系统仅支持生成与下载；图库删除和 Finder 定位目前仅支持 macOS。',
              'Generation and download work here. Gallery deletion and Finder reveal currently require macOS.'
            )),
            pendingDelete && h('dialog', {
              ref: deleteDialog, onCancel: () => setPendingDelete(null),
              'aria-labelledby': 'gptimg-delete-title'
            },
              h('h3', { id: 'gptimg-delete-title' }, t(`将 ${pendingDelete.length} 张图片移入废纸篓？`, `Move ${pendingDelete.length} images to Trash?`)),
              h('p', null, t(
                '原图及对应的提示词、用量记录将一起移走。聊天记录不变。可在 Mac 废纸篓中恢复。',
                'Images, prompts and usage records will move together. Chat history stays. Restore from Mac Trash.'
              )),
              h('div', { className: 'row' },
                btn(t('取消', 'Cancel'), () => setPendingDelete(null), { autoFocus: true }),
                btn(t('确认移入废纸篓', 'Move to Trash'), () => manage('trash', pendingDelete), { className: 'err' }))),
            pendingGenerate && h('dialog', {
              ref: generateDialog, onCancel: () => setPendingGenerate(false),
              'aria-labelledby': 'gptimg-generate-title'
            },
              h('h3', { id: 'gptimg-generate-title' }, editing ? t('确认提交付费修改？', 'Submit this paid edit?') : t('确认生成这张图片？', 'Generate this image?')),
              h('p', null, t(
                '将把提示词和所选图片发送给 OpenAI。请确认当前 API 账户可受理 GPT Image 2.6 调用，费用按实际用量由 OpenAI 收取。',
                'Your prompt and selected images will be sent to OpenAI. GPT Image 2.6 access and API charges depend on your OpenAI account.'
              )),
              h('div', { className: 'row' }, h('small', null, `${modelLabel} · ${s.quality} · ${s.complexity} · ${s.size}`)),
              h('div', { className: 'row', style: { marginTop: 18 } },
                btn(t('取消', 'Cancel'), () => setPendingGenerate(false), { autoFocus: true }),
                btn(t('确认生成（付费）', 'Confirm paid generation'), create, { className: 'primary' }))),
            h('div', { role: 'status', className: 'notice' }, notice),
            h('small', null, t('当前图库 Token 合计（仅现存作品，删除后相应减少，不代表账单）', 'Tokens across this gallery only (deleted works are excluded; not a bill)'),
              ' · ', stats.length, '/', s.items.length, ' · ',
              t('输入', 'Input'), ' ', sum('input_tokens'), ' · ',
              t('输出', 'Output'), ' ', sum('output_tokens'), ' · ',
              t('总计', 'Total'), ' ', sum('total_tokens'), ' tokens'),
            h('div', { className: 'gallery' }, s.items.map(item => {
              const picked = s.picked.includes(item.id)
              return btn(h(R.Fragment, null,
                h('img', { src: URL_BASE + '?id=' + item.id, loading: 'lazy', alt: item.prompt }),
                h('small', null, s.multi ? (picked ? '☑ ' : '☐ ') : '', item.prompt)), event => {
                setNotice('')
                if (s.multi) {
                  return update({ picked: picked ? s.picked.filter(id => id !== item.id) : [...s.picked, item.id] })
                }
                event.currentTarget.closest('.gptimg')?.scrollTo(0, 0)
                update({ ...clear, selected: item.id, prompt: item.prompt })
              }, {
                key: item.id,
                title: new Date(item.time).toLocaleString() + ' · ' + item.prompt,
                'aria-pressed': s.multi ? picked : item.id === s.selected
              })
            }))
          ))
        }

        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: SLOT_ID }, Page))
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name: 'sidebar.panellist', id: SLOT_ID, label: title, order: 25 }, Icon))
        ctx.effect(() => () => { leave(); life.abort(); listeners.clear() })
      }
    }
  }
})
