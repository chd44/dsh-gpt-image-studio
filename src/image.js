import { inflateSync } from 'node:zlib'

export class ImageValidationError extends Error {}

const PNG_SIGNATURE = Buffer.from('89504e470d0a1a0a', 'hex')
const MAX_PIXEL_DIMENSION = 65535
export const MAX_IMAGE_PIXELS = 16_000_000
export const MAX_IMAGE_BYTES = 16 * 1024 * 1024
export const MAX_OUTPUT_IMAGE_BYTES = 64 * 1024 * 1024
const MAX_DECODED_PNG_BYTES = 64 * 1024 * 1024

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let value = n
    for (let bit = 0; bit < 8; bit++) value = (value & 1) ? (0xedb88320 ^ (value >>> 1)) : (value >>> 1)
    table[n] = value >>> 0
  }
  return table
})()

function crc32(...parts) {
  let value = 0xffffffff
  for (const part of parts) {
    for (const byte of part) value = CRC_TABLE[(value ^ byte) & 0xff] ^ (value >>> 8)
  }
  return (value ^ 0xffffffff) >>> 0
}

function invalid(detail = 'image') {
  throw new ImageValidationError(detail)
}

/**
 * Decode one strict image data URL. This does not inspect the image itself.
 * @param {unknown} value data URL
 * @param {number} maxLength maximum data URL string length
 * @returns {{mime: string, format: string, buffer: Buffer}}
 */
export function decodeImageDataUrl(value, maxLength = 24000000) {
  if (typeof value !== 'string' || value.length >= maxLength) invalid('image')
  const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value)
  if (!match || match[2].length % 4 !== 0) invalid('image')
  const buffer = Buffer.from(match[2], 'base64')
  if (buffer.length < 12) invalid('image')
  if (buffer.length > MAX_IMAGE_BYTES) invalid('image-bytes')
  return { mime: 'image/' + match[1], format: match[1], buffer }
}

function paeth(a, b, c) {
  const p = a + b - c
  const pa = Math.abs(p - a)
  const pb = Math.abs(p - b)
  const pc = Math.abs(p - c)
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c
}

function unfilterPng(raw, width, height, channels, bitDepth) {
  const rowBytes = Math.ceil(width * channels * bitDepth / 8)
  const bytesPerPixel = Math.max(1, Math.ceil(channels * bitDepth / 8))
  const stride = rowBytes + 1
  if (raw.length !== stride * height) invalid('png-size')
  const output = Buffer.allocUnsafe(rowBytes * height)
  for (let y = 0; y < height; y++) {
    const filter = raw[y * stride]
    if (filter > 4) invalid('png-filter')
    const source = y * stride + 1
    const target = y * rowBytes
    const previous = target - rowBytes
    for (let x = 0; x < rowBytes; x++) {
      const left = x >= bytesPerPixel ? output[target + x - bytesPerPixel] : 0
      const up = y > 0 ? output[previous + x] : 0
      const upLeft = y > 0 && x >= bytesPerPixel ? output[previous + x - bytesPerPixel] : 0
      let predictor = 0
      if (filter === 1) predictor = left
      else if (filter === 2) predictor = up
      else if (filter === 3) predictor = Math.floor((left + up) / 2)
      else if (filter === 4) predictor = paeth(left, up, upLeft)
      output[target + x] = (raw[source + x] + predictor) & 0xff
    }
  }
  return output
}

function validatePaletteIndices(pixels, width, height, bitDepth, entries) {
  const rowBytes = Math.ceil(width * bitDepth / 8)
  const mask = (1 << bitDepth) - 1
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const bit = x * bitDepth
      const value = (pixels[y * rowBytes + (bit >> 3)] >> (8 - bitDepth - (bit & 7))) & mask
      if (value >= entries) invalid('png-palette-index')
    }
  }
}

