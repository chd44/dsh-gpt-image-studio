import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const clientPath = fileURLToPath(new URL('../client.js', import.meta.url))

test('client registers one matching sidebar and main panel and removes them on disposal', async () => {
  assert.ok(existsSync(clientPath))
  let mod
  globalThis.window = { __ModuleLoader__: { load: value => { mod = value } } }
  await import('../client.js')
  assert.equal(mod.id, 'dsh-gpt-image-studio')
  const slots = []
  const effects = []
  const nav = []
  let selected
  mod.factory(() => ({})).apply({
    effect: f => effects.push(f()),
    locale: { getLocale: () => ({ active: 'zh' }) },
    layout: {
      panelInfo: { getSnapshot: () => ({ activePanelId: selected }) },
      selectPanel: value => nav.push(value)
    },
    slots: {
      inject: (name, fn) => effects.push(fn()),
      register: value => { slots.push(value); return () => slots.splice(slots.indexOf(value), 1) }
    }
  })
  const main = slots.find(value => value.name === 'main')
  const sidebar = slots.find(value => value.name === 'sidebar.panellist')
  assert.ok(main)
  assert.ok(sidebar)
  assert.equal(main.key, 'dsh-gpt-image-studio:studio')
  assert.equal(sidebar.id, main.key)
  selected = main.key
  effects.reverse().forEach(f => f?.())
  assert.deepEqual(nav, [null])
  assert.equal(slots.length, 0)
})
