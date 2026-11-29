// WebOS — turn a picture the person chose into a small square icon.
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
