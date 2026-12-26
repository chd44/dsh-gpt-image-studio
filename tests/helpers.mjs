import { deflateSync } from 'node:zlib'
import {
  mkdir, mkdtemp, readFile, readdir, writeFile, lstat, realpath, unlink, chmod, rename, rm, rmdir
} from 'node:fs/promises'
import { join, basename } from 'node:path'
import { tmpdir } from 'node:os'

export const JPEG_B64 = '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAADAAIDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDIooor5E+4P//Z'
export const WEBP_B64 = 'UklGRjgAAABXRUJQVlA4ICwAAADQAQCdASoCAAMAAUAmJaACdLoB+AADsAD+6Di/+YJX5Bu1D/56ZrzB/hYAAA=='
export const PALETTE_PNG_B64 = 'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAMAAAAoLQ9TAAADAFBMVEUA/wAB/gMC/QYD/AkE+wwF+g8G+RIH+BUI9xgJ9hsK9R4L9CEM8yQN8icO8SoP8C0Q7zAR7jMS7TYT7DkU6zwV6j8W6UIX6EUY50gZ5ksa5U4b5FEc41Qd4lce4Vof4F0g32Ah3mMi3WYj3Gkk22wl2m8m2XIn2HUo13gp1nsq1X4r1IEs04Qt0ocu0Yov0I0wz5AxzpMyzZYzzJk0y5w1yp82yaI3yKU4x6g5xqs6xa47xLE8w7Q9wrc+wbo/wL1Av8BBvsNCvcZDvMlEu8xFus9GudJHuNVIt9hJtttKtd5LtOFMs+RNsudOsepPsO1Qr/BRrvNSrfZTrPlUq/xVqv9WqQJXqAVYpwhZpgtapQ5bpBFcoxRdohdeoRpfoB1gnyBhniNinSZjnClkmyxlmi9mmTJnmDVolzhpljtqlT5rlEFsk0RtkkdukUpvkE1wj1BxjlNyjVZzjFl0i1x1il92iWJ3iGV4h2h5hmt6hW57hHF8g3R9gnd+gXp/gH2Af4CBfoOCfYaDfImEe4yFeo+GeZKHeJWId5iJdpuKdZ6LdKGMc6SNcqeOcaqPcK2Qb7CRbrOSbbaTbLmUa7yVar+WacKXaMWYZ8iZZsuaZc6bZNGcY9SdYteeYdqfYN2gX+ChXuOiXeajXOmkW+ylWu+mWfKnWPWoV/ipVvuqVf6rVAGsUwStUgeuUQqvUA2wTxCxThOyTRazTBm0Sxy1Sh+2SSK3SCW4Ryi5Riu6RS67RDG8QzS9Qje+QTq/QD3AP0DBPkPCPUbDPEnEO0zFOk/GOVLHOFXIN1jJNlvKNV7LNGHMM2TNMmfOMWrPMG3QL3DRLnPSLXbTLHnUK3zVKn/WKYLXKIXYJ4jZJovaJY7bJJHcI5TdIpfeIZrfIJ3gH6DhHqPiHabjHKnkG6zlGq/mGbLnGLXoF7jpFrvqFb7rFMHsE8TtEsfuEcrvEM3wD9DxDtPyDdbzDNn0C9z1Ct/2CeL3COX4B+j5Buv6Be77BPH8A/T9Avf+Afr/AP1KcKcSAAABG0lEQVR4nAEQAe/+AAABAgMEBQYHCAkKCwwNDg8AEBESExQVFhcYGRobHB0eHwAgISIjJCUmJygpKissLS4vADAxMjM0NTY3ODk6Ozw9Pj8AQEFCQ0RFRkdISUpLTE1OTwBQUVJTVFVWV1hZWltcXV5fAGBhYmNkZWZnaGlqa2xtbm8AcHFyc3R1dnd4eXp7fH1+fwCAgYKDhIWGh4iJiouMjY6PAJCRkpOUlZaXmJmam5ydnp8AoKGio6SlpqeoqaqrrK2urwCwsbKztLW2t7i5uru8vb6/AMDBwsPExcbHyMnKy8zNzs8A0NHS09TV1tfY2drb3N3e3wDg4eLj5OXm5+jp6uvs7e7vAPDx8vP09fb3+Pn6+/z9/v8Wc3+BRyMQBAAAAABJRU5ErkJggg=='
export const PROGRESSIVE_JPEG_B64 = '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wgARCAAQABADASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAABQb/xAAVAQEBAAAAAAAAAAAAAAAAAAADBP/aAAwDAQACEAMQAAABjWaFk5//xAAWEAADAAAAAAAAAAAAAAAAAAAAAwT/2gAIAQEAAQUCVMKmFTCpj//EABcRAAMBAAAAAAAAAAAAAAAAAAAEBWH/2gAIAQMBAT8BQqaf/8QAFhEAAwAAAAAAAAAAAAAAAAAAAAID/9oACAECAQE/AUqf/8QAFBABAAAAAAAAAAAAAAAAAAAAIP/aAAgBAQAGPwIf/8QAFxABAQEBAAAAAAAAAAAAAAAAAGEhMf/aAAgBAQABPyGLjiKL/9oADAMBAAIAAwAAABDP/8QAFREBAQAAAAAAAAAAAAAAAAAAADH/2gAIAQMBAT8Qkf/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQIBAT8Qf//EABcQAAMBAAAAAAAAAAAAAAAAAAAxwfH/2gAIAQEAAT8QXJmi5Fyf/9k='
export const LOSSLESS_WEBP_B64 = 'UklGRkIAAABXRUJQVlA4TDUAAAAvD8ADELkyRPQ/dhHR/4CZtm1MofzpZvdegUCKE9hzsWCK96WUgKDI/9EmAEH7lYZjAv0eAAA='
const JPEG_ROTATED_B64 = '/9j/4AAQSkZJRgABAQAAAQABAAD/4QAiRXhpZgAATU0AKgAAAAgAAQESAAMAAAABAAYAAAAAAAD/2wBDAAUDBAQEAwUEBAQFBQUGBwwIBwcHBw8LCwkMEQ8SEhEPERETFhwXExQaFRERGCEYGh0dHx8fExciJCIeJBweHx7/2wBDAQUFBQcGBw4ICA4eFBEUHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh7/wAARCAACAAQDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDy+iiiv1M/PD//2Q=='

