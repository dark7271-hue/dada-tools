import assert from "node:assert";
import { formatPrice, generatePost, validatePayload } from "./generator.js";

let n = 0;
const eq = (a, b, msg) => { assert.strictEqual(a, b, msg); n++; };
const has = (s, sub, msg) => { assert.ok(s.includes(sub), msg); n++; };

eq(formatPrice(1800), "1,800元", "price format");
eq(formatPrice("900"), "900元", "price string");
eq(formatPrice(""), "", "empty price");
eq(formatPrice("500-800"), "500-800元", "price range");

const payload = {
  mode: "sell",
  items: [
    { name: "DDR4 3200 8GB", price: "900", qty: "2", condition: "功能正常", warranty: "個人保固7天" },
    { name: "GTX 1070", price: "3500", condition: "已清灰換散熱膏" },
  ],
  common: { region: "台南", methods: ["面交", "賣貨便"], negotiable: "可小議", contactPtt: "站內信", contactFb: "私訊" },
};

const ptt = generatePost(payload, "ptt");
has(ptt.title, "[賣/台南/皆可] DDR4 3200 8GB x2/GTX 1070", "ptt title");
has(ptt.body, "1.  900元（可小議）", "ptt price");
has(ptt.body, "x2", "qty shown");
has(ptt.body, "◎聯絡方式：站內信", "ptt contact");
assert.ok(!ptt.body.includes("私訊"), "fb contact not in ptt"); n++;

const fb = generatePost(payload, "facebook");
has(fb.title, "【售】", "fb title");
has(fb.body, "聯絡方式：私訊", "fb contact");

const buy = generatePost({ ...payload, mode: "buy" }, "ptt");
has(buy.title, "[徵/台南/皆可]", "buy title");
has(buy.body, "◎徵求價格：", "buy body");

eq(validatePayload(payload).length, 0, "valid payload");
eq(validatePayload({ items: [] }).length, 1, "empty items error");
has(validatePayload({ items: [{ price: "100" }] })[0], "缺少名稱", "missing name error");

const empty = generatePost({ mode: "sell", items: [], common: {} }, "ptt");
has(empty.title, "（未填零件名稱）", "fallback title");

console.log(`PASS ${n} assertions`);

// --- alignment with Space version: photos, link, drafts, defaults ---
import { photoUrls, normalizeDefaults, applyDefaults, upsertDraft, duplicateDraft, deleteDraft } from "./generator.js";
const withPhotos = generatePost({mode:"sell",items:[{name:"RX580",price:"1038",link:"https://example.com/item",photos:["https://img.example/a.jpg",{directUrl:"https://img.example/b.jpg",pageUrl:"https://img.example/p"}]}],common:{}},"ptt");
has(withPhotos.body,"https://example.com/item","item link in photos");
has(withPhotos.body,"https://img.example/a.jpg","photo string");
has(withPhotos.body,"https://img.example/b.jpg","photo directUrl preferred");
eq(photoUrls({photos:[{pageUrl:"https://img.example/p"}]})[0],"https://img.example/p","photo pageUrl fallback");
eq(photoUrls({}).length,0,"no photos");

const defaults = normalizeDefaults({region:"台南",methods:["面交"],contactPtt:"站內信",extra:"x"});
eq(defaults.region,"台南","defaults region"); assert.ok(!("extra" in defaults)); n++;
const applied = applyDefaults({mode:"sell",items:[],common:{region:""}}, defaults);
eq(applied.common.region,"台南","defaults applied when empty");
eq(applyDefaults({common:{region:"高雄"}}, defaults).common.region,"高雄","explicit value wins");

let drafts = upsertDraft([], {id:1,name:"A",payload:{}});
drafts = upsertDraft(drafts, {id:2,name:"B",payload:{}});
drafts = upsertDraft(drafts, {id:1,name:"A2",payload:{}});
eq(drafts.length,2,"upsert updates not duplicates"); eq(drafts[0].name,"A2","upsert renamed");
drafts = duplicateDraft(drafts, 1, 99);
eq(drafts.length,3,"duplicate adds"); has(drafts[2].name,"複製","duplicate name");
drafts = deleteDraft(drafts, 2);
eq(drafts.length,2,"delete draft"); assert.ok(!drafts.some(d=>d.id===2)); n++;
eq(duplicateDraft(drafts, 12345).length,2,"duplicate missing id no-op");
console.log(`PASS total ${n} assertions (incl. alignment)`);


