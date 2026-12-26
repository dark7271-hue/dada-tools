// 買賣文照片：貼直連 + 本機預覽（不上傳）。
// 取捨（已驗證）：meee.com.tw 的 /api/* 對外部 Origin 回 403 且無 CORS 標頭，
// 純前端（GitHub Pages）瀏覽器無法直連上傳；先前靠私人 Apps Script 後端轉發，
// 簡化後拿掉後端依賴，改由使用者自行上傳圖床（meee 或其他）再貼照片直連。
// 本機選的照片只在本機預覽，不進產出文／草稿／匯出檔；貼上直連後才會進。
// 注意：本工具不經手檔案、不會移除 EXIF，自行上傳前請確認定位等資訊。

export const PHOTO_WARNING =
  "本工具不直接上傳照片：請先自行上傳到 meee 或其他圖床，再把照片直連貼到下方，" +
  "直連會自動填入產出文（任何人有連結都能看）。本機選照片只供預覽、不會上傳，" +
  "也不會進產出文或草稿。上傳前請自行確認畫面與 EXIF 沒有地址、定位、電話、證件等個資（本工具不會移除 EXIF）。";
// 舊名相容（舊版警告文字已不適用，內容同上）。
export const MEEE_WARNING = PHOTO_WARNING;

const ACCEPTED = new Set([
  "image/jpeg", "image/jpg", "image/pjpeg", "image/png", "image/apng",
  "image/gif", "image/webp", "image/bmp", "image/avif",
  "image/heic", "image/heif", "image/tiff",
]);

// 本機預覽前的格式檢查（不上傳，無大小上限）。
export function validatePhotoFile(file) {
  const type = String(file?.type ?? "").toLowerCase();
  if (!ACCEPTED.has(type)) {
    return { ok: false, error: `不支援此格式${type ? ` (${type})` : ""}，請改用 JPG / PNG / WebP / GIF。` };
  }
  return { ok: true };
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
