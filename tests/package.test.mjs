import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const read = path => readFile(join(root, path), 'utf8')

test('publishable package metadata, bundle patch and bilingual metadata are consistent', async () => {
  const pkg = JSON.parse(await read('package.json'))
  assert.equal(pkg.name, 'dsh-gpt-image-studio')
  assert.equal(pkg.version, '0.1.0-beta.1')
  assert.equal(pkg.license, 'MIT')
  assert.equal(pkg.type, 'module')
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(pkg.scripts.test, 'node --test')
  assert.ok(pkg.files.includes('src'))
  assert.equal(pkg.dependencies, undefined)

  const patch = JSON.parse(await read(pkg.dsh.bundle.patch))
  const row = patch[0].insert[0]
  assert.equal(row.id, 'dsh-gpt-image-studio')
  assert.equal(row.name, 'dsh-gpt-image-studio')

  const en = JSON.parse(await read('locale/en.json'))
  const zh = JSON.parse(await read('locale/zh.json'))
  assert.match(en.meta.title, /GPT Image Studio/)
  assert.match(zh.meta.title, /GPT Image Studio/)
  assert.ok(en.meta.description.length > 20)
  assert.ok(zh.meta.description.length > 20)

  const client = await read('client.js')
  assert.match(client, /dsh-gpt-image-studio/)
  assert.doesNotMatch(client, /a3feec26|@dsh-local\/view-|dsh-image-a3feec26/)
})

test('distribution source contains no local credentials, personal gallery paths or private plugin identifiers', async () => {
  const pkg = JSON.parse(await read('package.json'))
  const files = ['index.js', 'client.js', 'cordis.patch.yml', 'icon.svg', 'locale/en.json', 'locale/zh.json', 'package.json']
  for (const file of files) {
    const text = await read(file)
    assert.doesNotMatch(text, /\/Users\/[^/]+|a3feec26|@dsh-local\/view-|sk-[A-Za-z0-9_-]{20,}/, file)
    assert.doesNotMatch(text, /gho_[A-Za-z0-9]+|github_pat_[A-Za-z0-9_]+/, file)
    assert.ok(!text.includes('test-key'), file)
  }
  const entries = await readdir(root)
  assert.ok(!entries.some(name => /\.(png|jpe?g|webp|gif)$/i.test(name)), 'no personal or generated images at project root')
})

test('release documentation set exists and declares beta limits and privacy boundaries', async () => {
  for (const file of [
    'README.md', 'README.zh-CN.md', 'LICENSE', 'PRIVACY.md', 'SECURITY.md', 'CONTRIBUTING.md', 'CHANGELOG.md',
    '.github/workflows/ci.yml', '.github/ISSUE_TEMPLATE/bug_report.yml', '.github/ISSUE_TEMPLATE/feature_request.yml'
  ]) assert.ok((await read(file)).length > 30, file)
  const zh = await read('README.zh-CN.md')
  assert.match(zh, /API Key/)
  assert.match(zh, /macOS/)
  assert.match(zh, /费用|计费/)
  assert.match(zh, /0\.1\.0-beta\.1/)
  const privacy = await read('PRIVACY.md')
  assert.match(privacy, /OpenAI/)
  assert.match(privacy, /提示词|prompt/i)
})
