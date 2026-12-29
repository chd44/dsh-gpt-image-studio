window.__ModuleLoader__.load({
  id: 'dsh-gpt-image-studio',
  factory(require) {
    const R = require('react')
    const h = R.createElement
    const SLOT_ID = 'dsh-gpt-image-studio:studio'
    const URL_BASE = '/dsh-gpt-image-studio'
    const MAX_REFERENCE_BYTES = 16 * 1024 * 1024
    const MAX_REFERENCE_PIXELS = 16000000
    const MAX_REFERENCE_DATA_URL = 22369680
    const requestHeaders = action => ({ 'Content-Type': 'application/json', 'X-DSH-Image': action })
    const css = `
    /* Keep the palette scoped to the panel. DSH can override the OS theme. */
    .gptimg {
      --u-bg:#edf1f8; --u-text:#192438; --u-mut:#475972; --u-panel:rgb(255 255 255 / .69);
      --u-field:rgb(255 255 255 / .82); --u-line:#c9d4e3; --u-hov:#edf4ff;
      --u-acc:#0764cf; --u-on-acc:white; --u-focus:#055aba; --u-ok:#09664b;
      --u-bad-t:#ad2532; --u-warn-t:#925615; --u-r:20px; --control:10px;
      --edge:rgb(255 255 255 / .95); --surface:#fff; --stage:#eef2f8; --dot:#ccd6e2;
      --shadow:0 10px 32px #2542650c, inset 0 1px #fff;
      --wash:radial-gradient(ellipse 65% 66% at 0 0,#c4e3ff,transparent),
        radial-gradient(ellipse 70% 58% at 96% 0,#f9deee,transparent),
        radial-gradient(ellipse 62% 42% at 68% 100%,#fcebd6aa,transparent);
      height:100%; overflow:auto; container-type:inline-size; color-scheme:light;
      font:14px/1.5 -apple-system,BlinkMacSystemFont,"PingFang SC",system-ui,sans-serif;
      background:var(--wash) var(--u-bg); color:var(--u-text); overflow-wrap:anywhere;
    }
    body[data-ds-dark-theme] .gptimg {
      color-scheme:dark;
      --u-bg:#0d0d12; --u-text:#ececf1; --u-mut:#b2b4c5; --u-panel:rgb(26 26 33 / .95);
      --u-field:#121219; --u-line:#393946; --u-hov:#2c2b3d;
      --u-acc:#7351ef; --u-focus:#b7a6ff; --u-ok:#69dbb4; --u-bad-t:#ff939f;
      --u-warn-t:#ffcb7a; --u-r:14px; --control:8px; --edge:#33323e;
      --surface:#1c1c24; --stage:#101016; --dot:#2b2c36;
      --shadow:0 15px 32px #0002,inset 0 1px #ffffff09;
      --wash:radial-gradient(ellipse 64% 50% at 28% 0,#7856fa24,transparent);
    }
    .gptimg * {box-sizing:border-box; min-width:0}
    .gptimg article {max-width:1550px; margin:auto; padding:0 clamp(14px,2.4cqw,40px) 24px}
    .gptimg .row {display:flex; align-items:center; gap:9px; flex-wrap:wrap}
    .gptimg .stack {display:flex; flex-direction:column; gap:14px}
    .gptimg h2,.gptimg h3 {margin:0; color:inherit; line-height:1.35; font-weight:650}
    .gptimg h2 {font-size:22px; letter-spacing:-.5px}
    .gptimg h3 {font-size:15px; margin-right:auto}
    .gptimg svg {flex:none; display:block}
    .gptimg small {display:block; font-size:12px; color:var(--u-mut); line-height:1.6; text-wrap:pretty}
    .gptimg .top {padding:20px 0; gap:12px}
    .gptimg .logo {display:grid; place-items:center; padding:6px; border-radius:var(--control);
      color:var(--u-on-acc); background:var(--u-acc); box-shadow:0 4px 10px color-mix(in srgb,var(--u-acc) 18%,transparent)}
    .gptimg .version {color:var(--u-mut); font-size:13px; border-left:1px solid var(--u-line); padding-left:12px}
    .gptimg .push {margin-left:auto}
    .gptimg .grid {display:grid; grid-template-columns:clamp(300px,26cqw,362px) minmax(0,1fr); gap:16px}
    .gptimg :is(.panel,.section) {border:1px solid var(--edge); border-radius:var(--u-r); background:var(--u-panel);
      box-shadow:var(--shadow); padding:18px}
    .gptimg .panel {-webkit-backdrop-filter:blur(20px) saturate(135%); backdrop-filter:blur(20px) saturate(135%)}
    .gptimg :is(button,select,textarea,a) {margin:0; font:inherit; font-size:13px; color:inherit; line-height:1.5;
      border:1px solid var(--u-line); border-radius:var(--control); background:var(--u-field); padding:8px 11px;
      text-decoration:none; cursor:pointer; max-width:100%; min-height:38px}
    .gptimg :is(button,a) {display:inline-flex; align-items:center; justify-content:center; gap:6px; font-weight:550}
    .gptimg .quiet {background:transparent; border-color:transparent; padding:6px; color:var(--u-mut)}
    .gptimg :is(button:enabled,a,summary):hover {background:var(--u-hov); border-color:var(--u-focus)}
    .gptimg :focus-visible {outline:3px solid var(--u-focus); outline-offset:2px}
    .gptimg :is(button,select,textarea):disabled {cursor:default; opacity:.62}
    .gptimg label {font-size:13px; font-weight:560}
    .gptimg :is(select,textarea) {display:block; font-weight:400; width:100%; margin-top:6px}
    .gptimg textarea {resize:vertical; cursor:text; min-height:112px; font-size:14px; padding:11px; line-height:1.65}
    .gptimg textarea::placeholder {color:var(--u-mut); opacity:1}
    .gptimg .params {display:grid; grid-template-columns:1.24fr 1fr; gap:12px}
    .gptimg .form {gap:11px}
    .gptimg .service .row {margin-top:-6px}
    .gptimg .service select {margin-top:0}
    .gptimg .endpoint {margin-top:5px; font-size:12px}
    .gptimg .fixed-model,.gptimg .providers input {
      display:block; width:100%; margin-top:6px; padding:9px 10px; color:var(--u-text); background:var(--u-field);
      border:1px solid var(--u-line); border-radius:var(--control); font:inherit; font-size:14px; font-weight:400;
    }
    .gptimg .providers input::placeholder {color:var(--u-mut)}
    .gptimg .provider-card {padding:14px; margin:14px 0; border:1px solid var(--u-line); border-radius:var(--control)}
    .gptimg .provider-card[data-active=true] {border-color:var(--u-focus); background:var(--stage)}
    .gptimg .provider-card small,.gptimg .provider-card .row+.row {margin-top:5px}
    .gptimg .providers code {user-select:all; font-size:12px; color:inherit}
    .gptimg .provider-card small+.row,.gptimg .providers form {margin-top:12px}
    .gptimg .providers .service-note {padding:10px; background:var(--u-hov); margin-top:12px; border-radius:var(--control)}
    .gptimg .form .primary {margin-top:auto; min-height:45px; font-size:15px}
    .gptimg button.primary {background:var(--u-acc); color:var(--u-on-acc); border-color:transparent; font-weight:650;
      box-shadow:0 4px 14px color-mix(in srgb,var(--u-acc) 23%,transparent)}
    .gptimg button.primary:enabled:hover {background:color-mix(in srgb,var(--u-acc) 90%,black)}
    .gptimg button.secondary {background:var(--u-text); color:var(--u-bg); border-color:transparent}
    .gptimg button.secondary:enabled:hover {color:var(--u-text)}
    body[data-ds-dark-theme] .gptimg button.secondary {background:#30294c; color:#efeaff; border-color:#7866bc}
    body[data-ds-dark-theme] .gptimg button.secondary:enabled:hover {background:#44376f}
    .gptimg .policy {display:flex; gap:7px; align-items:flex-start}
    .gptimg .policy svg {margin-top:2px}
    .gptimg .err {color:var(--u-bad-t)}
    .gptimg progress {display:block; width:100%; accent-color:var(--u-acc)}
    .gptimg .viewer {padding:14px; gap:12px}
    .gptimg .viewer> .row:first-child {padding:2px 3px}
    .gptimg .saved {color:var(--u-ok); font-size:12px; display:flex; align-items:center; gap:5px}
    .gptimg .stage {
      display:grid; place-items:center; container-type:size; flex:1; min-height:clamp(300px,42vh,560px);
      background:radial-gradient(var(--dot) .85px,transparent 1px) center/15px 15px,var(--stage);
      border-radius:calc(var(--u-r) - 6px); overflow:hidden; text-align:center
    }
    /* The mask and the image must share the exact same box, even for portrait sources. */
    .gptimg .frame {position:relative; max-width:100%}
    .gptimg .stage img {display:block; max-width:100%; max-height:100cqh}
    .gptimg .stage canvas {position:absolute; inset:0; width:100%; height:100%; touch-action:none; cursor:crosshair; opacity:.5}
    .gptimg .empty {display:grid; justify-items:center; gap:8px; padding:12px; max-width:310px}
    .gptimg .empty-art {display:grid; place-items:center; width:92px; height:69px; margin:8px 0 16px; transform:rotate(-6deg);
      border:3px solid var(--surface); border-radius:var(--control); color:var(--u-focus);
      background:linear-gradient(145deg,var(--surface),var(--u-hov)); box-shadow:0 9px 22px #16293e24,9px 7px 0 var(--u-line)}
    .gptimg .empty b {font-size:16px}
    .gptimg .info {font:12px/1.6 ui-monospace,Menlo,monospace; color:var(--u-mut); margin-right:auto}
    .gptimg .meta {border-top:1px solid var(--u-line)}
    .gptimg summary {cursor:pointer; color:var(--u-mut); padding:9px 4px; font-size:13px; min-height:38px}
    .gptimg .meta small {white-space:pre-wrap; max-height:160px; overflow:auto; margin:4px 0 10px}
    .gptimg .library {grid-column:1/-1; gap:10px; padding:14px}
    .gptimg .library h3 {font-size:14px}
    .gptimg .gallery {display:grid; grid-template-columns:repeat(auto-fill,minmax(min(118px,100%),1fr)); gap:10px; padding:5px}
    .gptimg .gallery button {position:relative; padding:0; border:0; overflow:hidden; background:var(--stage); aspect-ratio:1.55; width:100%}
    .gptimg .gallery img {width:100%; height:100%; display:block; object-fit:cover; pointer-events:none}
    .gptimg .gallery button[aria-pressed=true] {box-shadow:0 0 0 2px var(--surface),0 0 0 4px var(--u-focus)}
    .gptimg .gallery button:focus-visible {outline-offset:-4px; outline-color:white; box-shadow:0 0 0 3px var(--u-focus)}
    .gptimg .tick {position:absolute; top:6px; right:6px; display:grid; place-items:center; width:21px; height:21px;
      border-radius:50%; background:#12151bc4; border:2px solid white; color:white}
    .gptimg [aria-pressed=true] .tick {background:var(--u-acc)}
    .gptimg .library-tools {gap:6px}
    .gptimg .gallery:empty,.gptimg .library-tools:empty {display:none}
    .gptimg .library.full {display:grid; grid-template-columns:1fr auto; align-items:center; scroll-margin-block:12px}
    .gptimg .library.full .library-tools {grid-area:1/2}
    .gptimg .library.full .gallery {grid-column:1/-1; grid-template-columns:repeat(auto-fill,minmax(min(170px,100%),1fr))}
    .gptimg .library.full .gallery button {display:block; align-self:start; aspect-ratio:auto; background:var(--u-field); text-align:left}
    .gptimg .library.full .gallery img {aspect-ratio:1.45; height:auto}
    .gptimg .gallery small {padding:7px 9px; font-weight:400; overflow-wrap:anywhere}
    .gptimg .library.full .gallery button:hover {box-shadow:0 0 0 2px var(--u-focus)}
    @media(hover:hover) and (prefers-reduced-motion:no-preference) {
      .gptimg .gallery img {transition:transform .16s ease}
      .gptimg .library:not(.full) .gallery button:enabled:hover img {transform:scale(1.045)}
    }
    .gptimg .foot {margin:14px 0; padding:8px 2px; gap:10px}
    .gptimg .foot small {flex:1 1 340px}
    .gptimg .foot button {font-size:12px}
    .gptimg .badge {font-size:12px; color:var(--u-mut); border:1px solid var(--u-line); border-radius:999px; padding:2px 8px}
    .gptimg .notice:not(:empty) {padding:10px 14px; border:1px solid var(--u-line); border-radius:var(--control);
      background:var(--u-panel); margin-bottom:14px; font-size:13px}
    .gptimg .section {margin:16px 0}
    .gptimg .section h3 {margin-bottom:8px}
    .gptimg .warning {border-left:4px solid var(--u-warn-t)}
    .gptimg .issue-list {display:flex; flex-direction:column; gap:8px; margin-top:10px}
    .gptimg .recovery {display:grid; grid-template-columns:84px 1fr; gap:12px; align-items:start; padding:10px 0; border-top:1px solid var(--u-line)}
    .gptimg .recovery:first-of-type {border-top:0}
    .gptimg .recovery img {width:84px; height:84px; object-fit:cover; border-radius:var(--control)}
    .gptimg dialog {width:min(520px,92vw); max-height:90vh; overflow:auto; padding:20px; margin:auto;
      background:var(--surface); color:inherit; border:1px solid var(--u-line); border-radius:var(--u-r); box-shadow:var(--shadow)}
    .gptimg dialog::backdrop {background:rgb(6 10 27 / .54)}
    .gptimg dialog p {margin:10px 0 14px; color:var(--u-mut)}
    .gptimg dialog p.err {color:var(--u-bad-t)}
    .gptimg .preview-meta {display:flex; flex-direction:column; gap:4px; margin:10px 0 16px; padding:10px;
      background:var(--stage); border:1px solid var(--u-line); border-radius:var(--control)}
    .gptimg .confirm-media {display:grid; grid-template-columns:1fr; align-items:center; gap:5px 12px; margin:8px 0 12px}
    .gptimg .confirm-media.masked {grid-template-columns:1fr 1fr}
    .gptimg .confirm-media small {grid-column:1/-1}
    .gptimg .confirm-image {position:relative; justify-self:center; max-width:100%}
    .gptimg .confirm-image>img:first-child {display:block; max-width:100%; max-height:180px; border-radius:var(--control)}
    .gptimg .mask-overlay {position:absolute; inset:0; width:100%; height:100%; object-fit:contain; pointer-events:none;
      mix-blend-mode:normal; opacity:.9; filter:drop-shadow(0 0 1px #000) drop-shadow(0 0 2px #fff)}
    .gptimg .mask-preview {display:grid; place-items:center; background:#17212c; border-radius:var(--control); overflow:hidden}
    .gptimg .mask-preview img {display:block; max-width:100%; max-height:180px; filter:brightness(0) invert(1)}
    .gptimg dialog>.row {justify-content:flex-end}
    @media(max-width:520px) {
      .gptimg dialog {padding:14px}
      .gptimg .confirm-media.masked {grid-template-columns:1fr}
      .gptimg .confirm-media.masked img:not(.mask-overlay) {max-height:130px}
    }
    @container(min-width:980px) {
      .gptimg .grid.rail {grid-template-columns:clamp(288px,26cqw,360px) minmax(0,1fr) clamp(142px,12.5cqw,180px)}
      .gptimg .rail .library {grid-column:3; padding:12px 10px; text-align:center}
      .gptimg .rail .library h3 {margin:3px 0 0}
      .gptimg .rail .gallery {grid-template-columns:1fr; align-content:start; flex:1 1 0; height:0; min-height:160px; overflow:auto}
      .gptimg .rail .library-tools {flex-direction:column; align-items:stretch}
    }
    @container(max-width:979px) {
      .gptimg .grid {grid-template-columns:minmax(260px,34%) minmax(0,1fr); gap:12px}
      .gptimg .panel {padding:13px}
      .gptimg .params {gap:8px}
      .gptimg select {padding-left:6px; padding-right:4px}
      .gptimg .library:not(.full) .gallery {display:flex; overflow:auto}
      .gptimg .library:not(.full) .gallery button {flex:0 0 clamp(98px,17cqw,144px)}
      .gptimg .library-tools {justify-content:flex-end}
    }
    @container(max-width:700px) {
      .gptimg article {padding:0 10px 20px}
      .gptimg .grid {grid-template-columns:100%}
      .gptimg .viewer {grid-row:1}
      .gptimg .top {gap:8px; padding:14px 2px}
      .gptimg .top button {padding:6px 8px}
      .gptimg .version {font-size:12px; padding-left:8px}
      .gptimg h2 {font-size:18px}
      .gptimg .stage {min-height:clamp(200px,72cqw,420px)}
      .gptimg .actions {gap:6px}
      .gptimg .actions :is(button,a) {padding:7px 9px}
      .gptimg .foot small {flex-basis:100%}
    }
    @container(max-width:460px) {
      .gptimg .version {display:none}
      .gptimg .actions .info {flex-basis:100%}
      .gptimg .recovery {grid-template-columns:1fr}
      .gptimg .library.full {display:flex; align-items:stretch}
      .gptimg .library.full .gallery {order:1; grid-template-columns:repeat(auto-fill,minmax(min(132px,100%),1fr))}
      .gptimg .library-tools {justify-content:flex-start}
    }
    @container(max-width:320px) {
      .gptimg .params {grid-template-columns:1fr}
      .gptimg .top .logo {display:none}
    }
    `

    const strokes = {
      back: 'M20 12H4m6-6-6 6 6 6',
      add: 'M12 5v14M5 12h14',
      generate: 'M10 4Q11 12 19 13Q11 14 10 22Q9 14 1 13Q9 12 10 4Z M19 1Q19 6 23 6Q19 6 19 10Q19 6 15 6Q19 6 19 1Z',
      lock: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v3',
      check: 'M4 12l5 5L20 6',
      edit: 'M4 16l13-13 4 4-13 13-5 1zM14 6l4 4',
      download: 'M12 3v12m-5-5 5 5 5-5 M4 16v5h16v-5',
      refresh: 'M20 11a8 8 0 1 0-2 7M20 5v6h-6',
      tiles: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z'
    }
    const glyph = name => h(Icon, { name, size: 16 })
    const labeled = (name, label) => h(R.Fragment, null, glyph(name), label)

    function Icon({ size = 20, name }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true
      }, h('path', {
        d: strokes[name] || 'M13 3H6a3 3 0 0 0-3 3v12a3 3 0 0 0 3 3h12a3 3 0 0 0 3-3v-7M3 17l6-6 6 6 3-3 3 3M18 2q.6 3.4 4 4-3.4.6-4 4-.6-3.4-4-4 3.4-.6 4-4Z'
      }))
    }

    function blobToDataUrl(blob) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(reader.result)
        reader.onerror = () => reject(codeError('encode'))
        reader.readAsDataURL(blob)
      })
    }

    function codeError(code) {
      const error = Error(code)
      error.code = code
      return error
    }

    async function sha256Blob(blob) {
      if (!globalThis.crypto?.subtle) throw codeError('encode')
      const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())
      return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('')
    }

    async function normalizeImage(file) {
      const url = URL.createObjectURL(file)
      try {
        const image = new Image()
        image.decoding = 'async'
        image.src = url
        try {
          if (image.decode) await image.decode()
          else await new Promise((resolve, reject) => {
            image.onload = resolve
            image.onerror = () => reject(Error('image-decode'))
          })
        } catch {
          throw codeError('decode')
        }
        const width = image.naturalWidth
        const height = image.naturalHeight
        if (!width || !height || width * height > MAX_REFERENCE_PIXELS) throw codeError('image-size')
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const context = canvas.getContext('2d')
        if (!context) throw codeError('encode')
        context.drawImage(image, 0, 0, width, height)
        const png = await new Promise((resolve, reject) => {
          canvas.toBlob(blob => blob ? resolve(blob) : reject(codeError('encode')), 'image/png')
        })
        if (png.size > MAX_REFERENCE_BYTES) throw codeError('png-size')
        const sha256 = await sha256Blob(png)
        const dataUrl = await blobToDataUrl(png)
        if (typeof dataUrl !== 'string' || dataUrl.length >= MAX_REFERENCE_DATA_URL) throw codeError('png-size')
        return { dataUrl, width, height, sha256 }
      } finally {
        URL.revokeObjectURL(url)
      }
    }

    function draftFromState(state) {
      const current = state.items.find(item => item.id === state.selected)
      const key = state.reference ? (state.referenceHash ? `ref:${state.referenceHash}` : null)
        : current?.imageHash ? `item:${current.id}:${current.imageHash}` : null
      const request = {
        prompt: state.prompt, model: state.model, size: state.size,
        quality: state.quality, complexity: state.complexity
      }
      if (state.providers) {
        request.providerRevision = state.providers.revision
        if (state.providers.active !== 'official') {
          delete request.model
          delete request.complexity
        }
      }
      if (state.reference) request.reference = state.reference
      else if (state.selected && state.edit) {
        request.source = state.selected
        if (state.loadedKey === key && current?.imageHash) request.sourceHash = current.imageHash
      }
      if (state.mark && state.painted) request.mask = state.painted
      return { request, configured: state.configured, referenceHash: state.reference ? state.referenceHash : null }
    }

    function sameDraft(a, b) {
      return !!a && !!b && JSON.stringify(a) === JSON.stringify(b)
    }

    function sourceKeyFor(state) {
      if (state.reference) return state.referenceHash ? `ref:${state.referenceHash}` : null
      const current = state.items.find(item => item.id === state.selected)
      return current?.imageHash ? `item:${current.id}:${current.imageHash}` : null
    }

    function imageSrcFor(state, current) {
      if (state.reference) return state.reference
      if (!current) return null
      return URL_BASE + '?id=' + current.id + (current.imageHash ? '&hash=' + current.imageHash : '')
    }

    return {
      inject: ['slots', 'layout', 'locale'],
      apply(ctx) {
        const t = (zh, en) => ctx.locale.getLocale().active.startsWith('zh') ? zh : en
        const title = () => t('光绘 · Beta 5', 'GPT Image Studio')
        const leave = () => {
          if (ctx.layout.panelInfo.getSnapshot().activePanelId === SLOT_ID) ctx.layout.selectPanel(null)
        }
        let state = {
          items: [], issues: [], requests: [], recoveries: [], journalIssues: [],
          capabilities: { trash: false, reveal: false }, credentialError: null,
          configured: null, picked: [], multi: false,
          prompt: '', model: 'gpt-image-2.6-sunburst', size: 'auto', quality: 'high',
          complexity: 'high', busy: false, preparing: false, natural: null,
          reference: null, referenceName: '', referenceHash: null, loadedKey: null,
          selected: null, edit: false, mark: false, painted: null,
          prepared: null, drawing: false, draftError: null, requestError: null,
          requestId: null, systemError: null, submittedDraft: null, receiptNotice: ''
        }
        let version = 0
        let operationSeq = 0
        const clearImage = {
          reference: null, referenceName: '', referenceHash: null, loadedKey: null,
          edit: false, selected: null, mark: false, painted: null, natural: null, drawing: false
        }
        const clearDraftFields = { ...clearImage, prepared: null, draftError: null }
        const listeners = new Set()
        const subscribe = fn => { listeners.add(fn); return () => listeners.delete(fn) }
        const update = patch => { state = { ...state, ...patch }; listeners.forEach(fn => fn()) }
        const life = new AbortController()

        async function api(options = {}) {
          const { query, reconcileId, ...fetchOptions } = options
          let url = URL_BASE
          if (query) url += '?' + new URLSearchParams(query)
          let response
          try {
            response = await fetch(url, { ...fetchOptions, signal: life.signal })
          } catch (cause) {
            const error = Error('network')
            error.code = 'network'
            error.cause = cause
            if (reconcileId) error.requestId = reconcileId
            throw error
          }
          let text
          try {
            text = await response.text()
          } catch (cause) {
            const error = Error('receipt')
            error.code = 'receipt'
            error.cause = cause
            if (reconcileId) error.requestId = reconcileId
            throw error
          }
          let data = null
          let parsed = false
          try { data = text ? JSON.parse(text) : null; parsed = !!data } catch { /* DSH auth can return plain text */ }
          if (!response.ok) {
            const error = Error(data?.error || (response.status === 401 || response.status === 403 ? 'access' : 'local'))
            error.code = data?.error || (response.status === 401 || response.status === 403 ? 'access' : 'local')
            if (data?.requestId) error.requestId = data.requestId
            if (reconcileId && !error.requestId) error.requestId = reconcileId
            error.status = response.status
            throw error
          }
          if (!data) {
            const error = Error('receipt')
            error.code = 'receipt'
            if (reconcileId) error.requestId = reconcileId
            error.parsed = parsed
            throw error
          }
          return data
        }

        function cancelPrepared(grant) {
          if (!grant) return
          api({ method: 'POST', headers: requestHeaders('cancel'), body: JSON.stringify({ authorizationId: grant.authorizationId }) }).catch(() => {})
        }

        function closePrepared() {
          const prepared = state.prepared
          if (!prepared) return
          update({ prepared: null })
          cancelPrepared(prepared)
        }

        async function refresh() {
          const current = ++version
          const oldPrepared = state.prepared
          if (oldPrepared) update({ prepared: null })
          cancelPrepared(oldPrepared)
          try {
            const data = await api()
            if (current !== version) return
            const ids = new Set(data.items.map(item => item.id))
            const removed = state.selected && !ids.has(state.selected)
            const oldItem = state.items.find(item => item.id === state.selected)
            const newItem = data.items.find(item => item.id === state.selected)
            const changed = oldItem && newItem && oldItem.imageHash !== newItem.imageHash
            const patch = {
              ...data, systemError: null,
              picked: state.picked.filter(id => ids.has(id))
            }
            if (state.reference) {
              // A selected gallery item is not the active base while an
              // uploaded reference is displayed; do not invalidate its preview.
              if (removed) patch.selected = null
            } else if (removed) {
              patch.selected = null
              patch.edit = false
              patch.mark = false
              patch.painted = null
              patch.natural = null
              patch.loadedKey = null
              patch.drawing = false
              if (state.edit) patch.draftError = 'invalid-source'
            } else if (changed) {
              patch.mark = false
              patch.painted = null
              patch.natural = null
              patch.loadedKey = null
              patch.drawing = false
            }
            const pendingId = state.requestId
            if (pendingId) {
              const request = data.requests.find(item => item.id === pendingId)
              if (request?.status === 'saved') {
                const item = data.items.find(entry => entry.id === pendingId)
                if (item) {
                  const unchanged = state.submittedDraft && sameDraft(draftFromState(state), state.submittedDraft)
                  if (unchanged) {
                    Object.assign(patch, clearDraftFields, {
                      prompt: '', selected: item.id, requestError: null, requestId: null,
                      submittedDraft: null,
                      receiptNotice: t(
                        '此前的请求已完成并保存为本地作品，草稿已清空。没有重复发送。',
                        'The earlier request finished and was saved locally; the draft was cleared. Nothing was sent twice.'
                      )
                    })
                  } else {
                    Object.assign(patch, {
                      requestError: null, requestId: null, submittedDraft: null,
                      receiptNotice: t(
                        '先前的请求已保存为本地作品；你的新草稿已保留。',
                        'The earlier request was saved locally; your new draft was kept.'
                      )
                    })
                  }
                } else {
                  Object.assign(patch, {
                    requestError: 'local', requestId: pendingId,
                    receiptNotice: t(
                      '请求记录显示已保存，但对应作品文件当前不可读取。请刷新并检查图库，不要立即重新生成。',
                      'The request journal says saved, but the work files are not readable right now. Refresh and inspect the gallery before generating again.'
                    )
                  })
                }
              } else if (request?.status === 'in_flight') {
                Object.assign(patch, { requestError: 'in_flight', requestId: pendingId })
              } else if (request && ['failed', 'save_failed', 'unknown', 'cancelled'].includes(request.status)) {
                const code = request.status === 'save_failed' ? 'save'
                  : request.status === 'failed' ? (request.error || 'failed') : request.status
                Object.assign(patch, {
                  requestError: code, requestId: pendingId, submittedDraft: null,
                  receiptNotice: ''
                })
              } else if (!request) {
                Object.assign(patch, { requestError: 'receipt', requestId: pendingId })
              }
            }
            update(patch)
            return data
          } catch (error) {
            if (current === version) update({ systemError: error.code || 'local' })
            return null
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
          const activePointer = R.useRef(null)
          const beforeStroke = R.useRef(null)
          const paintedBefore = R.useRef(null)
          const uploadSeq = R.useRef(0)
          const deleteDialog = R.useRef()
          const generateDialog = R.useRef()
          const purgeDialog = R.useRef()
          const prepareButton = R.useRef()
          const pageTitle = R.useRef()
          const pendingFocus = R.useRef(null)
          const deleteReturnFocus = R.useRef(null)
          const purgeReturnFocus = R.useRef(null)
          const pollAttempts = R.useRef(0)
          const alive = R.useRef(true)
          const [expanded, setExpanded] = R.useState(false)
          const [pendingDelete, setPendingDelete] = R.useState(null)
          const [pendingPurge, setPendingPurge] = R.useState(false)
          const [notice, setNotice] = R.useState('')

          R.useEffect(() => { if (s.receiptNotice) setNotice('') }, [s.receiptNotice])

          R.useEffect(() => {
            alive.current = true
            refresh()
            return () => {
              alive.current = false
              ++version
              ++operationSeq
              ++uploadSeq.current
              const recent = latest.current
              if (recent.prepared) cancelPrepared(recent.prepared)
              activePointer.current = null
              beforeStroke.current = null
              last.current = null
              const selectedExists = recent.selected && recent.items.some(item => item.id === recent.selected)
              const keepReference = !!recent.reference
              const keepSelected = !keepReference && selectedExists ? recent.selected : selectedExists ? recent.selected : null
              const keepImage = keepReference || !!keepSelected
              update({
                prepared: null, busy: false, preparing: false, drawing: false,
                mark: false, painted: null,
                reference: recent.reference, referenceName: recent.referenceName, referenceHash: recent.referenceHash,
                selected: keepSelected,
                edit: !!recent.edit && keepImage,
                natural: keepImage ? recent.natural : null,
                loadedKey: keepImage ? recent.loadedKey : null,
                draftError: ['invalid', 'invalid-source'].includes(recent.draftError) ? recent.draftError : null,
              })
            }
          }, [])

          R.useEffect(() => {
            const dialog = deleteDialog.current
            if (pendingDelete && dialog && !dialog.open) dialog.showModal()
            if (!pendingDelete && dialog?.open) dialog.close()
          }, [pendingDelete])

          R.useEffect(() => {
            const dialog = purgeDialog.current
            if (pendingPurge && dialog && !dialog.open) dialog.showModal()
            if (!pendingPurge && dialog?.open) dialog.close()
          }, [pendingPurge])

          function restoreFocus(target) {
            const candidate = target?.isConnected ? target : null
            if (candidate && !candidate.disabled) {
              pendingFocus.current = null
              candidate.focus()
              return
            }
            pendingFocus.current = candidate ?? prepareButton.current ?? pageTitle.current
          }

          R.useEffect(() => {
            if (s.busy) return
            const target = pendingFocus.current
            if (!target) return
            pendingFocus.current = null
            if (target.isConnected && !target.disabled) target.focus()
            else if (pageTitle.current?.isConnected) pageTitle.current.focus()
          }, [s.busy])

          const pollingActive = !s.busy && (
            s.requests.some(request => request.status === 'in_flight') ||
            s.requestError === 'in_flight' || s.requestError === 'receipt'
          )
          R.useEffect(() => {
            pollAttempts.current = 0
            if (!pollingActive) return
            const timer = setInterval(() => {
              if (document.visibilityState === 'visible' && pollAttempts.current < 60) {
                pollAttempts.current++
                refresh()
              }
            }, 2000)
            return () => clearInterval(timer)
          }, [pollingActive, s.requestId])

          R.useEffect(() => {
            const onVisible = () => { if (document.visibilityState === 'visible') refresh() }
            document.addEventListener('visibilitychange', onVisible)
            window.addEventListener('focus', onVisible)
            return () => {
              document.removeEventListener('visibilitychange', onVisible)
              window.removeEventListener('focus', onVisible)
            }
          }, [])

          R.useEffect(() => {
            const dialog = generateDialog.current
            if (s.prepared && dialog && !dialog.open) dialog.showModal()
            if (!s.prepared && dialog?.open) {
              dialog.close()
              const target = prepareButton.current
              if (target?.isConnected && !target.disabled) target.focus()
            }
          }, [s.prepared])

          R.useEffect(() => {
            if (s.prepared && !sameDraft(draftFromState(s), s.prepared.draft)) closePrepared()
          }, [s.prompt, s.model, s.size, s.quality, s.complexity, s.reference, s.referenceHash, s.selected, s.edit, s.mark, s.painted, s.configured, s.providers?.revision, s.loadedKey, s.prepared])

          // If the canvas disappears while a pointer is still down, roll back
          // that stroke and release the drawing lock so a remounted canvas works.
          R.useEffect(() => () => {
            if (activePointer.current === null) return
            activePointer.current = null
            beforeStroke.current = null
            last.current = null
            if (alive.current) update({ painted: paintedBefore.current, drawing: false })
          }, [s.mark, s.natural, s.selected, s.reference])

          const activeBusy = s.busy || s.preparing
          const busy = activeBusy || s.drawing
          const btn = (label, onClick, props = {}) => h('button', { type: 'button', onClick, disabled: busy, ...props }, label)
          const current = s.items.find(item => item.id === s.selected)
          const displayKey = sourceKeyFor(s)
          const image = imageSrcFor(s, current)
          const editing = !!s.reference || (!!s.selected && s.edit)
          const previewReady = !image || (!!displayKey && s.loadedKey === displayKey && !!s.natural)
          const hasInFlight = s.requests.some(request => request.status === 'in_flight')
          const hasUnknown = s.requests.some(request => request.status === 'unknown')
          const imageBlocked = [
            'invalid', 'file-size', 'file-type', 'decode', 'image-size', 'png-size', 'encode',
            'mask-base', 'invalid-source'
          ].includes(s.draftError)
          const canGenerate = !busy && s.configured === true && !hasInFlight && !imageBlocked &&
            !!s.prompt.trim() && !(s.mark && !s.painted) && (!editing || previewReady)
          const modelLabel = model => model === 'gpt-image-2.6-sunburst' ? 'Sunburst' : model === 'gpt-image-2.6-flare' ? 'Flare' : model

          const select = (field, label, options) => h('label', null, label,
            h('select', { value: s[field], disabled: busy || !!s.prepared, onChange: e => update({ [field]: e.target.value }) },
              options.map(([key, value]) => h('option', { key, value: key }, value))))
          const levels = [['high', t('高', 'High')], ['medium', t('中', 'Medium')], ['low', t('低', 'Low')]]
          const auto = ['auto', t('自动', 'Auto')]
          const statusLabel = status => ({
            in_flight: t('处理中', 'In flight'), unknown: t('结果未知', 'Result unknown'),
            save_failed: t('图片已生成但保存失败', 'Generated, but saving failed'),
            saved: t('已保存', 'Saved'), failed: t('请求被拒绝', 'Rejected'),
            cancelled: t('未发送', 'Not sent')
          })[status] || status
          const issueLabel = status => ({
            missing_image: t('缺少图片', 'Missing image'), invalid_metadata: t('元数据损坏', 'Damaged record'),
            invalid_image: t('图片已损坏', 'Invalid image'), orphan_image: t('只有图片，缺少记录', 'Image without a record'),
            unsafe: t('文件类型异常', 'Unexpected file type'), missing_entry: t('条目已不存在', 'Entry missing')
          })[status] || status

          async function manage(action, ids) {
            if (state.busy || state.preparing || state.drawing || !ids.length) return
            const op = ++operationSeq
            ++version
            update({ busy: true, prepared: null, drawing: false })
            setPendingDelete(null)
            setNotice('')
            try {
              const result = await api({ method: 'POST', headers: requestHeaders(action), body: JSON.stringify({ ids, confirmed: action === 'trash' }) })
              if (!alive.current || operationSeq !== op) return
              const complete = result.results.filter(item => item.status === (action === 'trash' ? 'trashed' : 'revealed')).length
              if (action === 'trash') {
                const uncertain = result.results.filter(item => item.status === 'uncertain').length
                const failed = ids.length - complete - uncertain
                const parts = []
                if (complete) parts.push(t(`${complete} 项已移入废纸篓`, `${complete} moved to Trash`))
                if (failed) parts.push(t(`${failed} 项失败`, `${failed} failed`))
                if (uncertain) parts.push(t(`${uncertain} 项系统响应异常、结果未知`, `${uncertain} system response was uncertain`))
                setNotice(parts.join(t('；', '; ')) + t('。请求日志、恢复副本与聊天记录不会随此操作删除；请刷新核对实际状态。', '. Request journals, recovery copies and chat history are not deleted by this action; refresh to verify the actual state.'))
              } else if (result.count === 0) {
                setNotice(t('无法定位原图，请刷新后检查该作品。', 'Could not reveal the image. Refresh and inspect it.'))
              }
              await refresh()
            } catch (error) {
              if (!alive.current || operationSeq !== op) return
              setNotice(error.code === 'platform'
                ? t('当前系统不支持该图库操作。', 'This gallery action is unavailable on this platform.')
                : t('图库操作失败，请刷新并检查状态。', 'Gallery action failed. Refresh and inspect the state.'))
            } finally {
              if (alive.current && operationSeq === op) update({ busy: false })
            }
          }

          function askDelete(ids) {
            deleteReturnFocus.current = document.activeElement
            setPendingDelete(ids)
          }

          function askPurge() {
            purgeReturnFocus.current = document.activeElement
            setPendingPurge(true)
          }

          async function purgeLogs() {
            if (state.busy || state.preparing || state.drawing) return
            const op = ++operationSeq
            ++version
            setPendingPurge(false)
            setNotice('')
            update({ busy: true, prepared: null, drawing: false })
            try {
              const result = await api({ method: 'POST', headers: requestHeaders('purge-local'), body: '{}' })
              if (!alive.current || operationSeq !== op) return
              await refresh()
              if (!alive.current || operationSeq !== op) return
              const incomplete = result.results.filter(item => ['failed', 'partial'].includes(item.status)).length
              setNotice(incomplete
                ? t(
                  `已清理 ${result.count} 条本地请求日志；另有 ${incomplete} 条删除失败或部分失败，请检查权限后重试。恢复副本、未决、保存失败记录和图库作品均保留。`,
                  `Removed ${result.count} local request log(s); ${incomplete} deletion(s) failed or were partial—check permissions and retry. Recovery copies, unresolved/save-failed records and gallery works were retained.`
                )
                : t(
                  `已清理 ${result.count} 条已结束的本地请求日志；未决、保存失败、恢复副本和图库作品均保留。`,
                  `Removed ${result.count} finished local request log(s); unresolved, save-failed, recovery copies and gallery works were retained.`
                ))
            } catch (error) {
              if (!alive.current || operationSeq !== op) return
              setNotice(t('本地日志清理失败；未决请求记录不会被删除。', 'Local log cleanup failed; unresolved request records were not deleted.'))
            } finally {
              if (alive.current && operationSeq === op) update({ busy: false })
            }
          }

          async function retrySave(id) {
            if (state.busy || state.preparing || state.drawing) return
            const op = ++operationSeq
            ++version
            update({ busy: true, requestError: null, requestId: null })
            setNotice('')
            try {
              const repaired = await api({ method: 'POST', headers: requestHeaders('retry-save'), body: JSON.stringify({ id }) })
              if (!alive.current || operationSeq !== op) return
              await refresh()
              if (!alive.current || operationSeq !== op) return
              const suffix = repaired?.journalUpdated === false
                ? t(' 请求日志暂未更新，刷新后会按可验证作品核对状态。', ' The request journal could not be updated; status will be derived from the verified item on refresh.')
                : ''
              const metadata = repaired?.metadataMissing
                ? t(' 提示词等元数据已丢失，仅恢复了可验证的图片。', ' Prompt metadata was missing; only the verified image was recovered.')
                : ''
              setNotice(t('已恢复保存，没有重新请求图片服务。', 'Saved locally without another image request.') + suffix + metadata)
            } catch (error) {
              if (!alive.current || operationSeq !== op) return
              update({ requestError: error.code || 'save' })
            } finally {
              if (alive.current && operationSeq === op) update({ busy: false })
            }
          }

          async function chooseFile(event) {
            const input = event.target
            const file = input.files[0]
            input.value = ''
            if (!file || busy) return
            const seq = ++uploadSeq.current
            const previous = latest.current
            if (previous.prepared) cancelPrepared(previous.prepared)
            // Any new selection attempt invalidates the old image first. A
            // failed replacement can therefore never fall back to the previous
            // file or submit under the old confirmation.
            update({ ...clearImage, draftError: null, busy: true, preparing: false })
            if (file.size > MAX_REFERENCE_BYTES) {
              update({ busy: false, draftError: 'file-size' })
              return
            }
            if (!/^image\/(png|jpeg|webp)$/.test(file.type)) {
              update({ busy: false, draftError: 'file-type' })
              return
            }
            try {
              const normalized = await normalizeImage(file)
              if (seq !== uploadSeq.current || !alive.current) return
              update({
                busy: false, reference: normalized.dataUrl, referenceName: file.name,
                referenceHash: normalized.sha256,
                draftError: null
              })
            } catch (error) {
              if (seq === uploadSeq.current && alive.current) update({ busy: false, draftError: error.code || 'invalid' })
            }
          }

          function pointOnCanvas(canvas, event) {
            const box = canvas.getBoundingClientRect()
            return [
              (event.clientX - box.left) * canvas.width / box.width,
              (event.clientY - box.top) * canvas.height / box.height
            ]
          }

          function drawSegment(point) {
            const canvas = paint.current
            if (!canvas) return
            const context = canvas.getContext('2d')
            context.strokeStyle = getComputedStyle(canvas).getPropertyValue('--dsw-alias-brand-primary')
            const box = canvas.getBoundingClientRect()
            const screenWidth = box.width || canvas.width
            context.lineWidth = Math.max(
              1, Math.min(canvas.width, canvas.height) / 12, 16 * canvas.width / screenWidth
            )
            context.lineCap = 'round'
            context.beginPath()
            const from = last.current?.length ? last.current : [point[0] + 0.01, point[1]]
            context.moveTo(from[0], from[1])
            context.lineTo(point[0], point[1])
            context.stroke()
            last.current = point
          }

          function cancelStroke(canvas) {
            if (activePointer.current === null) return
            if (beforeStroke.current) canvas.getContext('2d')?.putImageData(beforeStroke.current, 0, 0)
            activePointer.current = null
            beforeStroke.current = null
            last.current = null
            update({ painted: paintedBefore.current, drawing: false })
          }

          function pointerDown(event) {
            if (s.busy || !s.mark || activePointer.current !== null) return
            if (event.pointerType === 'mouse' && event.button !== 0) return
            const canvas = event.currentTarget
            const context = canvas.getContext('2d')
            if (!context) return
            activePointer.current = event.pointerId
            paintedBefore.current = s.painted
            beforeStroke.current = context.getImageData(0, 0, canvas.width, canvas.height)
            update({ drawing: true })
            last.current = null
            try { canvas.setPointerCapture(event.pointerId) } catch { /* capture is best effort */ }
            drawSegment(pointOnCanvas(canvas, event))
            event.preventDefault()
          }

          function pointerMove(event) {
            if (activePointer.current !== event.pointerId) return
            const coalesced = typeof event.getCoalescedEvents === 'function' ? event.getCoalescedEvents() : []
            for (const item of (coalesced.length ? coalesced : [event])) {
              drawSegment(pointOnCanvas(event.currentTarget, item))
            }
            event.preventDefault()
          }

          function pointerUp(event) {
            if (activePointer.current !== event.pointerId) return
            // A quick drag can end at a position that never produced a move event.
            drawSegment(pointOnCanvas(event.currentTarget, event))
            activePointer.current = null
            beforeStroke.current = null
            last.current = null
            update({
              painted: paint.current?.toDataURL() || null, drawing: false,
              ...(s.draftError === 'invalid-mask' ? { draftError: null } : {})
            })
            event.preventDefault()
          }

          function pointerCancel(event) {
            if (activePointer.current !== event.pointerId) return
            cancelStroke(event.currentTarget)
            event.preventDefault()
          }

          function lostCapture(event) {
            if (activePointer.current === event.pointerId) cancelStroke(event.currentTarget)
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
            return target.toDataURL('image/png')
          }

          async function prepareRequest() {
            if (!canGenerate || state.prepared || state.drawing || activePointer.current !== null) return
            const op = ++operationSeq
            const draft = draftFromState(state)
            if (draft.request.source && !draft.request.sourceHash) return
            const request = { ...draft.request }
            if (draft.request.mask) request.mask = mask()
            // Equality is against the visible painted canvas value, not the
            // derived white/transparent API mask string.
            setNotice('')
            update({ preparing: true, draftError: null, requestError: null, requestId: null, submittedDraft: null, receiptNotice: '' })
            try {
              const grant = await api({ method: 'POST', headers: requestHeaders('prepare'), body: JSON.stringify(request) })
              if (!alive.current || operationSeq !== op) {
                cancelPrepared(grant)
                return
              }
              if (!sameDraft(draft, draftFromState(state))) {
                cancelPrepared(grant)
                update({ preparing: false, draftError: 'stale' })
                await refresh()
                return
              }
              update({ preparing: false, prepared: { ...grant, draft }, draftError: null })
            } catch (error) {
              if (!alive.current || operationSeq !== op) return
              const code = error.code || 'local'
              if (['stale', 'stale-source'].includes(code)) {
                update({ preparing: false, draftError: 'stale' })
                await refresh()
              } else if (['invalid-mask', 'mask-base', 'invalid-source'].includes(code)) {
                update({ preparing: false, draftError: code })
              } else {
                update({ preparing: false, requestError: code, requestId: error.requestId || null })
                await refresh()
              }
            }
          }

          function savedNotice(row, prefix) {
            let text = prefix
            if (row.size && row.size !== 'auto' && row.actual_width && row.actual_height) {
              const wanted = row.size.split('x').map(Number)
              if (wanted[0] && wanted[1] && (wanted[0] !== row.actual_width || wanted[1] !== row.actual_height)) {
                text += t(
                  ` 请求尺寸 ${wanted[0]}×${wanted[1]}，实际输出 ${row.actual_width}×${row.actual_height}；已保留返回的有效图片。`,
                  ` Requested ${wanted[0]}×${wanted[1]}, actual output ${row.actual_width}×${row.actual_height}; the returned valid image was kept.`
                )
              }
            }
            return text
          }

          function applySavedRow(row, prefix) {
            const existing = state.requests.find(request => request.id === row.id)
            const savedRequest = existing?.status === 'saved' ? existing : {
              id: row.id, time: row.time, status: 'saved',
              operation: row.source ? 'edit' : 'generate', model: row.model ?? null, size: row.size ?? null,
              error: null, usage: row.usage ?? null,
              actual_width: row.actual_width ?? null, actual_height: row.actual_height ?? null,
              trash: null, recoveryAvailable: false, imageAvailable: true, loss: false
            }
            update({
              ...clearDraftFields, prompt: '', selected: row.id,
              items: [row, ...state.items.filter(item => item.id !== row.id)],
              requests: [savedRequest, ...state.requests.filter(request => request.id !== row.id)],
              requestError: null, requestId: null, submittedDraft: null, receiptNotice: ''
            })
            setNotice(savedNotice(row, prefix))
          }

          async function reconcileAfterLostReceipt(authorizationId, op) {
            let outcome = null
            try {
              outcome = await api({ query: { request: authorizationId } })
            } catch { /* state remains unconfirmed below */ }
            if (!alive.current || operationSeq !== op) return true
            await refresh()
            if (!alive.current || operationSeq !== op) return true
            if (outcome?.item) {
              applySavedRow(outcome.item, t(
                '已向本机服务核对：本次请求已保存为作品，没有重复发送。',
                'The local host confirmed this request was saved. Nothing was sent twice.'
              ))
              return true
            }
            if (outcome?.recovery) {
              update({ ...clearDraftFields, prompt: '', requestError: 'save', requestId: authorizationId, submittedDraft: null, receiptNotice: '' })
              setNotice(t(
                '已核对：图片已生成，但本地保存尚未完成。请使用待恢复区域下载或重试本地保存。',
                'The image was generated, but local saving is incomplete. Download or retry locally in Recovery.'
              ))
              return true
            }
            if (outcome?.request) {
              const status = outcome.request.status
              const code = status === 'saved' ? 'local'
                : status === 'save_failed' ? 'save'
                  : status === 'failed' ? (outcome.request.error || 'failed')
                    : status
              update({ requestError: code, requestId: authorizationId })
              return true
            }
            // The host has no record for this authorization id. It cannot prove
            // that a send happened, but the receipt was lost: keep a visible risk.
            update({ requestError: 'receipt', requestId: authorizationId })
            return false
          }

          async function create() {
            const prepared = state.prepared
            if (!prepared || state.busy || state.preparing || state.drawing) return
            if (!sameDraft(draftFromState(state), prepared.draft)) {
              closePrepared()
              update({ draftError: 'stale' })
              return
            }
            const op = ++operationSeq
            ++version
            const authorizationId = prepared.authorizationId
            update({
              busy: true, prepared: null, draftError: null, requestError: null, requestId: authorizationId,
              submittedDraft: prepared.draft, receiptNotice: ''
            })
            setNotice('')
            try {
              const row = await api({
                method: 'POST', headers: requestHeaders('create'), body: JSON.stringify({ authorizationId }),
                reconcileId: authorizationId
              })
              if (!alive.current || operationSeq !== op) return
              if (row.saved) {
                applySavedRow(row, t('生成完成，已自动保存到本地图库。', 'Generated and saved to your local gallery.'))
              } else {
                update({ ...clearDraftFields, prompt: '', requestError: 'save', requestId: authorizationId, submittedDraft: null, receiptNotice: '' })
                await refresh()
                if (!alive.current || operationSeq !== op) return
                setNotice(t('图片已生成，但本地记录保存失败。请使用「待恢复」区域下载或重试本地保存；不要重新生成。', 'The image was generated, but local saving failed. Use the recovery section to download or retry local save; do not regenerate.'))
              }
            } catch (error) {
              if (!alive.current || operationSeq !== op) return
              const code = error.code || 'local'
              if (['receipt', 'network'].includes(code)) {
                const reconciled = await reconcileAfterLostReceipt(authorizationId, op)
                if (!alive.current || operationSeq !== op) return
                if (!reconciled) {
                  setNotice(t(
                    '无法读取完整回执，且本机暂时没有可确认的请求记录；请先刷新核对，不要立即重新生成。',
                    'The full receipt could not be read and the host has no confirmed record yet; refresh before generating again.'
                  ))
                }
              } else if (code === 'risk-changed') {
                update({ requestError: 'risk-changed', requestId: error.requestId || null, submittedDraft: null })
                await refresh()
                if (!alive.current || operationSeq !== op) return
                setNotice(t(
                  '确认期间出现了新的未决请求风险。请重新查看未决请求，再明确开始一次新的确认。',
                  'A new unresolved-request risk appeared during confirmation. Review it and start a fresh confirmation explicitly.'
                ))
              } else if (['stale', 'stale-source'].includes(code)) {
                update({ draftError: 'stale', requestId: null, submittedDraft: null })
                await refresh()
              } else {
                update({ requestError: code, requestId: error.requestId || null })
                await refresh()
              }
            } finally {
              if (alive.current && operationSeq === op) update({ busy: false })
            }
          }

          function clearDraft() {
            const prepared = state.prepared
            cancelPrepared(prepared)
            update({ ...clearDraftFields, prompt: '', prepared: null })
          }

          function selectItem(item, event) {
            setNotice('')
            const currentState = latest.current
            if (currentState.multi) {
              const picked = currentState.picked.includes(item.id)
                ? currentState.picked.filter(id => id !== item.id) : [...currentState.picked, item.id]
              update({ picked })
              return
            }
            setExpanded(false)
            event.currentTarget.closest('.gptimg')?.scrollTo(0, 0)
            if (!currentState.reference && currentState.selected === item.id) return
            if (currentState.prepared) cancelPrepared(currentState.prepared)
            update({ ...clearImage, draftError: null, selected: item.id, prompt: item.prompt })
          }

          const stats = s.items.filter(item => item.usage)
          const sum = key => {
            const values = stats.map(item => item.usage[key]).filter(Number.isFinite)
            return values.length
              ? t(
                `${values.reduce((total, value) => total + value, 0).toLocaleString()}（${values.length} 张）`,
                `${values.reduce((total, value) => total + value, 0).toLocaleString()} (${values.length} ${values.length === 1 ? 'image' : 'images'})`
              )
              : t('—（0 张）', '— (0 images)')
          }
          const unresolved = s.requests.filter(request => request.status === 'unknown' || request.status === 'in_flight')
          const requestHistory = s.requests.filter(request => ['failed', 'save_failed'].includes(request.status) || request.trash === 'uncertain' || request.loss)
          const journalIssues = s.journalIssues ?? []
          const errors = {
            credential: t('请配置当前服务的 DSH 凭据并刷新。', 'Configure this provider’s DSH credential and refresh.'),
            'provider-file': t('无法读取 API 配置，已暂停发送。图库仍可用。', 'Failed to load provider profiles. Sending is disabled; the gallery is still available.'),
            'provider-changed': t('API 配置已变化，请重新核对服务商并确认。', 'API profile changed. Check the destination and confirm again.'),
            'credential-status': t('无法读取凭据状态；仍可浏览图库，付费操作暂时停用。', 'Credential status is unavailable. Browsing still works; paid actions are disabled.'),
            invalid: t('文件无法读取或不是有效的 PNG、JPEG、WebP。请重新选择图片。', 'The file could not be read as a valid PNG, JPEG or WebP. Choose an image again.'),
            'file-size': t('图片文件超过 16 MB，请选择更小的文件。', 'The image file is larger than 16 MB; choose a smaller file.'),
            'file-type': t('只支持 PNG、JPEG、WebP 图片。', 'Only PNG, JPEG and WebP images are supported.'),
            decode: t('浏览器无法解码这张图片，文件可能已损坏。', 'The browser could not decode this image; the file may be damaged.'),
            'image-size': t('图片超过 1600 万像素上限，请先缩小图片。', 'The image exceeds the 16-million-pixel limit; resize it first.'),
            'png-size': t('图片转为 PNG 后超过 16 MB 上限，请先缩小图片。', 'The PNG-normalized image exceeds the 16 MB limit; resize it first.'),
            encode: t('浏览器无法把这张图片转为 PNG，请换一张图片。', 'The browser could not convert this image to PNG; try another image.'),
            'source-unavailable': t('该图库作品已不可用或无法读取，已清除底图；当前文字可以作为新的文生图确认。', 'That gallery work is no longer available or readable; its base was cleared. Your text can be confirmed as a new text generation.'),
            conflict: t('发现多份内容不同的有效图片，已保留全部版本，不会自动覆盖；请先下载并手动处理。', 'Multiple valid images with different content were found. All are preserved and nothing was overwritten; download and resolve them manually first.'),
            'metadata-unreadable': t('现有作品记录暂时无法读取，已保留原文件，没有用空元数据覆盖；请稍后刷新重试。', 'The existing metadata cannot be read right now; the original was preserved rather than overwritten with empty data. Refresh and try again later.'),
            'metadata-invalid': t('作品元数据损坏，且没有可验证的恢复元数据；已保留原文件没有覆盖。', 'The work metadata is damaged and no verified metadata copy is available; the original was preserved.'),
            local: t('无法读取本机图库或保存数据，请检查访问权限。', 'Check local gallery and storage access.'),
            save: t('本地保存失败，请使用待恢复区域重试或下载；不要重新生成。', 'Local saving failed. Retry or download from recovery; do not regenerate.'),
            platform: t('当前系统不支持该图库操作。', 'This gallery action is unavailable on this platform.'),
            access: t('请求被拒绝，请刷新后重试。', 'Request was denied. Refresh and try again.'),
            stale: t('底图或确认内容已经变化，请重新选择并点击生成确认。', 'The base image or confirmation changed. Select again and request a new confirmation.'),
            expired: t('这次确认已过期，请重新点击生成并确认。', 'This confirmation expired. Start a new confirmation.'),
            busy: t('另一个请求仍在处理中，请等待完成或刷新查看状态。', 'Another request is still in progress. Wait or refresh for its status.'),
            cancelled: t('请求在发送前已取消，没有产生费用。', 'The request was cancelled before sending.'),
            journal: t('无法写入本地请求日志，因此没有发送请求。', 'The local request journal could not be written, so nothing was sent.'),
            'invalid-source': t('图库底图缺失、已损坏或不是 PNG，不能继续编辑。', 'The gallery source is missing, damaged or not a PNG; it cannot be edited.'),
            'mask-base': t('局部修改需要 PNG 底图。请重新上传参考图，或重新选择图库作品。', 'Masked editing needs a PNG base. Re-upload the reference or choose a gallery work again.'),
            'invalid-mask': t('蒙版必须是和底图同尺寸、带透明及不透明区域的有效 PNG。', 'The mask must be a valid PNG matching the base image with transparent and opaque areas.'),
            unknown: t('请求已发送但结果未知，可能已产生费用。请刷新查看请求状态，不要自动重复提交。', 'The request was sent but the result is unknown and may have been billed. Refresh and do not blindly resubmit.'),
            response: t('上游返回了无法验证的结果，请求可能已计费；请检查待恢复区和请求状态。', 'The upstream returned an unverifiable result. Check recovery and request status; it may have been billed.'),
            network: t('与本地 DSH 的连接中断，请求结果需要刷新核对。', 'The connection to local DSH was interrupted. Refresh to verify the request state.')
            , receipt: t('未能读取完整回执；已保留请求编号并向本机核对。请先刷新，不要立即重新生成。', 'The full receipt was lost. The request id is kept and reconciliation was attempted; refresh before generating again.')
            , 'risk-changed': t('确认期间出现了新的未决请求风险。请先查看未决请求，再明确开始一次新的确认。', 'A new unresolved-request risk appeared during confirmation. Review it and start a fresh confirmation.')
            , in_flight: t('该请求仍在执行，已阻止重复提交；请稍后刷新查看结果。', 'This request is still in flight, so another submit is blocked. Refresh shortly for its result.')
            , 'stale-source': t('底图内容已经变化。请等待新预览加载后再准备确认。', 'The base image content changed. Wait for the new preview before preparing a confirmation.')
            , 'invalid-image': t('图片已损坏或无法验证，不能作为图库作品使用。', 'The image is damaged or cannot be verified as a gallery work.')
          }
          const errorText = (code, requestId) => {
            if (!code) return ''
            const base = errors[code] || (/^HTTP \d+$/.test(code)
              ? code + ' · ' + t('请检查模型权限、额度及参数；如需重发，必须重新确认并可能另行收费。', 'Check model access, quota and settings. Any new attempt needs a new confirmation and may charge again.')
              : t('操作未完成，请刷新核对状态。', 'The action did not finish. Refresh to inspect the state.'))
            return requestId ? base + t(`（请求编号 ${requestId}）`, ` (request id ${requestId})`) : base
          }
          const draftErrorText = errorText(s.draftError)
          const requestErrorText = errorText(s.requestError, s.requestId)
          const systemErrorText = errorText(s.systemError)
          const canTrash = s.capabilities?.trash === true
          const canReveal = s.capabilities?.reveal === true
          const prepared = s.prepared
          const preview = prepared?.preview
          const preparedRisk = prepared?.risk?.unresolved ?? []
          const confirmRisk = preparedRisk.length > 0 || hasUnknown || unresolved.length > 0
          const confirmBase = preview
            ? preview.sourceId
              ? URL_BASE + '?id=' + preview.sourceId + (preview.sourceHash ? '&hash=' + preview.sourceHash : '')
              : preview.hasReference && prepared.draft?.request?.reference
                ? prepared.draft.request.reference : null
            : null
          const confirmMask = preview?.hasMask && prepared.draft?.request?.mask ? prepared.draft.request.mask : null

          const profiles = s.providers
          const provider = profiles?.items.find(item => item.id === profiles.active)
          const custom = !!provider?.model
          const [editor, setEditor] = R.useState(null)
          const [serviceMessage, setServiceMessage] = R.useState('')
          const [saving, setSaving] = R.useState(false)
          const management = R.useRef(null)
          const pendingService = R.useRef(false)
          const disabled = busy || !!prepared || saving
          const serviceError = code => ({
            'provider-invalid': t('请填写配置名称。密钥只能填入专用密码框。', 'Enter a name. Put keys only in the dedicated password field.'),
            'provider-name': t('请换一个不重复的名称。', 'Choose a different profile name.'),
            'provider-url': t('请填写 HTTPS 服务根地址，不要包含密钥、查询参数或具体操作路径。', 'Use an HTTPS base URL without keys, query strings or operation paths.'),
            'provider-model': t('请填写服务商提供的模型 ID。', 'Enter the provider’s model ID.'),
            'provider-key': t('DSH 无法保存这把密钥，请检查格式或在凭据设置中配置。', 'DSH could not save this key. Check its format or use credential settings.'),
            'probe-failed': t('无法读取模型列表。请检查网络、地址或服务是否支持 /models。', 'Could not read the model list. Check connectivity, the base URL and /models support.')
          })[code] || (/^HTTP \d+$/.test(code) ? code + t(' · 请检查凭据和接口权限。', ' · Check credentials and API permissions.') : errorText(code))

          function editProvider(item) {
            setServiceMessage('')
            setEditor(item ? { id: item.id, name: item.name, base: item.base, model: item.model }
              : { name: '', base: '', model: '' })
          }

          async function serviceChange(args) {
            if (pendingService.current || disabled || !profiles) return
            pendingService.current = true
            setSaving(true)
            setServiceMessage('')
            const probing = args.op === 'probe'
            const action = probing ? 'probe' : 'provider'
            try {
              const result = await api({ method: 'POST', headers: requestHeaders(action),
                body: JSON.stringify({ ...args, revision: profiles.revision }) })
              if (!alive.current) return
              if (probing) {
                if (result.revision !== state.providers?.revision) return
                setServiceMessage(result.listed === false
                  ? t('已连接，但列表中没有该模型。请核对模型 ID。', 'Connected, but the model is not listed. Verify its ID.')
                  : t('已读取模型列表。未生成图片，尚未验证生图或编辑权限。', 'Read the model list. Generation and editing were not tested.'))
              } else {
                ++version
                update(result)
                setEditor(null)
                if (management.current?.open) setServiceMessage(args.op === 'remove'
                  ? t('已移除配置。DSH 中的凭据已保留。', 'Profile removed. DSH credentials were retained.')
                  : t('已同步到侧栏与光绘聊天工具。', 'Applied to the sidebar and Studio chat tool.'))
              }
            } catch (error) {
              // Keep only the intent to replace the key, never the key itself.
              if (args.op === 'save' && args.secret) setEditor({ ...editor, needsKey: true })
              setServiceMessage(serviceError(error.code || 'local'))
              if (!probing) await refresh()
            } finally {
              pendingService.current = false
              if (alive.current) setSaving(false)
            }
          }
          const field = (key, label, placeholder) => h('label', null, label, h('input', {
            name: key, value: editor[key], placeholder, disabled: saving, autoComplete: 'off', spellCheck: false,
            required: true, maxLength: { name: 48, model: 128, base: 300 }[key],
            onChange: e => setEditor({ ...editor, [key]: e.target.value })
          }))
          const manageProviders = h('dialog', {
            className: 'providers', ref: management, 'aria-labelledby': 'gptimg-services',
            onCancel: e => { if (saving) e.preventDefault() },
            onClose: () => { setEditor(null); setServiceMessage('') }
          }, h('div', { className: 'row' },
            h('h3', { id: 'gptimg-services' }, t('管理 API 服务商', 'Manage API providers')),
            btn(t('关闭', 'Close'), () => management.current.close(), { className: 'quiet', disabled: saving })),
          editor ? h('form', { className: 'stack', onSubmit: event => {
            event.preventDefault()
            const secret = event.currentTarget.elements.namedItem('secret')
            const raw = secret?.value || ''
            const value = raw.trim()
            if (secret) secret.value = ''
            if (!value && (editor.needsKey || raw)) {
              setEditor({ ...editor, needsKey: true })
              return
            }
            serviceChange({ op: 'save', id: editor.id, name: editor.name.trim(), base: editor.base.trim(), model: editor.model.trim(), secret: value })
          } },
            field('name', t('配置名称', 'Profile name'), t('例如 工作室', 'e.g. Studio')),
            field('base', t('API 根地址', 'Base URL'), 'https://images.example.com/v1'),
            field('model', t('模型 ID', 'Model ID'), 'gpt-image-1'),
            profiles.writable && h('label', null, t('专用 API Key', 'Dedicated API key'), h('input', {
              type: 'password', name: 'secret', autoComplete: 'new-password', spellCheck: false, maxLength: 4096, disabled: saving,
              required: !!editor.needsKey,
              placeholder: editor.needsKey ? t('请重新输入新密钥', 'Re-enter the new key')
                : editor.id ? t('地址不变时留空可保留原密钥', 'Leave blank to retain the key for the same URL') : t('保存到 DSH 凭据，也可稍后配置', 'Save to DSH or configure later')
            })),
            editor.needsKey && h('small', { className: 'err', role: 'alert' }, t(
              '密钥输入框已清空，请重新输入新密钥再保存。若不换密钥，请返回并重新编辑。',
              'The key field was cleared. Re-enter the new key before saving, or go back and edit again to keep the existing key.'
            )),
            h('small', null, t('仅用可信的兼容服务。请使用该服务专用的密钥。更改地址后需重新配置密钥，旧凭据保留在 DSH。保存将同步切换侧栏和聊天，不发送图片。', 'Use a trusted compatible service and its own key. URL changes require a new key. Old credentials stay in DSH. Saving switches both entry points without sending images.')),
            h('div', { className: 'row' },
              btn(t('返回', 'Back'), () => { setEditor(null); setServiceMessage('') }, { disabled: saving }),
              h('button', { type: 'submit', className: 'primary push', disabled }, t('保存并切换', 'Save and switch'))))
            : h(R.Fragment, null,
              h('small', null, t('侧栏与光绘聊天工具共用当前配置。每次付费前请核对接收地址。', 'The sidebar and Studio chat share this profile. Check the destination before each paid call.')),
              profiles?.items.map(item => {
                const active = item.id === profiles.active
                return h('div', { key: item.id, className: 'provider-card', 'data-active': active },
                  h('div', { className: 'row' }, h('b', null, item.name),
                    active && h('span', { className: 'saved' }, labeled('check', t('使用中', 'Active')))),
                  h('small', { dir: 'ltr' }, item.base, item.model && ' · ' + item.model),
                  h('small', null, t('DSH 凭据名 ', 'DSH credential '), h('code', null, item.ref)),
                  h('div', { className: 'row' },
                    !active && btn(t('切换', 'Switch'), () => serviceChange({ op: 'select', id: item.id }), { disabled }),
                    item.model && btn(t('编辑', 'Edit'), () => editProvider(item), { disabled }),
                    item.model && !active && btn(t('移除配置', 'Remove profile'), () => {
                      if (window.confirm(t('移除此配置？DSH 凭据将保留。', 'Remove this profile? Its DSH credential will be retained.'))) serviceChange({ op: 'remove', id: item.id })
                    }, { className: 'quiet err', disabled }),
                    active && btn(t('测试连接', 'Test connection'), () => serviceChange({ op: 'probe' }), { disabled: disabled || !s.configured })),
                  active && h('small', null, s.configured
                    ? t('测试会携带密钥读取该地址下的模型列表，不发送提示词或作品。', 'Testing sends the key to this provider’s model list endpoint. No prompts or images are sent.')
                    : t('未就绪。请在 DSH 配置上述凭据并刷新。', 'Not ready. Configure the credential in DSH and refresh.')))
              }),
              btn(labeled('add', t('添加兼容服务', 'Add compatible service')), () => editProvider(), { disabled, className: 'primary' })),
          (saving || serviceMessage) && h('small', { className: 'service-note', 'aria-live': 'polite' },
            saving ? t('正在处理…', 'Working…') : serviceMessage))

          const fullGallery = expanded && s.items.length > 0
          const toggleGallery = event => {
            const panel = event.currentTarget.closest('.library')
            setExpanded(!fullGallery)
            requestAnimationFrame(() => panel?.scrollIntoView({ block: fullGallery ? 'nearest' : 'start' }))
          }
          const canClear = !!image || imageBlocked || !!s.prompt

          return h('div', { className: 'gptimg' }, h('style', null, css), h('article', null,
            h('div', { className: 'row top' },
              h('span', { className: 'logo' }, h(Icon, { size: 22 })),
              h('h2', { ref: pageTitle, tabIndex: -1 }, t('光绘', 'GPT Image Studio')),
              h('span', { className: 'version' }, 'Beta 5.1'),
              btn(labeled('refresh', t('刷新', 'Refresh')), () => { setNotice(''); refresh() }, { className: 'push quiet' }),
              btn(labeled('back', t('返回会话', 'Back to chat')), leave, { disabled: false })),
            h('div', { role: 'status', className: 'notice' }, notice || s.receiptNotice),
            h('div', { className: fullGallery || !s.items.length ? 'grid' : 'grid rail' },
              h('section', { className: 'panel form stack' },
                h('div', { className: 'row' },
                  h('h3', null, editing ? t('编辑设置', 'Edit settings') : t('创作设置', 'Create')),
                  btn(labeled('add', imageBlocked ? t('清空草稿', 'Clear draft') : t('新画布', 'New canvas')),
                    clearDraft, { className: 'quiet', disabled: !canClear || busy || !!prepared })),
                h('label', null, editing ? t('修改说明', 'Edit instructions') : t('画面描述', 'Prompt'),
                  h('textarea', {
                    value: s.prompt, maxLength: 32000, disabled: busy || !!prepared,
                    onChange: e => update({ prompt: e.target.value }),
                    placeholder: editing
                      ? t('想改哪里？哪些细节需要保留？', 'What should change or stay?')
                      : t('描述主体、构图、光线与风格…', 'Describe the subject, framing, light and style…')
                  })),
                h('div', { className: 'row' },
                  h('input', {
                    type: 'file', hidden: true, ref: upload, disabled: busy || !!prepared,
                    accept: 'image/png,image/jpeg,image/webp', onChange: chooseFile
                  }),
                  btn(h(R.Fragment, null, h(Icon, { size: 16 }), s.reference ? t('更换参考图', 'Replace reference') : t('添加参考图', 'Add reference')),
                    () => upload.current.click(), { disabled: busy || !!prepared }),
                  s.reference && h('small', null, s.referenceName)),
                h('div', { className: 'service' },
                  h('div', { className: 'row' },
                    h('label', { htmlFor: 'gptimg-provider' }, t('API 服务商', 'API provider')),
                    btn(t('管理', 'Manage'), () => {
                      setServiceMessage('')
                      management.current.showModal()
                    }, { className: 'quiet push', disabled: disabled || !profiles })),
                  h('select', { id: 'gptimg-provider', value: profiles?.active ?? '', disabled: disabled || !profiles,
                    onChange: event => serviceChange({ op: 'select', id: event.target.value }) },
                    profiles?.items.map(item => h('option', { key: item.id, value: item.id },
                      item.model ? item.name : t('OpenAI 官方', 'OpenAI official')))),
                  provider && h('small', { className: 'endpoint', dir: 'ltr' }, new URL(provider.base).host, ' · ',
                    s.configured ? t('密钥已配置', 'Key configured') : t('未就绪', 'Not ready')),
                  serviceMessage && !management.current?.open && h('small', { role: 'alert', className: 'err' }, serviceMessage)),
                custom ? h('label', null, t('模型', 'Model'), h('div', { className: 'fixed-model' }, provider.model))
                : select('model', t('模型', 'Model'), [
                  ['gpt-image-2.6-sunburst', 'Sunburst · ' + t('精细', 'Detailed')],
                  ['gpt-image-2.6-flare', 'Flare · ' + t('快速', 'Fast')]
                ]),
                h('div', { className: 'params' },
                  select('size', t('尺寸', 'Size'), [auto, ...['1024x1024', '1536x1024', '1024x1536', '2048x2048'].map(value => [value, value.replace('x', ' × ')])]),
                  select('quality', t('画质', 'Quality'), [...levels, auto]),
                  !custom && select('complexity', t('复杂度', 'Complexity'), levels),
                  !custom && h('label', null, t('输出', 'Output'), h('select', { disabled: true }, h('option', null, 'PNG')))),
                btn(labeled(editing ? 'edit' : 'generate', s.preparing ? t('准备确认…', 'Preparing…') : activeBusy ? t('处理中…', 'Working…') : editing ? t('应用修改', 'Apply edit') : t('生成图片', 'Generate image')),
                  prepareRequest, { className: 'primary', disabled: !canGenerate || !!prepared || saving, ref: prepareButton }),
                activeBusy && h('progress', { 'aria-label': t('处理中', 'Working') }),
                h('small', { className: 'policy' }, glyph('lock'), h('span', null, t(
                  '先核对摘要，再次确认才会把提示词和所选图片发给所选服务 并按量计费。作品、提示词与用量保存在本机。',
                  'Review first. Only a second confirmation sends the prompt and selected images to the selected provider for paid processing. Images, prompts and usage are saved locally.'
                ))),
                s.configured === false && h('small', { className: 'err' }, errors.credential, ' ', provider?.ref),
                s.credentialError && h('small', { className: 'err' }, errors[s.credentialError]),
                s.credentialError && h('small', null, t('付费入口暂时停用；你仍可浏览已有作品。', 'Paid actions are disabled; existing works remain browsable.')),
                draftErrorText && h('small', { className: 'err', role: 'alert' }, draftErrorText),
                requestErrorText && h('small', { className: 'err', role: 'alert' }, requestErrorText),
                systemErrorText && h('small', { className: 'err', role: 'alert' }, systemErrorText)),
              h('section', { className: 'panel viewer stack' },
                h('div', { className: 'row' },
                  h('h3', null, s.mark ? t('局部修改', 'Edit area') : t('画布预览', 'Canvas')),
                  editing ? h('small', null, s.reference ? t('参考图', 'Reference') : t('编辑中', 'Editing'))
                    : current && previewReady && h('span', { className: 'saved' }, labeled('check', t('已保存到本机', 'Saved locally')))),
                h('div', { className: 'stage' }, image
                  ? h('div', { className: 'frame' },
                    h('img', {
                      src: image, key: displayKey, ref: picture, alt: t('图片预览', 'Preview'),
                      onLoad: event => {
                        const key = displayKey
                        if (!key) return
                        const latestState = latest.current
                        if (sourceKeyFor(latestState) !== key || latestState.loadedKey === key) return
                        update({
                          loadedKey: key,
                          natural: { width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight },
                          mark: false, painted: null, drawing: false,
                          ...(['stale', 'invalid-source'].includes(latestState.draftError) ? { draftError: null } : {})
                        })
                      },
                      onError: () => {
                        const key = displayKey
                        const previous = latest.current
                        if (!key || sourceKeyFor(previous) !== key) return
                        if (previous.prepared) cancelPrepared(previous.prepared)
                        const itemId = key.startsWith('item:') ? key.split(':')[1] : null
                        update({ ...clearImage, draftError: 'invalid' })
                        if (itemId) {
                          refresh().then(() => {
                            if (!alive.current) return
                            const nowState = latest.current
                            if (nowState.selected !== null || nowState.reference || nowState.loadedKey !== null) return
                            const item = nowState.items.find(entry => entry.id === itemId)
                            if (item && `item:${item.id}:${item.imageHash}` !== key) {
                              update({ draftError: 'stale-source' })
                            } else {
                              update({ draftError: null, requestError: 'source-unavailable' })
                            }
                          })
                        }
                      }
                    }),
                    s.mark && s.natural && h('canvas', {
                      ref: paint, width: s.natural.width, height: s.natural.height,
                      tabIndex: 0, role: 'application',
                      'aria-label': t('局部修改选区画布。仅跟踪当前绘图指针；取消手势会撤销这一笔。无法使用指针时可点击取消选区并整图修改。', 'Edit mask canvas. Only the active pointer draws; cancelling a gesture undoes that stroke. Without a pointer, cancel the selection and edit the whole image.'),
                      onKeyDown: e => {
                        if (e.key !== 'Escape') return
                        if (activePointer.current !== null && paint.current) {
                          cancelStroke(paint.current)
                          return
                        }
                        update({ mark: false, painted: null })
                      },
                      onPointerDown: pointerDown, onPointerMove: pointerMove, onPointerUp: pointerUp,
                      onPointerCancel: pointerCancel, onLostPointerCapture: lostCapture
                    }))
                  : h('div', { className: 'empty' },
                    h('span', { className: 'empty-art' }, h(Icon, { size: 36 })),
                    h('b', null, t('从一句描述开始', 'Start with a prompt')),
                    h('small', null, t('也可以添加参考图，或从图库选择作品继续编辑。', 'Or add a reference or choose a work from your gallery to edit.')))),
                image && h('div', { className: 'row actions' },
                  previewReady && h('span', { className: 'info' }, s.natural.width, ' × ', s.natural.height, ' · PNG'),
                  current && !editing && !s.multi && btn(labeled('edit', t('继续编辑', 'Continue editing')),
                    () => update({ edit: true, prompt: '', draftError: null }), { className: 'secondary', disabled: busy || !!prepared || !previewReady }),
                  current && !editing && h('a', { href: image, download: current.id + '.png' }, labeled('download', t('下载 PNG', 'Download PNG'))),
                  editing && btn(s.mark ? t('取消选区', 'Clear selection') : t('局部修改', 'Edit area'), () => {
                    if (s.mark || s.natural) update({
                      mark: !s.mark, painted: null,
                      ...(s.draftError === 'invalid-mask' ? { draftError: null } : {})
                    })
                  }, { disabled: busy || !!prepared || (!s.mark && !s.natural) })),
                s.mark && h('small', null, t(
                  '在预览上涂抹要修改的区域，再描述修改内容。也可以取消选区，直接整图修改。',
                  'Paint the area to change, then describe the edit. You can also cancel the selection and edit the whole image.'
                )),
                current && h('details', { className: 'meta', key: current.id },
                  h('summary', null, t('作品信息与管理', 'Image details and actions')),
                  h('small', null,
                    current.prompt || t('（无提示词）', '(No prompt)'), h('br'),
                    current.model, ' · ', t('请求 ', 'requested '), current.size,
                    current.actual_width && current.actual_height ? ` · ${t('实际', 'actual ')}${current.actual_width}×${current.actual_height}` : '',
                    ' · ', current.usage?.total_tokens ?? '—', ' tokens',
                    current.size !== 'auto' && current.actual_width && current.actual_height &&
                    current.size !== `${current.actual_width}x${current.actual_height}`
                      ? h(R.Fragment, null, h('br'), h('span', { className: 'badge' }, t('输出尺寸与请求不同', 'Output size differs from request'))) : null,
                    h('br'),
                    t('本地图库 · 自动保存', 'Local gallery · auto-saved')),
                  !s.multi && !s.edit && (canReveal || canTrash) && h('div', { className: 'row' },
                    canReveal && btn(t('在 Finder 中显示', 'Show in Finder'), () => manage('reveal', [current.id]), { disabled: busy || !!prepared }),
                    canTrash && btn(t('删除当前图片', 'Delete current image'), () => askDelete([current.id]), { className: 'err', disabled: busy || !!prepared })))),
              h('section', { className: 'panel stack library' + (fullGallery ? ' full' : '') },
                h('h3', null, t('历史图库', 'Gallery'), ' · ', s.items.length),
                !s.items.length && h('small', null, t('生成的作品会自动保存在这里。', 'Generated images are saved here automatically.')),
                h('div', { className: 'gallery' }, s.items.map(item => {
                  const picked = s.picked.includes(item.id)
                  const prompt = item.prompt || t('（无提示词）', '(No prompt)')
                  const caption = prompt.length > 48 ? prompt.slice(0, 48) + '…' : prompt
                  return btn(h(R.Fragment, null,
                    h('img', { src: URL_BASE + '?id=' + item.id + (item.imageHash ? '&hash=' + item.imageHash : ''), loading: 'lazy', alt: '', 'aria-hidden': true }),
                    s.multi && h('span', { className: 'tick', 'aria-hidden': true }, picked && glyph('check')),
                    fullGallery && h('small', null, caption)), event => selectItem(item, event), {
                    key: item.id,
                    'aria-label': caption + ' · ' + new Date(item.time).toLocaleString(),
                    title: new Date(item.time).toLocaleString() + ' · ' + (item.prompt || ''),
                    'aria-pressed': s.multi ? picked : item.id === s.selected,
                    disabled: busy || !!prepared
                  })
                })),
                h('div', { className: 'row library-tools' },
                  canTrash && (s.items.length > 0 || s.multi) && btn(
                    s.multi ? t('退出多选', 'Done') : t('多选', 'Select'),
                    () => { setNotice(''); update({ multi: !s.multi, picked: [] }) }, { disabled: busy || !!prepared }),
                  s.multi && btn(t('删除所选', 'Delete selected') + ' (' + s.picked.length + ')',
                    () => askDelete(s.picked), { disabled: busy || !s.picked.length || !!prepared, className: 'err' }),
                  s.items.length > 0 && btn(labeled('tiles', fullGallery ? t('收起图库', 'Collapse') : t('查看全部', 'View all')),
                    toggleGallery, { 'aria-expanded': fullGallery })))),

            unresolved.length > 0 && h('section', { className: 'section warning', 'aria-label': t('未决请求', 'Unresolved requests') },
              h('h3', null, t('未决请求', 'Unresolved requests')),
              h('small', null, t(
                '这些请求可能已经发送或已经计费。插件不会自动重试；再次生成可能另行收费。请先刷新核对，不要重复点击。',
                'These requests may have been sent or billed. The plugin never retries automatically; another generation may charge again. Refresh before deciding.'
              )),
              h('div', { className: 'issue-list' }, unresolved.map(request => h('div', { className: 'row', key: request.id },
                h('span', { className: 'badge' }, request.loss ? t('作品文件缺失', 'Work files missing') : request.trash === 'uncertain' ? t('废纸篓结果未知', 'Trash result uncertain') : statusLabel(request.status)),
                h('small', null, `${request.model || '—'} · ${new Date(request.time).toLocaleString()} · ${request.id}`))))),

            journalIssues.length > 0 && h('section', { className: 'section warning', 'aria-label': t('无法读取的请求日志', 'Unreadable request logs') },
              h('h3', null, t('部分请求日志暂时无法读取', 'Some request logs cannot be read')),
              h('small', null, t(
                '不能据此推断没有未决请求。旧确认已失效；请先刷新核对，暂不要重复提交新的付费请求。',
                'Do not assume there are no unresolved requests. Old confirmations are invalid; refresh and avoid submitting another paid request until this is checked.'
              )),
              h('div', { className: 'issue-list' }, journalIssues.map(issue => h('div', { className: 'row', key: issue.id },
                h('span', { className: 'badge' }, t('日志无法读取', 'Journal unreadable')),
                h('small', null, issue.id))))) ,

            requestHistory.length > 0 && h('section', { className: 'section', 'aria-label': t('请求记录', 'Request history') },
              h('h3', null, t('未完成或已拒绝的请求', 'Rejected or saving-incomplete requests')),
              h('small', null, t('这些记录来自本机请求日志，刷新后仍会保留；不自动重试。', 'These records come from the local request journal and remain after refresh; they are never retried automatically.')),
              h('div', { className: 'issue-list' }, requestHistory.map(request => h('div', { className: 'row', key: request.id },
                h('span', { className: 'badge' }, statusLabel(request.status)),
                h('small', null, `${request.error || '—'} · ${new Date(request.time).toLocaleString()} · ${request.id}`),
                request.loss && h('small', { className: 'err' }, t(
                  '图片曾生成，但当前磁盘和内存中均没有可验证原件，无法本地恢复；重新生成会再次收费。',
                  'The image was generated, but no verifiable original remains on disk or in memory; local recovery is impossible and regenerating may charge again.'
                )),
                request.trash === 'uncertain' && h('small', { className: 'err' }, t(
                  '系统废纸篓已移动目录但回执丢失，无法确认最终位置。请刷新并检查图库与废纸篓，不要当作成功或失败直接重试。',
                  'The system moved the directory to Trash but its reply was lost, so the final location is uncertain. Refresh and inspect the gallery/Trash; do not treat it as success or failure.'
                )))))),

            s.recoveries.length > 0 && h('section', { className: 'section warning', 'aria-label': t('待恢复图片', 'Recovery') },
              h('h3', null, t('待恢复的已生成图片', 'Generated images awaiting local recovery')),
              h('small', null, t('图片已经生成；请下载或仅重试本地保存。重试不会再次调用图片服务。', 'The image was already generated. Download it or retry only the local save; retrying sends no image request.')),
              s.recoveries.map(recovery => h('div', { className: 'recovery', key: recovery.id },
                h('img', { src: URL_BASE + '?recovery=' + recovery.id, alt: t('待恢复图片预览', 'Recovery preview') }),
                h('div', { className: 'stack', style: { gap: 6 } },
                  h('small', null, recovery.prompt || t('（无提示词）', '(No prompt)')),
                  h('small', null, `${recovery.model || '—'} · ${new Date(recovery.time).toLocaleString()}`),
                  recovery.conflict && h('small', { className: 'err' }, t(
                    '发现多份内容不同的有效图片。已保留全部版本，不会自动覆盖或删除；请分别下载并手动保留需要的版本后再处理。',
                    'Multiple valid images with different content were found. All versions are preserved and nothing is overwritten or deleted automatically; download and keep the version you need before resolving them manually.'
                  )),
                  recovery.metadataUnreadable && h('small', { className: 'err' }, t(
                    '现有作品记录暂时无法读取，重试已暂停以避免覆盖原提示词和用量；请稍后刷新再试。',
                    'The existing work metadata cannot be read right now; retry is paused so the original prompt/usage is not overwritten. Refresh and try again later.'
                  )),
                  recovery.metadataMissing && h('small', { className: 'err' }, t('提示词等元数据丢失；图片本身仍已验证，可下载并安全恢复。', 'Prompt metadata is missing; the image itself is verified and can still be downloaded and safely recovered.')),
                  recovery.ephemeral && h('small', { className: 'err' }, t('仅保存在当前进程内存，请立即下载。', 'Only in memory for this process; download now.')),
                  recovery.conflict && recovery.variants?.length > 0 && h('div', { className: 'row' },
                    ...recovery.variants.map(variant => h('a', {
                      key: variant.source + ':' + variant.hash,
                      href: URL_BASE + '?recovery=' + recovery.id + '&hash=' + variant.hash,
                      download: recovery.id + '-' + variant.source + '.png'
                    }, `${t('下载', 'Download')} ${variant.source} · ${variant.hash.slice(0, 8)}`))),
                  h('div', { className: 'row' },
                    h('a', { href: URL_BASE + '?recovery=' + recovery.id, download: recovery.id + '.png' }, t('下载 PNG', 'Download PNG')),
                    btn(t('重试本地保存', 'Retry local save'), () => retrySave(recovery.id), { disabled: busy || recovery.conflict || recovery.metadataUnreadable, className: 'primary' })))))),

            s.issues.length > 0 && h('section', { className: 'section warning', 'aria-label': t('图库问题', 'Gallery issues') },
              h('h3', null, t('需要清理的图库条目', 'Gallery entries needing attention')),
              h('small', null, t('这些条目不会被当作完整作品；统计只包含可正常读取的图片。', 'These entries are not counted as complete works; totals include only readable complete images.')),
              h('div', { className: 'issue-list' }, s.issues.map(issue => h('div', { className: 'row', key: issue.id },
                h('span', { className: 'badge' }, issueLabel(issue.status)),
                h('small', null, issue.prompt || issue.id.slice(0, 8)),
                issue.recoverable && h('small', null, t('有可用图片：可在上方待恢复区下载或恢复，不必删除。', 'A valid image exists: download or recover it above instead of deleting.')),
                canTrash && btn(t('清理', 'Clean up'), () => askDelete([issue.id]), { className: 'err', disabled: busy || !!prepared }))))),

            s.items.length > 0 && !canTrash && h('small', null, t(
              '当前系统预计可以生成和下载，但尚未实机验证；图库删除和 Finder 定位仅支持 macOS。',
              'Generation and download are expected here but not verified on this OS; gallery deletion and Finder reveal currently require macOS.'
            )),
            manageProviders,
            h('dialog', {
              ref: deleteDialog, onCancel: () => setPendingDelete(null),
              onClose: () => {
                const target = deleteReturnFocus.current
                deleteReturnFocus.current = null
                restoreFocus(target)
              },
              'aria-labelledby': 'gptimg-delete-title'
            }, pendingDelete && h(R.Fragment, null,
              h('h3', { id: 'gptimg-delete-title' }, t(
                `将 ${pendingDelete.length} 个条目移入废纸篓？`,
                `Move ${pendingDelete.length} ${pendingDelete.length === 1 ? 'entry' : 'entries'} to Trash?`
              )),
              h('p', null, t(
                '只会处理本次确认时选中的条目。图库中的 PNG 与作品元数据 JSON 会一起移入 Mac 废纸篓；本地请求日志（含提示词）、待恢复副本、临时文件与聊天记录不会因此删除。未决请求证据永远不会被此操作清理。需要彻底清理已结束的本地请求日志时，请使用单独的清理入口。',
                'Only the entries selected for this confirmation are handled. The gallery PNG and work metadata JSON move to Mac Trash together. Local request journals (which contain prompts), recovery copies, temporary files and chat history are not removed by this action. Evidence for unresolved requests is never cleared here. Use the separate local-log cleanup for finished request records.'
              )),
              h('div', { className: 'row' },
                btn(t('取消', 'Cancel'), () => setPendingDelete(null), { autoFocus: true, disabled: false }),
                btn(t('确认移入废纸篓', 'Move to Trash'), () => manage('trash', pendingDelete), { className: 'err', disabled: busy })))),

            h('dialog', {
              ref: purgeDialog, onCancel: () => setPendingPurge(false),
              onClose: () => {
                const target = purgeReturnFocus.current
                purgeReturnFocus.current = null
                restoreFocus(target)
              },
              'aria-labelledby': 'gptimg-purge-title'
            }, pendingPurge && h(R.Fragment, null,
              h('h3', { id: 'gptimg-purge-title' }, t('清理已结束的本地请求日志？', 'Clear finished local request logs?')),
              h('p', null, t(
                '只会移除已保存且对应图库作品仍完整的请求日志，已移入废纸篓且确认移动成功的作品所对应的已结束请求日志，以及已拒绝或未发送且没有可用图片的请求日志。图库 PNG/JSON 与恢复副本保持不变；未知、进行中、保存失败、待恢复副本、未决证据和聊天记录永远不会在这里删除。此操作不可撤销。',
                'Only request logs for saved works whose gallery item is complete, finished request logs for works whose confirmed move to Trash succeeded, and rejected/not-sent requests with no valid image are removed. Gallery PNG/JSON and recovery copies stay. Unknown, in-flight, save-failed, unresolved evidence, recovery copies and chat history are never deleted here. This cannot be undone.'
              )),
              h('div', { className: 'row' },
                btn(t('取消', 'Cancel'), () => setPendingPurge(false), { autoFocus: true, disabled: false }),
                btn(t('确认清理已结束日志', 'Clear finished logs'), purgeLogs, { className: 'err', disabled: busy })))),

            h('dialog', {
              ref: generateDialog, onCancel: closePrepared,
              onClose: () => {
                restoreFocus(prepareButton.current)
              },
              'aria-labelledby': 'gptimg-generate-title'
            }, preview && h(R.Fragment, null,
              h('h3', { id: 'gptimg-generate-title' }, t('确认这一次付费请求？', 'Confirm this paid request?')),
              h('p', null, t(
                '以下内容是本次将提交的固定快照。只有按下确认才会调用所选服务；取消不会发送。',
                'This is the immutable snapshot that will be submitted. The provider is called only after you confirm; cancel sends nothing.'
              )),
              h('div', { className: 'preview-meta' },
                h('b', null, t('接收方 · ', 'Destination · '), preview.provider.name),
                h('span', { dir: 'ltr' }, preview.provider.base),
                preview.provider.custom && h('small', null, t('自定义服务将收到提示词和所选图片，请确认信任该地址。', 'This custom service receives the prompt and selected images. Verify that you trust it.'))),
              confirmBase && h('div', { className: confirmMask ? 'confirm-media masked' : 'confirm-media' },
                h('div', { className: 'confirm-image' },
                  h('img', { src: confirmBase, alt: t('即将发送的底图', 'Base image to be sent') }),
                  confirmMask && h('img', { className: 'mask-overlay', src: confirmMask, alt: t('即将发送的选区示意', 'Mask selection to be sent') })),
                confirmMask && h('div', { className: 'mask-preview' },
                  h('img', { src: confirmMask, alt: t('高对比蒙版预览：亮色区域为将要修改的部分', 'High-contrast mask preview: bright areas will be edited') })),
                confirmMask && h('small', null, t('高对比蒙版预览：亮色区域为将要修改的部分。', 'High-contrast mask preview: bright areas are the region to edit.')),
                h('small', null, t('下方校验值对应本次确认的图片。', 'These hashes identify the images in this confirmation.')),
                preview.sourceHash && h('small', null, 'SHA-256 · ', preview.sourceHash),
                preview.referenceHash && h('small', null, t('参考图 SHA-256', 'Reference SHA-256'), ' · ', preview.referenceHash),
                preview.maskHash && h('small', null, t('蒙版 SHA-256', 'Mask SHA-256'), ' · ', preview.maskHash)),
              h('div', { className: 'preview-meta' },
                h('small', null, t('操作', 'Operation'), t('：', ': '), preview.mode === 'generate' ? t('文生图', 'Generate') : preview.mode === 'mask-edit' ? t('局部编辑（包含透明蒙版）', 'Masked edit (transparent mask included)') : t('整图编辑（不包含蒙版）', 'Whole-image edit (no mask)')),
                h('small', null, t('底图', 'Base'), t('：', ': '), preview.sourceId ? t('图库作品 ', 'Gallery ') + preview.sourceId.slice(0, 8) : preview.hasReference ? t('上传的参考图（已转为 PNG）', 'Uploaded reference (normalized to PNG)') : t('无底图', 'None')),
                preview.width && h('small', null, t('底图尺寸', 'Base size'), t('：', ': '), `${preview.width} × ${preview.height}`),
                h('small', null, t('模型与参数', 'Model and parameters'), t('：', ': '), `${modelLabel(preview.model)} · ${preview.quality}${preview.complexity ? ' · ' + preview.complexity : ''} · ${preview.size}`),
                h('small', null, t('提示词', 'Prompt'), t('：', ': '), preview.prompt)),
              confirmRisk && h('p', { className: 'err' }, t(
                `本确认创建时已有或当前出现了未决请求（${[...new Set([...preparedRisk, ...unresolved.map(item => item.id)])].join('、') || '见未决列表'}），可能已经扣费。实际提交时会再次核对本机最新状态；如风险变化，旧确认会失效并要求重新确认。继续可能产生另一笔费用。`,
                `Unresolved requests existed when this confirmation was prepared or are visible now (${[...new Set([...preparedRisk, ...unresolved.map(item => item.id)])].join(', ') || 'see the unresolved list'}); they may already be billed. The host rechecks the latest state again before sending; if risk changed, this confirmation is rejected and must be renewed. Confirming may create another charge.`
              )),
              h('p', null, t(
                '将把此快照发给上方服务商，费用按其标准收取。若结果未知或连接中断，插件不会自动重试；请先刷新核对。',
                'This snapshot will be sent to the provider above and billed under its terms. If the result is unknown or interrupted, the plugin will not retry automatically; refresh first.'
              )),
              h('div', { className: 'row' },
                btn(t('取消', 'Cancel'), closePrepared, { autoFocus: true, disabled: false }),
                btn(confirmRisk ? t('仍然确认（可能再次收费）', 'Confirm anyway (may charge again)') : t('确认生成（付费）', 'Confirm paid generation'),
                  create, { disabled: busy || !sameDraft(draftFromState(s), prepared.draft), className: 'primary' })))),

            h('div', { className: 'row foot' },
              h('small', null, t('当前图库 Token 覆盖（仅完整现存作品，删除后相应减少，不代表账单）', 'Token coverage for this gallery only (complete works; deleted items excluded; not a bill)'),
                ' · ', t('有回报', 'With usage'), ' ', `${stats.length}/${s.items.length}`,
                ' · ', t('输入', 'Input'), ' ', sum('input_tokens'),
                ' · ', t('输出', 'Output'), ' ', sum('output_tokens'),
                ' · ', t('总计', 'Total'), ' ', sum('total_tokens'), ' tokens'),
              s.requests.some(request => ['saved', 'failed', 'cancelled'].includes(request.status)) &&
              btn(t('清理已结束日志', 'Clear finished logs'), askPurge, { className: 'quiet', disabled: busy || !!prepared }),
              canTrash && !s.multi && s.items.length > 0 && btn(t('清空图库', 'Clear gallery'),
                () => askDelete(s.items.map(item => item.id)), { className: 'quiet err', disabled: busy || !!prepared }))
          ))
        }

        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: SLOT_ID }, Page))
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name: 'sidebar.panellist', id: SLOT_ID, label: title, order: 25 }, Icon))
        ctx.effect(() => () => { leave(); life.abort(); listeners.clear() })
      }
    }
  }
})
