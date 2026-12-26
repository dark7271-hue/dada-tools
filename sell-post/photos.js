// 買賣文照片上傳（meee 圖床）：純邏輯 + 瀏覽器 canvas 重編碼。
// meee.com.tw 的 /api/* 對外部 Origin 回 403（Origin not allowed、無 CORS 標頭），
// 瀏覽器無法直連上傳；改由私人 Apps Script 後端 uploadPhoto 轉發
// （post_s3 取預簽名 → PUT R2 → post_upload，public:false 不上貼文牆）。
// 上傳前一律 canvas 重編碼，移除 EXIF（含定位）；GIF 為保留動畫原檔上傳（GIF 無 EXIF 定位）。

export const MEEE_WARNING =
  "照片會上傳到 meee.com.tw 公開圖床（不會公開在 meee 貼文牆，但任何人有連結都能看）；" +
  "上傳前會自動移除照片的定位等 EXIF 資訊。請確認畫面本身沒有地址、電話、證件等個資。" +
  "移除只會把連結從產出文拿掉，meee 上的圖片不會因此刪除。";

export const MAX_PHOTO_BYTES = 40 * 1024 * 1024; // meee 單檔上限 40 MB
export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024; // 重編碼後上限（經 Apps Script 轉發）
export const MAX_DIMENSION = 1920;
export const JPEG_QUALITY = 0.85;

const ACCEPTED = new Set([
  "image/jpeg", "image/jpg", "image/pjpeg", "image/png", "image/apng",
  "image/gif", "image/webp", "image/bmp", "image/avif",
  "image/heic", "image/heif", "image/tiff",
]);

export function validatePhotoFile(file) {
  const type = String(file?.type ?? "").toLowerCase();
  if (!ACCEPTED.has(type)) {
    return { ok: false, error: `不支援此格式${type ? ` (${type})` : ""}，請改用 JPG / PNG / WebP / GIF。` };
  }
  if (Number(file?.size ?? 0) > MAX_PHOTO_BYTES) {
    return { ok: false, error: "檔案大小超過 40 MB 上限。" };
  }
  return { ok: true };
}

// 重編碼目標格式：jpeg/png/webp 保留原格式，其餘（bmp/avif/heic/tiff…）轉 jpeg。
export function reencodeType(type) {
  const t = String(type ?? "").toLowerCase();
  if (t === "image/png" || t === "image/apng") return "image/png";
  if (t === "image/webp") return "image/webp";
  return "image/jpeg";
}

export function targetSize(width, height, max = MAX_DIMENSION) {
  const w = Math.max(1, Math.round(width)), h = Math.max(1, Math.round(height));
  const scale = Math.min(1, max / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) };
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

// --- 瀏覽器端：canvas 重編碼（移除 EXIF） ---
// 回傳 { blob, contentType }。GIF 原檔（保留動畫）；PNG 重編碼後仍過大時改轉 JPEG。
export async function reencodePhoto(file) {
  const type = String(file?.type ?? "").toLowerCase();
  if (type === "image/gif") return { blob: file, contentType: "image/gif" };
  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    bitmap = await loadImageElement(file);
  }
  try {
    const { width, height } = targetSize(bitmap.width, bitmap.height);
    let outType = reencodeType(type);
    let blob = await drawToBlob(bitmap, width, height, outType);
    if (blob.size > MAX_UPLOAD_BYTES && outType !== "image/jpeg") {
      outType = "image/jpeg";
      blob = await drawToBlob(bitmap, width, height, outType);
    }
    if (blob.size > MAX_UPLOAD_BYTES) {
      throw new Error("照片重編碼後仍超過 8 MB，請先縮小照片再上傳。");
    }
    return { blob, contentType: outType };
  } finally {
    bitmap.close?.();
  }
}
function loadImageElement(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("讀取照片失敗，此格式瀏覽器無法解碼（HEIC 請先轉 JPG）。")); };
    img.src = url;
  });
}
async function drawToBlob(bitmap, width, height, type) {
  const canvas = typeof OffscreenCanvas !== "undefined"
    ? new OffscreenCanvas(width, height)
    : Object.assign(document.createElement("canvas"), { width, height });
  const ctx = canvas.getContext("2d");
  if (type === "image/jpeg") { ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, width, height); }
  ctx.drawImage(bitmap, 0, 0, width, height);
  if (canvas.convertToBlob) return canvas.convertToBlob({ type, quality: JPEG_QUALITY });
  return new Promise((resolve, reject) =>
    canvas.toBlob(b => b ? resolve(b) : reject(new Error("照片重編碼失敗。")), type, JPEG_QUALITY));
}

export function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",", 2)[1] ?? "");
    reader.onerror = () => reject(new Error("讀取照片失敗，請重新挑選。"));
    reader.readAsDataURL(blob);
  });
}
