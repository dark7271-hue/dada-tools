// 買賣文照片：經私人 Apps Script 後端轉發上傳 meee 圖床，直連自動填入產出文。
// 為何經後端：meee.com.tw 的 /api/* 對外部 Origin 回 403 且無 CORS 標頭（已驗證），
// 純前端（GitHub Pages）瀏覽器無法直連；後端驗登入碼後轉發（backend/Code.gs uploadPhoto）。
// 上傳前前端以 canvas 重編碼移除 EXIF（定位等）；也可手動貼上其他圖床直連。

export const PHOTO_WARNING =
  "照片會上傳到 meee 圖床（不上貼文牆，但任何人有連結都能看），直連自動填入產出文。" +
  "上傳前會以 canvas 重編碼移除 EXIF（定位等資訊），但畫面本身請先確認沒有地址、電話、證件等個資。" +
  "在此移除照片只是拿掉連結，不會刪除圖床上的圖片。";
export const MEEE_WARNING = PHOTO_WARNING;

// 重編碼後上限（後端 base64 上限約 9 MB，留邊際）；原始檔上限避免瀏覽器爆記憶體。
export const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
export const MAX_SOURCE_PHOTO_BYTES = 30 * 1024 * 1024;
export const MAX_PHOTO_DIMENSION = 2560;

const ACCEPTED = new Set([
  "image/jpeg", "image/jpg", "image/pjpeg", "image/png", "image/apng",
  "image/gif", "image/webp", "image/bmp", "image/avif",
  "image/heic", "image/heif", "image/tiff",
]);

// 上傳前格式/大小檢查（canvas 重編碼前的第一關）。
export function validatePhotoFile(file) {
  const type = String(file?.type ?? "").toLowerCase();
  if (!ACCEPTED.has(type)) {
    return { ok: false, error: `不支援此格式${type ? ` (${type})` : ""}，請改用 JPG / PNG / WebP / GIF。` };
  }
  if (Number(file?.size ?? 0) > MAX_SOURCE_PHOTO_BYTES) {
    return { ok: false, error: "照片原始檔太大（超過 30 MB），請先縮小再上傳。" };
  }
  return { ok: true };
}

// canvas 重編碼計畫（純邏輯，瀏覽器端依此繪製）：
// - 長邊縮到 MAX_PHOTO_DIMENSION 內（不放大），比例不變；
// - PNG 保留 PNG（透明底），其餘輸出 JPEG（GIF 取第一格、動畫不保留）；
// - 重編碼即移除 EXIF，輸出不帶原始 metadata。
export function planReencode({ width, height, type } = {}) {
  const w = Math.max(1, Math.round(Number(width) || 1));
  const h = Math.max(1, Math.round(Number(height) || 1));
  const scale = Math.min(1, MAX_PHOTO_DIMENSION / Math.max(w, h));
  const isPng = String(type ?? "").toLowerCase().includes("png");
  return {
    width: Math.max(1, Math.round(w * scale)),
    height: Math.max(1, Math.round(h * scale)),
    contentType: isPng ? "image/png" : "image/jpeg",
    quality: 0.9,
  };
}

export function uploadFileName(name, contentType) {
  const base = String(name ?? "photo").replace(/\.[^.]*$/, "").replace(/[^\w-]+/g, "_") || "photo";
  return `${base}.${contentType === "image/png" ? "png" : "jpg"}`;
}

// 由 meee 直連推導頁面連結：https://i.meee.com.tw/<id>.<ext> -> https://meee.com.tw/<id>
export function meeePageUrl(directUrl) {
  const m = String(directUrl ?? "").trim().match(/^https:\/\/i\.meee\.com\.tw\/([A-Za-z0-9_-]+)\.[A-Za-z0-9]+(?:[?#].*)?$/);
  return m ? `https://meee.com.tw/${m[1]}` : "";
}

// 照片條目正規化：接受字串直連或 {directUrl,pageUrl,name}。
export function normalizePhoto(entry) {
  if (typeof entry === "string") {
    const directUrl = entry.trim();
    return directUrl ? { directUrl, pageUrl: meeePageUrl(directUrl), name: "" } : null;
  }
  const directUrl = String(entry?.directUrl ?? entry?.pageUrl ?? "").trim();
  if (!directUrl) return null;
  return {
    directUrl,
    pageUrl: String(entry?.pageUrl ?? "").trim() || meeePageUrl(directUrl),
    name: String(entry?.name ?? ""),
  };
}
export function normalizePhotos(photos) {
  return (Array.isArray(photos) ? photos : []).map(normalizePhoto).filter(Boolean);
}

// 上移/下移/移除（回傳新陣列，不改輸入；越界為 no-op）。
export function movePhoto(photos, index, dir) {
  const list = [...(photos ?? [])];
  const j = index + (dir < 0 ? -1 : 1);
  if (index < 0 || index >= list.length || j < 0 || j >= list.length) return list;
  [list[index], list[j]] = [list[j], list[index]];
  return list;
}
export function removePhoto(photos, index) {
  return (photos ?? []).filter((_, i) => i !== index);
}