function inspectPng(buffer) {
  if (buffer.length < 33 || !buffer.subarray(0, 8).equals(PNG_SIGNATURE)) invalid('png')
  let position = 8
  let header
  let colorType
  let hasTransparencyChunk = false
  let hasPalette = false
  let paletteEntries = 0
  const idat = []
  let ended = false
  let sawIdat = false
  let idatEnded = false
  while (position + 12 <= buffer.length) {
    const length = buffer.readUInt32BE(position)
    if (length > 0x7fffffff || position + length + 12 > buffer.length) invalid('png-chunk')
    const typeBuffer = buffer.subarray(position + 4, position + 8)
    const type = typeBuffer.toString('latin1')
    if (!/^[A-Za-z]{4}$/.test(type)) invalid('png-chunk')
    const dataStart = position + 8
    const dataEnd = dataStart + length
    const data = buffer.subarray(dataStart, dataEnd)
    const expectedCrc = buffer.readUInt32BE(dataEnd)
    if (crc32(typeBuffer, data) !== expectedCrc) invalid('png-crc')
    if (!header && type !== 'IHDR') invalid('png-header')
    if (type === 'IHDR') {
      if (header || length !== 13) invalid('png-header')
      const width = data.readUInt32BE(0)
      const height = data.readUInt32BE(4)
      const bitDepth = data[8]
      colorType = data[9]
      const compression = data[10]
      const filter = data[11]
      const interlace = data[12]
      const validDepths = { 0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16] }
      if (!width || !height || width > MAX_PIXEL_DIMENSION || height > MAX_PIXEL_DIMENSION) invalid('png-dimensions')
      if (width * height > MAX_IMAGE_PIXELS) invalid('png-pixels')
      if (!validDepths[colorType]?.includes(bitDepth) || compression !== 0 || filter !== 0 || interlace > 1) invalid('png-header')
      header = { width, height, bitDepth, colorType, interlace }
    } else if (type === 'PLTE') {
      if (sawIdat || hasPalette || !length || length % 3) invalid('png-palette')
      if (colorType === 0 || colorType === 4) invalid('png-palette')
      paletteEntries = length / 3
      if (paletteEntries > 256) invalid('png-palette')
      if (colorType === 3 && paletteEntries > (1 << header.bitDepth)) invalid('png-palette')
      hasPalette = true
    } else if (type === 'IDAT') {
      if (idatEnded) invalid('png-idat-order')
      if (colorType === 3 && !hasPalette) invalid('png-palette')
      sawIdat = true
      idat.push(data)
    } else if (type === 'tRNS') {
      if (sawIdat) invalid('png-trns-order')
      if (colorType === 3) {
        if (!hasPalette || !length || length > paletteEntries) invalid('png-trns')
      } else if (colorType === 0 ? length !== 2 : colorType === 2 ? length !== 6 : true) {
        invalid('png-trns')
      }
      hasTransparencyChunk = true
    } else if (type === 'IEND') {
      if (length !== 0) invalid('png-end')
      ended = true
    } else {
      // Unknown critical chunks cannot be safely decoded; ancillary chunks are optional.
      if (type[0] >= 'A' && type[0] <= 'Z') invalid('png-critical')
    }
    if (type !== 'IDAT' && sawIdat) idatEnded = true
    position = dataEnd + 4
    if (ended) break
  }
  if (!header || !ended || idat.length === 0 || position !== buffer.length) invalid('png-structure')
  if (colorType === 3 && !hasPalette) invalid('png-palette')
  const channels = ({ 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 })[colorType]
  const passes = [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]]
  const passGeometry = header.interlace === 0
    ? [{ width: header.width, height: header.height }]
    : passes.map(([startX, startY, stepX, stepY]) => ({
      width: Math.ceil((header.width - startX) / stepX),
      height: Math.ceil((header.height - startY) / stepY)
    })).filter(pass => pass.width > 0 && pass.height > 0)
  let expected = 0
  for (const pass of passGeometry) {
    const rowBytes = Math.ceil(pass.width * channels * header.bitDepth / 8)
    expected += (rowBytes + 1) * pass.height
  }
  if (expected > MAX_DECODED_PNG_BYTES) invalid('png-decoded-size')
  let raw
  try {
    raw = inflateSync(Buffer.concat(idat), { maxOutputLength: expected })
  } catch {
    invalid('png-compressed')
  }
  if (raw.length !== expected) invalid('png-size')
  let transparentPixels = 0
  let opaquePixels = 0
  let offset = 0
  for (const pass of passGeometry) {
    const rowBytes = Math.ceil(pass.width * channels * header.bitDepth / 8)
    const passBytes = (rowBytes + 1) * pass.height
    const pixels = unfilterPng(raw.subarray(offset, offset + passBytes), pass.width, pass.height, channels, header.bitDepth)
    offset += passBytes
    if (colorType === 3) validatePaletteIndices(pixels, pass.width, pass.height, header.bitDepth, paletteEntries)
    if ((colorType === 6 || colorType === 4) && header.bitDepth === 8) {
      const alphaIndex = colorType === 6 ? 3 : 1
      for (let index = alphaIndex; index < pixels.length; index += channels) {
        if (pixels[index] === 0) transparentPixels++
        if (pixels[index] === 255) opaquePixels++
      }
    }
  }
  if (offset !== raw.length) invalid('png-size')
  return {
    format: 'png', mime: 'image/png', width: header.width, height: header.height,
    bitDepth: header.bitDepth, colorType, interlaced: header.interlace === 1,
    hasAlpha: colorType === 4 || colorType === 6 || hasTransparencyChunk,
    transparentPixels, opaquePixels, channels
  }
}
function inspectJpeg(buffer) {
  if (buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8) invalid('jpeg')
  const sofMarkers = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf])
  const arithmetic = new Set([0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf])
  let position = 2
  let dimensions
  let frameComponents = null
  let sofMarker = null
  let sawScan = false
  let sawDqt = false
  let sawDht = false
  let ended = false
  while (position < buffer.length) {
    if (buffer[position] !== 0xff) invalid('jpeg-marker')
    while (position < buffer.length && buffer[position] === 0xff) position++
    if (position >= buffer.length) invalid('jpeg-marker')
    const marker = buffer[position++]
    if (marker === 0xd9) { ended = true; break }
    if (marker === 0xd8 || marker === 0x00) invalid('jpeg-marker')
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue
    if (position + 2 > buffer.length) invalid('jpeg-segment')
    const length = buffer.readUInt16BE(position)
    if (length < 2 || position + length > buffer.length) invalid('jpeg-segment')
    const dataStart = position + 2
    const dataEnd = position + length
    const data = buffer.subarray(dataStart, dataEnd)
    if (sofMarkers.has(marker)) {
      if (data.length < 6) invalid('jpeg-header')
      const precision = data[0]
      const height = data.readUInt16BE(1)
      const width = data.readUInt16BE(3)
      const components = data[5]
      if (!width || !height) invalid('jpeg-dimensions')
      if (![8, 12, 16].includes(precision)) invalid('jpeg-header')
      if (!components || data.length !== 6 + components * 3) invalid('jpeg-header')
      dimensions = { width, height }
      frameComponents = new Set()
      for (let index = 0; index < components; index++) frameComponents.add(data[6 + index * 3])
      if (frameComponents.size !== components) invalid('jpeg-header')
      sofMarker = marker
    } else if (marker === 0xdb) {
      let cursor = 0
      while (cursor < data.length) {
        const definition = data[cursor++]
        const precision = definition >> 4
        const id = definition & 0x0f
        if (precision > 1 || id > 3) invalid('jpeg-dqt')
        const tableBytes = precision ? 128 : 64
        if (cursor + tableBytes > data.length) invalid('jpeg-dqt')
        cursor += tableBytes
      }
      if (!data.length || cursor !== data.length) invalid('jpeg-dqt')
      sawDqt = true
    } else if (marker === 0xc4) {
      let cursor = 0
      while (cursor < data.length) {
        const definition = data[cursor++]
        if ((definition >> 4) > 1 || (definition & 0x0f) > 3) invalid('jpeg-dht')
        if (cursor + 16 > data.length) invalid('jpeg-dht')
        let symbols = 0
        for (let index = 0; index < 16; index++) symbols += data[cursor + index]
        cursor += 16
        if (cursor + symbols > data.length) invalid('jpeg-dht')
        cursor += symbols
      }
      if (!data.length || cursor !== data.length) invalid('jpeg-dht')
      sawDht = true
    } else if (marker === 0xda) {
      if (!frameComponents || data.length < 4) invalid('jpeg-sos')
      const components = data[0]
      if (!components || components > 4 || data.length !== 4 + components * 2) invalid('jpeg-sos')
      for (let index = 0; index < components; index++) {
        if (!frameComponents.has(data[1 + index * 2])) invalid('jpeg-sos')
      }
      sawScan = true
    }
    position = dataEnd
    if (marker === 0xda) {
      let entropyBytes = 0
      while (position < buffer.length) {
        const byte = buffer[position++]
        if (byte !== 0xff) { entropyBytes++; continue }
        if (position >= buffer.length) invalid('jpeg-scan')
        const next = buffer[position]
        if (next === 0x00) { position++; entropyBytes++; continue }
        if (next >= 0xd0 && next <= 0xd7) { position++; continue }
        position-- // leave the next marker's 0xff for the outer loop
        break
      }
      if (!entropyBytes) invalid('jpeg-scan')
    }
  }
  if (!ended || position !== buffer.length) invalid('jpeg-structure')
  if (!dimensions || !sawScan || !sawDqt || !sofMarker) invalid('jpeg-structure')
  if (!arithmetic.has(sofMarker) && !sawDht) invalid('jpeg-structure')
  if (dimensions.width * dimensions.height > MAX_IMAGE_PIXELS) invalid('jpeg-pixels')
  return { format: 'jpeg', mime: 'image/jpeg', ...dimensions, hasAlpha: false, transparentPixels: 0, opaquePixels: 0 }
}
function inspectWebp(buffer) {
  if (buffer.length < 24 || buffer.toString('latin1', 0, 4) !== 'RIFF' || buffer.toString('latin1', 8, 12) !== 'WEBP') invalid('webp')
  const declared = buffer.readUInt32LE(4) + 8
  if (declared !== buffer.length) invalid('webp-size')
  let position = 12
  let dimensions
  let canvas
  let hasFrame = false
  let alpha = false
  let sawVp8x = false
  while (position + 8 <= buffer.length) {
    const type = buffer.toString('latin1', position, position + 4)
    const size = buffer.readUInt32LE(position + 4)
    const start = position + 8
    const end = start + size
    const next = end + (size & 1)
    if (end > buffer.length || next > buffer.length) invalid('webp-chunk')
    const data = buffer.subarray(start, end)
    if (type === 'VP8X') {
      if (sawVp8x || size !== 10) invalid('webp-header')
      sawVp8x = true
      alpha = (data[0] & 0x10) !== 0
      const width = 1 + data.readUIntLE(4, 3)
      const height = 1 + data.readUIntLE(7, 3)
      if (!width || !height) invalid('webp-dimensions')
      canvas = { width, height }
      dimensions = canvas
    } else if (type === 'VP8L') {
      if (size < 5) invalid('webp-header')
      if (data[0] !== 0x2f) invalid('webp-header')
      const bits = data.readUInt32LE(1)
      if ((bits >>> 29) !== 0) invalid('webp-header')
      const width = 1 + (bits & 0x3fff)
      const height = 1 + ((bits >>> 14) & 0x3fff)
      alpha = ((bits >>> 28) & 1) === 1 || alpha
      if (!width || !height) invalid('webp-dimensions')
      if (canvas && (canvas.width !== width || canvas.height !== height)) invalid('webp-dimensions')
      if (!dimensions) dimensions = { width, height }
      hasFrame = true
    } else if (type === 'VP8 ') {
      if (size < 10) invalid('webp-header')
      const tag = data[0] | (data[1] << 8) | (data[2] << 16)
      if ((tag & 1) !== 0) invalid('webp-header') // top-level still image must be a key frame
      const firstPartition = tag >>> 5
      if (firstPartition > size - 10) invalid('webp-header')
      if (data[3] !== 0x9d || data[4] !== 0x01 || data[5] !== 0x2a) invalid('webp-header')
      const width = data.readUInt16LE(6) & 0x3fff
      const height = data.readUInt16LE(8) & 0x3fff
      if (!width || !height) invalid('webp-dimensions')
      if (canvas && (canvas.width !== width || canvas.height !== height)) invalid('webp-dimensions')
      if (!dimensions) dimensions = { width, height }
      hasFrame = true
    } else if (type === 'ANMF') {
      if (size < 16) invalid('webp-header')
      hasFrame = true
    }
    position = next
  }
  if (position !== buffer.length || !dimensions || !hasFrame) invalid('webp-structure')
  if (dimensions.width * dimensions.height > MAX_IMAGE_PIXELS) invalid('webp-pixels')
  return { format: 'webp', mime: 'image/webp', ...dimensions, hasAlpha: alpha, transparentPixels: 0, opaquePixels: 0 }
}

