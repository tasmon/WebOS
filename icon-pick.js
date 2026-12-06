// FunDesk WEB-OS — turn a picture the person chose into a small square icon.
export async function resizeImage(file, size = 128) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const w = img.naturalWidth || size;
    const h = img.naturalHeight || size;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const s = Math.min(size / w, size / h); // fit inside, keep the shape
    c.getContext('2d').drawImage(img, (size - w * s) / 2, (size - h * s) / 2, w * s, h * s);
    return await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Could not read that picture.'))), 'image/png'));
  } catch {
    throw new Error('Could not read that picture. Try a PNG, JPEG, WebP or SVG file.');
  } finally {
    URL.revokeObjectURL(url);
  }
}
export const blobToDataUrl = (b) =>
  new Promise((res, rej) => {
    const f = new FileReader();
    f.onload = () => res(f.result);
    f.onerror = () => rej(new Error('Could not read that picture.'));
    f.readAsDataURL(b);
  });
/** A small data: address (for the Store), shrunk until it is light enough to keep in the list. */
export async function iconDataUrl(file) {
  for (const size of [96, 80, 64, 48]) {
    const u = await blobToDataUrl(await resizeImage(file, size));
    if (u.length <= 19000) return u;
  }
  throw new Error('That picture is too detailed. Try a simpler image.');
}

/**
 * Trims transparent margins and a plain white/near-white border around an icon so it fills its tile.
 * Returns the original blob when nothing needs trimming or the picture cannot be read.
 */
export async function tidyImage(blob, size = 128) {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const w = img.naturalWidth, h = img.naturalHeight;
    if (!w || !h) return blob;
    const m = Math.min(256, Math.max(w, h));
    const k = m / Math.max(w, h);
    const cw = Math.max(1, Math.round(w * k)), ch = Math.max(1, Math.round(h * k));
    const c = document.createElement('canvas');
    c.width = cw; c.height = ch;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(img, 0, 0, cw, ch);
    const d = x.getImageData(0, 0, cw, ch).data;
    const blank = (i) => d[i + 3] < 24 || (d[i] > 238 && d[i + 1] > 238 && d[i + 2] > 238);
    let x0 = cw, y0 = ch, x1 = -1, y1 = -1;
    for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) if (!blank((j * cw + i) * 4)) { if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < y0) y0 = j; if (j > y1) y1 = j; }
    if (x1 < 0) return blob; // all white: leave it
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
    if (bw > cw * 0.94 && bh > ch * 0.94) return blob; // already full
    const side = Math.max(bw, bh);
    const cx = (x0 + x1 + 1) / 2 / k, cy = (y0 + y1 + 1) / 2 / k;
    const sw = side / k;
    const o = document.createElement('canvas');
    o.width = o.height = size;
    o.getContext('2d').drawImage(img, cx - sw / 2, cy - sw / 2, sw, sw, 0, 0, size, size);
    return await new Promise((res) => o.toBlob((b) => res(b || blob), 'image/png'));
  } catch {
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}