// --- screenshot alignment: exact title/body, line by line ---
const shot = generatePost({
  mode: "sell",
  items: [
    { name: "I5-9500", price: "1300", condition: "功能正常",
      photos: ["https://i.meee.com.tw/nCC5BDp.jpg", "https://i.meee.com.tw/45by7S6.png"] },
    { name: "E3-1260L V5", price: "400", condition: "功能正常",
      photos: ["https://i.meee.com.tw/PNDtk8C.jpg"] },
  ],
  common: { region: "台南永康", methods: ["面交", "7-11賣貨便"], contactPtt: "站內信" },
}, "ptt");
eq(shot.title, "[賣/台南永康/皆可] I5-9500/E3-1260L V5", "screenshot title");
eq(shot.body, [
  "◎硬體型號：",
  "1.  I5-9500",
  "2.  E3-1260L V5",
  "",
  "◎欲售價格：",
  "1.  1,300元",
  "2.  400元",
  "",
  "◎品樣狀況：",
  "1.  功能正常",
  "2.  功能正常",
  "",
  "◎實物照片：",
  "1.",
  "https://i.meee.com.tw/nCC5BDp.jpg",
  "",
  "https://i.meee.com.tw/45by7S6.png",
  "2.",
  "https://i.meee.com.tw/PNDtk8C.jpg",
  "",
  "◎交易方式：面交、7-11賣貨便",
  "",
  "◎交易地區：台南永康",
  "",
  "◎聯絡方式：站內信",
].join("\n"), "screenshot body exact");
// free-text methods from old web defaults normalize to canonical tokens
import { normalizeMethods } from "./generator.js";
eq(normalizeMethods(["台南面交或賣貨便"]).join("、"), "面交、7-11賣貨便", "methods normalize");
console.log(`PASS screenshot alignment, total ${n} assertions`);

// --- UI alignment: warnings + empty FB ---
import { buildWarnings } from "./generator.js";
const w = buildWarnings({ mode: "buy", items: [{ name: "", price: "" }], common: {} });
has(w[0], "尚未填零件名稱", "warning no name");
has(w.join("\n"), "未填明確預算", "warning no budget");
has(w.join("\n"), "每週同類型", "warning weekly limit");
const wSell = buildWarnings({ mode: "sell", items: [{ name: "I5-9500", price: "1300", photos: ["https://i.meee.com.tw/a.jpg"] }], common: {} });
eq(wSell.length, 1, "sell complete only weekly reminder");
const fbEmpty = generatePost({ mode: "buy", items: [], common: { region: "台南永康", methods: ["面交", "7-11賣貨便"], contactFb: "私訊" } }, "facebook");
eq(fbEmpty.title, "【徵】（未填零件名稱）", "fb empty title");
has(fbEmpty.body, "零件：（未填零件名稱）", "fb empty body");
console.log(`PASS ui alignment, total ${n} assertions`);

