import { supabase } from './supabase';

// Calls the local helper in portfolio/server.js. It exists only while the
// panel runs on this computer with `npm run dev`.
export async function portfolioCall(method, path, { body, file } = {}) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) throw new Error('Your session expired. Please sign in again.');
  const headers = { Authorization: `Bearer ${session.access_token}`, 'X-Portfolio-Admin': '1' };
  let payload;
  if (file) { payload = file; headers['Content-Type'] = file.type || 'application/octet-stream'; }
  else if (body !== undefined) { payload = JSON.stringify(body); headers['Content-Type'] = 'application/json'; }
  let response;
  try { response = await fetch(`/__portfolio${path}`, { method, headers, body: payload, cache: 'no-store' }); }
  catch { throw new Error('Could not reach the Admin Panel on this computer. Is "npm run dev" still running?'); }
  const data = response.headers.get('content-type')?.includes('application/json') ? await response.json().catch(() => null) : null;
  if (!data) throw new Error('The Portfolio tab works only when the Admin Panel runs on this computer with "npm run dev".');
  if (!response.ok) throw Object.assign(new Error(data.error || 'Request failed.'), { errors: data.errors || [] });
  return data;
}

// Pictures stored in the portfolio folder are shown through the helper.
export const pictureUrl = (path) => (path?.startsWith('/images/') ? `/__portfolio/file${path}` : path || '');

const encode = (canvas, type, quality) => new Promise((resolve) => canvas.toBlob(resolve, type, quality));

// Makes a picture light before it goes on the site: at most maxSide pixels on
// the long side, WebP (JPEG where the browser cannot write WebP), about
// maxBytes or less.
export async function preparePicture(file, maxSide, maxBytes = 450 * 1024) {
  let bitmap;
  try { bitmap = await createImageBitmap(file); }
  catch { throw new Error('Could not read this picture. Use a JPG, PNG or WebP image.'); }
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext('2d');
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const type = (await encode(canvas, 'image/webp', 0.85))?.type === 'image/webp' ? 'image/webp' : 'image/jpeg';
  if (type === 'image/jpeg') {
    context.globalCompositeOperation = 'destination-over';
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  let blob;
  for (const quality of [0.85, 0.78, 0.7, 0.6, 0.5]) {
    blob = await encode(canvas, type, quality);
    if (blob && blob.size <= maxBytes) break;
  }
  if (!blob) throw new Error('Could not prepare this picture. Try another one.');
  return blob;
}
