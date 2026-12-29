import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir, mkdtemp, rm, stat } from 'node:fs/promises'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath, pathToFileURL } from 'node:url'

const run = promisify(execFile)
const root = fileURLToPath(new URL('../', import.meta.url))
const read = path => readFile(join(root, path), 'utf8')

async function walk(dir, prefix = '') {
  const result = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name
    if (entry.isDirectory()) result.push(...await walk(join(dir, entry.name), relative))
    else if (entry.isFile()) result.push(relative)
  }
  return result
}

test('manifest, bundle patch and bilingual metadata describe the public beta.5.1 package', async () => {
  const pkg = JSON.parse(await read('package.json'))
  assert.equal(pkg.name, 'dsh-gpt-image-studio')
  assert.equal(pkg.version, '0.1.0-beta.5.1')
  assert.equal(pkg.private, true)
  assert.equal(pkg.publishConfig, undefined)
  assert.equal(pkg.author, 'chd44')
  assert.equal(pkg.license, 'MIT')
  assert.equal(pkg.type, 'module')
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(pkg.dependencies, undefined)
  assert.equal(pkg.engines.node, '>=22.19.0')
  const patch = JSON.parse(await read(pkg.dsh.bundle.patch))
  assert.deepEqual(patch, [{ insert: [{ id: 'dsh-gpt-image-studio', name: 'dsh-gpt-image-studio', config: {} }] }])
  for (const file of ['locale/en.json', 'locale/zh.json']) {
    const meta = JSON.parse(await read(file)).meta
    assert.match(meta.title, /GPT Image Studio/)
    assert.ok(meta.description.length > 20)
    assert.equal(meta.detail, 'docs/DETAIL.md')
  }
  const files = pkg.files
  assert.ok(files.includes('src'))
  assert.ok(files.includes('assets/screenshots'))
  assert.ok(!files.includes('docs'), 'internal review/verification documents must not enter the distribution automatically')
})