const crcTable = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()
function crc32(buffer) {
  let c = 0xffffffff
  for (const byte of buffer) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function chunk(type, data) {
  const name = Buffer.from(type, 'latin1')
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])))
  return Buffer.concat([length, name, data, crc])
}

/**
 * Build a small valid PNG for tests. RGBA mode supports alpha masks; RGB mode
 * has no alpha channel. Rows use filter 0 unless `filter` is supplied.
 */
export function makePng(width = 2, height = 2, options = {}) {
  const colorType = options.colorType ?? 6
  const channels = colorType === 6 ? 4 : colorType === 2 ? 3 : invalidColor(colorType)
  const mode = options.mode ?? 'mixed'
  const rows = []
  for (let y = 0; y < height; y++) {
    const row = Buffer.alloc(1 + width * channels)
    row[0] = options.filter ?? 0
    for (let x = 0; x < width; x++) {
      const at = 1 + x * channels
      const alpha = colorType === 6 ? (mode === 'opaque' ? 255 : mode === 'clear' ? 0 : (x < width / 2 ? 0 : 255)) : undefined
      row[at] = (x * 31 + y * 11) & 0xff
      row[at + 1] = (x * 17 + y * 29) & 0xff
      row[at + 2] = (x * 7 + y * 43) & 0xff
      if (channels === 4) row[at + 3] = alpha
    }
    rows.push(row)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = colorType
  const png = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(Buffer.concat(rows))),
    chunk('IEND', Buffer.alloc(0))
  ])
  return png
}
function invalidColor(colorType) { throw Error('unsupported test color type ' + colorType) }
/** Build an actual Adam7-interlaced 8-bit RGBA PNG (filter 0 in each pass). */
export function makeAdam7Png(width = 16, height = 16) {
  const passes = [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]]
  const parts = []
  for (const [startX, startY, stepX, stepY] of passes) {
    const pw = Math.ceil((width - startX) / stepX)
    const ph = Math.ceil((height - startY) / stepY)
    if (pw <= 0 || ph <= 0) continue
    const rows = []
    for (let py = 0; py < ph; py++) {
      const row = Buffer.alloc(1 + pw * 4)
      for (let px = 0; px < pw; px++) {
        const x = startX + px * stepX, y = startY + py * stepY
        const at = 1 + px * 4
        row[at] = (x * 13 + y * 3) & 0xff
        row[at + 1] = (y * 17) & 0xff
        row[at + 2] = ((x + y) * 7) & 0xff
        row[at + 3] = x < Math.floor(width / 2) ? 0 : 255
      }
      rows.push(row)
    }
    parts.push(Buffer.concat(rows))
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8; ihdr[9] = 6; ihdr[12] = 1
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(Buffer.concat(parts))), chunk('IEND', Buffer.alloc(0))
  ])
}