// --- photos.js: 上傳 meee（經後端轉發）純邏輯 ---
import { PHOTO_WARNING, validatePhotoFile, meeePageUrl, normalizePhotos, movePhoto, removePhoto, planReencode, uploadFileName, MAX_PHOTO_BYTES } from "./photos.js";
has(PHOTO_WARNING, "上傳到 meee 圖床", "warning meee upload");
has(PHOTO_WARNING, "任何人有連結都能看", "warning public link");
has(PHOTO_WARNING, "移除 EXIF", "warning exif stripped");
has(PHOTO_WARNING, "不會刪除圖床上的圖片", "warning remove is link only");
eq(validatePhotoFile({ type: "image/jpeg", size: 100 }).ok, true, "jpeg ok");
eq(validatePhotoFile({ type: "image/svg+xml", size: 100 }).ok, false, "svg rejected");
eq(validatePhotoFile({ type: "image/png", size: 31 * 1024 * 1024 }).ok, false, "source size cap");
eq(MAX_PHOTO_BYTES, 8 * 1024 * 1024, "reencoded cap 8mb");
const planBig = planReencode({ width: 5120, height: 2560, type: "image/jpeg" });
eq(planBig.width, 2560, "plan scales long edge"); eq(planBig.height, 1280, "plan keeps ratio");
eq(planBig.contentType, "image/jpeg", "plan jpeg");
const planPng = planReencode({ width: 800, height: 600, type: "image/png" });
eq(planPng.width, 800, "plan no upscale"); eq(planPng.contentType, "image/png", "plan png kept");
eq(planReencode({ width: 100, height: 100, type: "image/gif" }).contentType, "image/jpeg", "gif first frame jpeg");
eq(uploadFileName("我的 照片.HEIC", "image/jpeg"), "_.jpg", "upload name sanitized");
eq(uploadFileName("photo-1.png", "image/png"), "photo-1.png", "upload name png");
eq(meeePageUrl("https://i.meee.com.tw/AbC123.jpg"), "https://meee.com.tw/AbC123", "page url derived");
eq(meeePageUrl("https://example.com/a.jpg"), "", "non-meee no page url");
eq(normalizePhotos(["https://i.meee.com.tw/X1.png", { directUrl: "https://i.meee.com.tw/Y2.jpg", pageUrl: "https://meee.com.tw/Y2" }, ""])[0].pageUrl, "https://meee.com.tw/X1", "normalize string photo");
let plist = [{ directUrl: "a" }, { directUrl: "b" }, { directUrl: "c" }];
eq(movePhoto(plist, 0, 1).map(p => p.directUrl).join(""), "bac", "move down");
eq(movePhoto(plist, 2, -1).map(p => p.directUrl).join(""), "acb", "move up");
eq(movePhoto(plist, 0, -1).map(p => p.directUrl).join(""), "abc", "move up at top noop");
eq(removePhoto(plist, 1).map(p => p.directUrl).join(""), "ac", "remove photo");
eq(plist.length, 3, "photo helpers do not mutate");
console.log(`PASS photos, total ${n} assertions`);

// --- backup.js: JSON 匯出 / 匯入（合併・覆蓋） ---
import { buildExport, parseImport, applyImport, EXPORT_FORMAT } from "./backup.js";
const bkDraft = (id, updatedAt, name) => ({ id, name, mode: "sell", updatedAt,
  payload: { mode: "sell", items: [{ name: "零件", price: "100", photos: [{ directUrl: "https://i.meee.com.tw/A1.jpg", pageUrl: "", name: "" }] }], common: { region: "台南" } } });
const exported = buildExport({ drafts: [bkDraft(1, "2026-12-26T10:00:00Z", "草稿一")],
  common: { region: "台南永康", methods: ["面交"], contactPtt: "站內信", extra: "x" } }, "2026-12-26T12:00:00.000Z");
eq(exported.format, EXPORT_FORMAT, "export format");
eq(exported.drafts.length, 1, "export drafts");
eq(exported.drafts[0].payload.items[0].photos[0].directUrl, "https://i.meee.com.tw/A1.jpg", "export photo link kept");
eq(exported.common.region, "台南永康", "export common");
assert.ok(!("extra" in exported.common)); n++;
const parsed = parseImport(JSON.stringify(exported));
eq(parsed.drafts[0].name, "草稿一", "import roundtrip draft");
eq(parsed.common.contactPtt, "站內信", "import roundtrip common");
assert.throws(() => parseImport("not json"), /不是有效的 JSON/); n++;
assert.throws(() => parseImport('{"foo":1}'), /找不到草稿清單/); n++;
assert.throws(() => parseImport('{"format":"other","drafts":[]}'), /格式不符/); n++;
eq(parseImport('[{"id":7,"name":"裸陣列","payload":{"items":[]}}]').drafts[0].id, 7, "bare array tolerated");
// 合併：同 id 較新更新、較舊略過、新 id 加入、本機獨有保留、共通欄位補空白
const merged = applyImport(
  { drafts: [bkDraft(1, "2026-12-26T10:00:00Z", "本機舊"), bkDraft(2, "2026-12-26T10:00:00Z", "本機獨有"), bkDraft(3, "2026-12-26T12:00:00Z", "本機新")],
    common: { region: "高雄", methods: [], contactPtt: "", contactFb: "私訊", negotiable: "", other: "" } },
  parseImport(JSON.stringify(buildExport({ drafts: [bkDraft(1, "2026-12-26T11:00:00Z", "匯入新"), bkDraft(3, "2026-12-26T11:00:00Z", "匯入舊"), bkDraft(4, "2026-12-26T11:00:00Z", "匯入獨有")],
    common: { region: "台南", methods: ["郵寄"], contactPtt: "站內信", contactFb: "別的" } }))),
  "merge");
