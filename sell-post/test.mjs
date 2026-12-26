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