/** A tiny compressed Adam7 PNG claiming 160x160 but decoding to only five bytes. */
export function truncatedInterlacedPng(width = 160, height = 160) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8; ihdr[9] = 6; ihdr[12] = 1
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(Buffer.from('12345'))), chunk('IEND', Buffer.alloc(0))
  ])
}


/** Tiny compressed PNG declaring huge dimensions; used to test pre-inflate budgets. */
/** Remove one whole PNG chunk; used to build a palette image without its required PLTE. */
export function withoutPngChunk(png, wanted) {
  const parts=[png.subarray(0,8)]
  let p=8
  while(p+12<=png.length){ const len=png.readUInt32BE(p); const type=png.toString('latin1',p+4,p+8); const end=p+12+len; if(type!==wanted) parts.push(png.subarray(p,end)); p=end }
  return Buffer.concat(parts)
}

/** A WebP with only a VP8X canvas header and no actual image frame chunk. */
export function vp8xOnlyWebp(width = 16, height = 16) {
  const data=Buffer.alloc(10); data.writeUIntLE(width-1,4,3); data.writeUIntLE(height-1,7,3)
  const chunk=Buffer.concat([Buffer.from('VP8X'), Buffer.from([10,0,0,0]), data])
  const payload=Buffer.concat([Buffer.from('WEBP'),chunk]); const head=Buffer.alloc(8); head.write('RIFF',0,'latin1'); head.writeUInt32LE(payload.length,4)
  return Buffer.concat([head,payload])
}

export function oversizedPng(width = 6000, height = 6000) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(Buffer.alloc(64))),
    chunk('IEND', Buffer.alloc(0))
  ])
}

export const dataUrl = (buffer, mime = 'image/png') => `data:${mime};base64,${buffer.toString('base64')}`
export const jpeg = () => Buffer.from(JPEG_B64, 'base64')
export const jpegRotated = () => Buffer.from(JPEG_ROTATED_B64, 'base64')
export const webp = () => Buffer.from(WEBP_B64, 'base64')
export const palettePng = () => Buffer.from(PALETTE_PNG_B64, 'base64')
export const progressiveJpeg = () => Buffer.from(PROGRESSIVE_JPEG_B64, 'base64')
export const losslessWebp = () => Buffer.from(LOSSLESS_WEBP_B64, 'base64')

export const validKey = { resolve: async ref => ref === 'OPENAI_API_KEY' ? { value: 'fake-key' } : undefined }
export const tokenUsage = { input_tokens: 10, output_tokens: 20, total_tokens: 30 }

export async function tempDir(t) {
  const base = await realpath(tmpdir())
  const dir = await mkdtemp(join(base, 'gpt-image-studio-test-'))
  t.after(async () => {
    if (dir.startsWith(join(base, 'gpt-image-studio-test-'))) await rm(dir, { recursive: true, force: true })
  })
  return dir
}

export const storage = {
  mkdir, readFile, readdir, writeFile, lstat, realpath, unlink, chmod, rename, rmdir
}

export function fakeFiles(fail = {}) {
  let trashDir
  const calls = { trash: [], restore: [], reveal: [] }
  return {
    capabilities: { trash: true, reveal: true },
    calls,
    async init() { trashDir = await mkdtemp(join(await realpath(tmpdir()), 'gpt-image-studio-trash-')) },
    async trashOne(path) {
      calls.trash.push(path)
      if (fail.trash?.(path, calls.trash.length)) throw Error('injected-trash')
      if (!trashDir) await this.init()
      const target = join(trashDir, `${calls.trash.length}-${basename(path)}`)
      await rename(path, target)
      return target
    },
    async restoreOne(trashPath, originalPath) {
      calls.restore.push(trashPath)
      if (fail.restore?.(trashPath, originalPath)) throw Error('injected-restore')
      await rename(trashPath, originalPath)
    },
    async reveal(path) {
      calls.reveal.push(path)
      if (fail.reveal?.(path)) throw Error('injected-reveal')
    }
  }
}

export function deferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

export function okResponse(png = makePng(2, 2), usage = tokenUsage) {
  return Response.json({ data: [{ b64_json: png.toString('base64') }], usage })
}