eq(merged.drafts.length, 4, "merge union");
eq(merged.added, 1, "merge added"); eq(merged.updated, 1, "merge updated"); eq(merged.skipped, 1, "merge skipped older");
eq(merged.drafts.find(d => d.id === 1).name, "匯入新", "merge newer wins");
eq(merged.drafts.find(d => d.id === 3).name, "本機新", "merge older skipped");
eq(merged.common.region, "高雄", "merge common local wins");
eq(merged.common.methods.join(","), "郵寄", "merge common fills empty methods");
eq(merged.common.contactPtt, "站內信", "merge common fills empty contact");
eq(merged.common.contactFb, "私訊", "merge common keeps local contact");
// 覆蓋：整批換掉
const overwritten = applyImport(
  { drafts: [bkDraft(9, "2026-12-26T10:00:00Z", "本機")], common: { region: "高雄" } },
  parsed, "overwrite");
eq(overwritten.drafts.length, 1, "overwrite drafts replaced");
eq(overwritten.drafts[0].id, 1, "overwrite imported only");
eq(overwritten.common.region, "台南永康", "overwrite common replaced");
// 匯入檔內重複 id 去重、不改輸入
const dup = applyImport({ drafts: [], common: {} },
  { drafts: [bkDraft(5, "2026-12-26T10:00:00Z", "甲"), bkDraft(5, "2026-12-26T10:00:00Z", "乙")], common: null }, "overwrite");
eq(new Set(dup.drafts.map(d => d.id)).size, 2, "duplicate ids deduped");
console.log(`PASS backup, total ${n} assertions`);