/**
 * Inspect and structurally validate one PNG, JPEG or WebP file.
 * PNG CRC, chunk order, zlib data and (for non-interlaced images) filters/row
 * sizes are checked. JPEG dimensions are read from SOF; WebP dimensions come
 * from its bitstream headers.
 */
export function inspectImage(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 8) invalid('image')
  if (buffer.length > MAX_OUTPUT_IMAGE_BYTES) invalid('image-bytes')
  if (buffer.subarray(0, 8).equals(PNG_SIGNATURE)) return inspectPng(buffer)
  if (buffer.length < 12) invalid('image')
  if (buffer[0] === 0xff && buffer[1] === 0xd8) return inspectJpeg(buffer)
  if (buffer.toString('latin1', 0, 4) === 'RIFF' && buffer.toString('latin1', 8, 12) === 'WEBP') return inspectWebp(buffer)
  invalid('image')
}

/**
 * A local OpenAI edit mask must be an 8-bit non-interlaced PNG with an alpha
 * channel, matching dimensions, and both transparent and opaque pixels.
 */
export function validateMask(buffer, expected) {
  const info = inspectImage(buffer)
  if (info.format !== 'png' || info.interlaced) invalid('mask-format')
  if (info.colorType !== 4 && info.colorType !== 6) invalid('mask-alpha')
  if (info.bitDepth !== 8) invalid('mask-depth')
  if (info.width !== expected.width || info.height !== expected.height) invalid('mask-dimensions')
  if (info.transparentPixels === 0) invalid('mask-no-transparency')
  if (info.opaquePixels === 0) invalid('mask-all-transparent')
  return info
}
