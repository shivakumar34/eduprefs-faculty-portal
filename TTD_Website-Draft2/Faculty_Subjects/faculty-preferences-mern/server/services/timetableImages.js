// Signature images are stored as data URLs (png/jpeg). These helpers turn them into buffers and
// read their pixel size without extra dependencies, so both renderers can place them.

const RE = /^data:image\/(png|jpe?g);base64,([A-Za-z0-9+/=]+)$/i;
export const MAX_SIGNATURE_CHARS = 700_000; // ~500 KB of image

export const isValidSignature = (v) => typeof v === 'string' && v.length <= MAX_SIGNATURE_CHARS && RE.test(v);

export function decodeImage(dataUrl) {
  const m = RE.exec(dataUrl || '');
  if (!m) return null;
  const buffer = Buffer.from(m[2], 'base64');
  const ext = m[1].toLowerCase() === 'png' ? 'png' : 'jpeg';
  const size = imageSize(buffer, ext);
  return size ? { buffer, ext, ...size } : null;
}

export function imageSize(buf, ext) {
  try {
    if (ext === 'png') {
      if (buf.readUInt32BE(0) !== 0x89504e47) return null;
      return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
    }
    if (buf[0] !== 0xff || buf[1] !== 0xd8) return null;
    let i = 2;
    while (i < buf.length) {
      if (buf[i] !== 0xff) { i += 1; continue; }
      const marker = buf[i + 1];
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
      }
      i += 2 + buf.readUInt16BE(i + 2);
    }
  } catch {
    return null;
  }
  return null;
}

// Largest size that fits the box, keeping the picture's shape.
export const fitInside = (img, maxW, maxH) => {
  const k = Math.min(maxW / img.width, maxH / img.height, 1);
  return { width: Math.round(img.width * k), height: Math.round(img.height * k) };
};
