import assert from "node:assert";
import { formatPrice, generatePost, validatePayload } from "./generator.js";

let n = 0;
const eq = (a, b, msg) => { assert.strictEqual(a, b, msg); n++; };
const has = (s, sub, msg) => { assert.ok(s.includes(sub), msg); n++; };

eq(formatPrice(1800), "NT$1,800", "price format");
eq(formatPrice("900"), "NT$900", "price string");
eq(formatPrice(""), "價格另議", "empty price");
eq(formatPrice(0), "價格另議", "zero price");

const payload = {
  mode: "sell",
  items: [
    { name: "DDR4 3200 8GB", price: "900", qty: "2", condition: "功能正常", warranty: "個人保固7天" },
    { name: "GTX 1070", price: "3500", condition: "已清灰換散熱膏" },
  ],
  common: { region: "台南", methods: ["面交", "賣貨便"], negotiable: "可小議", contactPtt: "站內信", contactFb: "私訊" },
};

const ptt = generatePost(payload, "ptt");
has(ptt.title, "[售/台南]", "ptt title");
has(ptt.body, "NT$900", "ptt price");
has(ptt.body, "×2", "qty shown");
has(ptt.body, "聯絡方式：站內信", "ptt contact");
assert.ok(!ptt.body.includes("私訊"), "fb contact not in ptt"); n++;

const fb = generatePost(payload, "facebook");
has(fb.title, "【售】", "fb title");
has(fb.body, "聯絡方式：私訊", "fb contact");

const buy = generatePost({ ...payload, mode: "buy" }, "ptt");
has(buy.title, "[徵/台南]", "buy title");
has(buy.body, "徵求以下零件", "buy body");

eq(validatePayload(payload).length, 0, "valid payload");
eq(validatePayload({ items: [] }).length, 1, "empty items error");
has(validatePayload({ items: [{ price: "100" }] })[0], "缺少名稱", "missing name error");

const empty = generatePost({ mode: "sell", items: [], common: {} }, "ptt");
has(empty.title, "電腦零件", "fallback title");

console.log(`PASS ${n} assertions`);

// --- alignment with Space version: photos, link, drafts, defaults ---
import { photoUrls, normalizeDefaults, applyDefaults, upsertDraft, duplicateDraft, deleteDraft } from "./generator.js";
const withPhotos = generatePost({mode:"sell",items:[{name:"RX580",price:"1038",link:"https://example.com/item",photos:["https://img.example/a.jpg",{directUrl:"https://img.example/b.jpg",pageUrl:"https://img.example/p"}]}],common:{}},"ptt");
has(withPhotos.body,"連結：https://example.com/item","item link");
has(withPhotos.body,"照片1：https://img.example/a.jpg","photo string");
has(withPhotos.body,"照片2：https://img.example/b.jpg","photo directUrl preferred");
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
