// Фото к отметке заказа и для профиля: камера или галерея (@capacitor/camera),
// потом уменьшение на телефоне до JPEG ~1280 px — чтобы отметка с фото
// уходила быстро и без сети помещалась в очередь.
import { Camera } from '@capacitor/camera';

async function toDataUrl(webPath, maxSide, square) {
  const blob = await (await fetch(webPath)).blob();
  const bmp = await createImageBitmap(blob).catch(() => null);
  const img = bmp || (await new Promise((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = reject;
    i.src = URL.createObjectURL(blob);
  }));
  const w = img.width, h = img.height;
  let sx = 0, sy = 0, sw = w, sh = h;
  if (square) {
    const s = Math.min(w, h);
    sx = (w - s) / 2; sy = (h - s) / 2; sw = sh = s;
  }
  const k = Math.min(1, maxSide / Math.max(sw, sh));
  const c = document.createElement('canvas');
  c.width = Math.round(sw * k);
  c.height = Math.round(sh * k);
  c.getContext('2d').drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.72);
}

/** source: 'camera' | 'gallery'. Возвращает data:image/jpeg;base64,… или null (отмена). */
export async function pickPhoto(source, { maxSide = 1280, square = false } = {}) {
  try {
    let path;
    if (source === 'camera') {
      const r = await Camera.takePhoto({ quality: 80, targetWidth: maxSide, targetHeight: maxSide, correctOrientation: true });
      path = r.webPath;
    } else {
      const r = await Camera.chooseFromGallery({ limit: 1, allowMultipleSelection: false });
      path = r.results?.[0]?.webPath;
    }
    if (!path) return null;
    return await toDataUrl(path, maxSide, square);
  } catch (e) {
    if (/cancel/i.test(String(e?.message || e))) return null;
    throw e;
  }
}