// --- sync.js: 設定/合併/客戶端（mock fetch，不連真實後端） ---
import { DEFAULT_BACKEND_URL, normalizeSyncSettings, isSyncReady, isUploadReady, isValidBackendUrl, loadSyncSettings, saveSyncSettings, createSyncClient, mergeDrafts, mergeCommon, loadPendingDeletes, queuePendingDelete, clearPendingDeletes } from "./sync.js";
{
  assert.ok(isValidBackendUrl(DEFAULT_BACKEND_URL), "prefilled exec url valid"); n++;
  has(DEFAULT_BACKEND_URL, "script.google.com/macros/s/", "prefilled backend url");
  eq(normalizeSyncSettings(null).url, DEFAULT_BACKEND_URL, "url prefilled by default");
  eq(normalizeSyncSettings(null).code, "", "code never hardcoded");
  eq(isSyncReady({ enabled: true, url: DEFAULT_BACKEND_URL, code: "" }), false, "sync needs code");
  eq(isSyncReady({ enabled: true, url: DEFAULT_BACKEND_URL, code: "x" }), true, "sync ready");
  eq(isUploadReady({ enabled: false, url: DEFAULT_BACKEND_URL, code: "x" }), true, "upload needs code only");
  eq(isValidBackendUrl("https://example.com/exec"), false, "non-apps-script url rejected");
}
const fakeStorage = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
{
  const st = fakeStorage();
  saveSyncSettings(st, { enabled: true, url: "", code: " user-filled " });
  eq(loadSyncSettings(st).code, "user-filled", "code stored in localStorage only");
  eq(loadSyncSettings(st).url, DEFAULT_BACKEND_URL, "empty url falls back to prefilled");
  queuePendingDelete(st, 5); queuePendingDelete(st, 5); queuePendingDelete(st, 6);
  eq(loadPendingDeletes(st).length, 2, "pending deletes deduped");
  clearPendingDeletes(st, [5]);
  eq(loadPendingDeletes(st).join(","), "6", "pending deletes cleared");
}
{
  const local = [{ id: 1, updatedAt: "2026-12-26T10:00:00Z" }, { id: 2, updatedAt: "2026-12-26T12:00:00Z" }, { id: 3, updatedAt: "2026-12-26T10:00:00Z" }];
  const remote = [{ id: 1, updatedAt: "2026-12-26T11:00:00Z" }, { id: 2, updatedAt: "2026-12-26T11:00:00Z" }, { id: 4, updatedAt: "2026-12-26T11:00:00Z" }];
  const m = mergeDrafts(local, remote);
  eq(m.drafts.length, 4, "merge union");
  eq(m.pulled, 2, "pulled newer+new remote");
  eq(m.toPush.map(d => d.id).join(","), "2,3", "push local newer+local only");
  eq(m.drafts.find(d => d.id === 1).updatedAt, "2026-12-26T11:00:00Z", "remote newer wins");
  const pull = mergeCommon({ region: "本機" }, "2026-12-26T10:00:00Z", { common: { region: "雲端" }, common_updated_at: "2026-12-26T11:00:00Z" });
  eq(pull.action, "pull", "common pull newer remote"); eq(pull.common.region, "雲端", "common pulled value");
  eq(mergeCommon({ region: "本機" }, "2026-12-26T12:00:00Z", { common: { region: "雲端" }, common_updated_at: "2026-12-26T11:00:00Z" }).action, "push", "common push newer local");
  eq(mergeCommon({ region: "本機" }, "", {}).action, "push", "common push when remote empty");
}
{
  const calls = [];
  const client = createSyncClient({ url: DEFAULT_BACKEND_URL, code: "test-code", fetchImpl: async (url, opts) => {
    calls.push({ url, opts });
    const body = JSON.parse(opts.body);
    const reply = body.action === "uploadPhoto"
      ? { ok: true, version: "sell-post-sheets-v2", directUrl: "https://i.meee.com.tw/Z9.jpg", pageUrl: "https://meee.com.tw/Z9" }
      : body.action === "listDrafts" ? { ok: true, drafts: [{ id: 1 }] }
      : { ok: true, version: "sell-post-sheets-v2" };
    return { text: async () => JSON.stringify(reply) };
  }});
  eq((await client.ping()).version, "sell-post-sheets-v2", "client ping");
  eq((await client.listDrafts()).length, 1, "client listDrafts");
  const up = await client.uploadPhoto({ contentType: "image/jpeg", dataBase64: "AAAA", fileName: "a.jpg" });
  eq(up.directUrl, "https://i.meee.com.tw/Z9.jpg", "client uploadPhoto directUrl");
  const upBody = JSON.parse(calls.at(-1).opts.body);
  eq(upBody.action, "uploadPhoto", "uploadPhoto action"); eq(upBody.content_type, "image/jpeg", "uploadPhoto content_type");
  eq(upBody.data_base64, "AAAA", "uploadPhoto base64");
  assert.ok(calls.every(c => c.opts.method === "POST" && c.opts.headers["Content-Type"].startsWith("text/plain")), "simple request avoids preflight"); n++;
  assert.ok(calls.every(c => !c.url.includes("test-code")), "code never in url"); n++;
  const bad = createSyncClient({ url: DEFAULT_BACKEND_URL, code: "wrong", fetchImpl: async () => ({ text: async () => JSON.stringify({ ok: false, error: "unauthorized" }) }) });
  await assert.rejects(() => bad.ping(), /登入碼不正確/); n++;
  const notJson = createSyncClient({ url: DEFAULT_BACKEND_URL, code: "x", fetchImpl: async () => ({ text: async () => "<html>login</html>" }) });
  await assert.rejects(() => notJson.ping(), /不是 JSON/); n++;
}
console.log(`PASS sync, total ${n} assertions`);

// --- index.html 靜態檢查：全功能版（同步 UI + 照片上傳 + 匯出匯入保留） ---
import { readFileSync, existsSync } from "node:fs";
const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
for (const needed of ["sync.js", "syncEnabled", "syncUrl", "syncCode", "雲端同步", "立即同步", "測試連線",
                      "uploadOnePhoto", "reencodePhoto", "createImageBitmap", "重試上傳",
                      "exportJson", "importJson", "importFile", "backup.js", "貼上照片直連", "Ctrl+V"]) {
  assert.ok(html.includes(needed), `index.html must contain ${needed}`); n++;
}
assert.ok(existsSync(new URL("./sync.js", import.meta.url)), "sync.js restored"); n++;
const syncSrc = readFileSync(new URL("./sync.js", import.meta.url), "utf8");
assert.ok(syncSrc.includes(DEFAULT_BACKEND_URL), "sync.js prefills exec url"); n++;
console.log(`PASS static checks, total ${n} assertions`);