test('actual npm pack contains only runtime/user assets, resolves its entries and has no private data or embedded image metadata', async t => {
  const temp = await mkdtemp(join(tmpdir(), 'gpt-image-pack-test-'))
  t.after(async () => { await rm(temp, { recursive: true, force: true }) })
  const cache = join(temp, 'cache')
  const destination = join(temp, 'tarball')
  const extract = join(temp, 'unpacked')
  await run('mkdir', ['-p', destination, extract, cache])
  const { stdout } = await run('npm', [
    'pack', '--json', '--ignore-scripts', '--offline', '--cache', cache, '--pack-destination', destination
  ], { cwd: root, maxBuffer: 4 * 1024 * 1024 })
  const [packed] = JSON.parse(stdout)
  assert.equal(packed.name, 'dsh-gpt-image-studio')
  assert.equal(packed.version, '0.1.0-beta.5.1')
  assert.ok(packed.files.length > 0)
  const archive = join(destination, packed.filename)
  await run('tar', ['-xzf', archive, '-C', extract])
  const packageRoot = join(extract, 'package')
  const files = await walk(packageRoot)
  assert.ok(files.includes('index.js'))
  assert.ok(files.includes('client.js'))
  assert.ok(files.includes('src/providers.js'))
  assert.ok(files.includes('src/studio.js'))
  assert.ok(files.includes('src/image.js'))
  assert.ok(files.includes('src/platform.js'))
  assert.ok(files.includes('docs/DETAIL.md'))
  assert.ok(files.includes('assets/icon-180.png'))
  assert.ok(files.includes('assets/screenshots/studio-light.png'))
  for (const file of files) {
    assert.doesNotMatch(file, /^\.github\//, file)
    assert.doesNotMatch(file, /^tests\//, file)
    assert.doesNotMatch(file, /^scripts\//, file)
    assert.doesNotMatch(file, /^docs\/(?:VERIFICATION|RELEASE_CHECKLIST|REVIEW_HANDOFF)/, file)
    assert.doesNotMatch(file, /\.(?:tmp|tgz|log)$/, file)
  }
  const pkg = JSON.parse(await readFile(join(packageRoot, 'package.json'), 'utf8'))
  for (const [subpath, target] of Object.entries(pkg.exports)) {
    if (subpath.includes('*')) continue
    const file = join(packageRoot, target)
    assert.ok((await stat(file)).isFile(), `${subpath} -> ${target}`)
  }
  const imported = await import(pathToFileURL(join(packageRoot, 'index.js')).href)
  assert.equal(typeof imported.apply, 'function')
  assert.deepEqual(imported.inject, ['tools', 'credentials', 'webServer'])
  const studio = await import(pathToFileURL(join(packageRoot, 'src/studio.js')).href)
  assert.equal(typeof studio.studio, 'function')
  assert.equal(studio.TOOL_NAME, 'gpt_image_studio_26')

  const oldPrivate = 'a3fee' + 'c26'
  const oldScope = '@dsh-' + 'local/view-'
  const secretPatterns = [
    /sk-(?:proj-)?[A-Za-z0-9_-]{20,}/,
    /gh[pousr]_[A-Za-z0-9]{20,}/,
    /github_pat_[A-Za-z0-9_]{20,}/,
    /\/Users\/[^/\s]+/
  ]
  for (const file of files) {
    const buffer = await readFile(join(packageRoot, file))
    if (file.endsWith('.png')) {
      assert.equal(buffer.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', file)
      assert.equal(buffer.includes(Buffer.from('eXIf')), false, `${file} must not contain EXIF`)
      continue
    }
    const text = buffer.toString('utf8')
    for (const pattern of secretPatterns) assert.doesNotMatch(text, pattern, file)
    assert.equal(text.includes(oldPrivate), false, file)
    assert.equal(text.includes(oldScope), false, file)
    assert.doesNotMatch(text, /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/, file)
  }
  assert.ok(files.length < 40, 'distribution should stay small')
})

test('release documentation set is self-consistent and contains no old private-plugin identifiers', async () => {
  for (const file of [
    'README.md', 'README.zh-CN.md', 'LICENSE', 'PRIVACY.md', 'SECURITY.md', 'CONTRIBUTING.md', 'CHANGELOG.md',
    'docs/DETAIL.md', 'docs/ARCHITECTURE.md', 'docs/VERIFICATION.md', 'docs/RELEASE_CHECKLIST.md',
    '.github/workflows/ci.yml', '.github/ISSUE_TEMPLATE/bug_report.yml', '.github/ISSUE_TEMPLATE/feature_request.yml',
    'assets/screenshots/README.md'
  ]) assert.ok((await read(file)).length > 30, file)
  const oldPrivate = 'a3fee' + 'c26'
  const oldScope = '@dsh-' + 'local/view-'
  for (const file of ['README.md', 'README.zh-CN.md', 'CHANGELOG.md', 'tests/package.test.mjs', 'tests/helpers.mjs']) {
    const text = await read(file)
    assert.equal(text.includes(oldPrivate), false, file)
    assert.equal(text.includes(oldScope), false, file)
  }
  const zh = await read('README.zh-CN.md')
  const { version, name } = JSON.parse(await read('package.json'))
  for (const content of [zh, await read('README.md')]) {
    const prefix = 'https://github.com/chd44/dsh-gpt-image-studio/releases/download/v' + version + '/'
    for (const file of [name + '-' + version + '.tgz', name + '-' + version + '.zip', 'SHA256SUMS.txt']) {
      assert.ok(content.includes(prefix + file), file)
    }
  }
  assert.match(zh, /API Key/)
  assert.match(zh, /macOS/)
  assert.match(zh, /预计支持|未实机验证/)
  assert.match(zh, /费用|计费/)
  const privacy = await read('PRIVACY.md')
  assert.match(privacy, /OpenAI/)
  assert.match(privacy, /prompt/i)
})
