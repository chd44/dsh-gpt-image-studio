import test from 'node:test'
import assert from 'node:assert/strict'
import { inspectImage, validateMask, decodeImageDataUrl } from '../src/image.js'
import {
  makePng, oversizedPng, jpeg, webp, dataUrl, makeAdam7Png, truncatedInterlacedPng,
  palettePng, withoutPngChunk, progressiveJpeg, losslessWebp, vp8xOnlyWebp
} from './helpers.mjs'

test('PNG inspection validates dimensions, CRC, compressed rows and actual alpha pixels', () => {
  const valid = makePng(180, 180, { colorType: 6, mode: 'mixed' })
  const info = inspectImage(valid)
  assert.equal(info.format, 'png')
  assert.equal(info.width, 180)
  assert.equal(info.height, 180)
  assert.equal(info.hasAlpha, true)
  assert.equal(info.transparentPixels, 180 * 90)
  assert.equal(info.opaquePixels, 180 * 90)
  assert.equal(validateMask(valid, { width: 180, height: 180 }).format, 'png')
  assert.equal(inspectImage(makePng(3, 2, { colorType: 2 })).hasAlpha, false)
  assert.throws(() => inspectImage(Buffer.from('89504e470d0a1a0a', 'hex')), /png/)
  const badCrc = Buffer.from(valid)
  badCrc[29] ^= 1
  assert.throws(() => inspectImage(badCrc), /png-crc/)
  assert.throws(() => inspectImage(valid.subarray(0, valid.length - 8)), /png/)
})

test('mask validation rejects missing alpha, no transparent pixels, all-transparent masks and wrong dimensions', () => {
  const dims = { width: 4, height: 4 }
  assert.throws(() => validateMask(makePng(4, 4, { colorType: 6, mode: 'opaque' }), dims), /mask-no-transparency/)
  assert.throws(() => validateMask(makePng(4, 4, { colorType: 6, mode: 'clear' }), dims), /mask-all-transparent/)
  assert.throws(() => validateMask(makePng(4, 4, { colorType: 2 }), dims), /mask-alpha/)
  assert.throws(() => validateMask(makePng(2, 2, { mode: 'mixed' }), dims), /mask-dimensions/)
  assert.throws(() => validateMask(makePng(4, 4, { mode: 'mixed' }), { width: 5, height: 4 }), /mask-dimensions/)
})

test('JPEG and WebP dimensions are parsed for reference-image validation', () => {
  const j = inspectImage(jpeg())
  assert.deepEqual({ format: j.format, width: j.width, height: j.height, alpha: j.hasAlpha }, { format: 'jpeg', width: 2, height: 3, alpha: false })
  const w = inspectImage(webp())
  assert.deepEqual({ format: w.format, width: w.width, height: w.height }, { format: 'webp', width: 2, height: 3 })
})

test('data URL decoding is strict about media type and base64 shape', () => {
  const png = makePng(2, 2)
  assert.equal(decodeImageDataUrl(dataUrl(png)).buffer.equals(png), true)
  assert.throws(() => decodeImageDataUrl(`data:image/gif;base64,${png.toString('base64')}`), /image/)
  assert.throws(() => decodeImageDataUrl(`data:image/png;base64,${png.toString('base64').slice(0, -1)}`), /image/)
  assert.throws(() => decodeImageDataUrl('https://example.test/a.png'), /image/)
  assert.throws(() => decodeImageDataUrl(dataUrl(png), 20), /image/)
})

test('PNG pixel budget rejects a tiny compressed image declaring 6000×6000 before inflate', () => {
  const bomb = oversizedPng(6000, 6000)
  assert.ok(bomb.length < 1000)
  assert.throws(() => inspectImage(bomb), /png-pixels/)
})

test('Adam7 interlaced RGBA PNG decodes every pass and rejects a truncated compressed payload', () => {
  const info = inspectImage(makeAdam7Png(16, 16))
  assert.equal(info.width, 16)
  assert.equal(info.height, 16)
  assert.equal(info.interlaced, true)
  assert.equal(info.transparentPixels, 128)
  assert.equal(info.opaquePixels, 128)
  assert.throws(() => inspectImage(truncatedInterlacedPng(160, 160)), /png-size/)
})

test('indexed-color PNG requires a valid palette while valid palette and progressive JPEG/WebP samples remain accepted', () => {
  assert.equal(inspectImage(palettePng()).colorType, 3)
  assert.throws(() => inspectImage(withoutPngChunk(palettePng(), 'PLTE')), /png-palette/)
  assert.equal(inspectImage(progressiveJpeg()).format, 'jpeg')
  assert.equal(inspectImage(losslessWebp()).format, 'webp')
})

test('WebP must contain a real image frame, not only a VP8X canvas header', () => {
  assert.throws(() => inspectImage(vp8xOnlyWebp()), /webp-structure/)
})
