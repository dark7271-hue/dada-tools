import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const C = require('./core.js');
let n = 0;
const eq = (a, b, m) => { assert.equal(a, b, m); n++; };
const ok = (v, m) => { assert.ok(v, m); n++; };
const throws = (fn, m) => { assert.throws(fn, Error, m); n++; };

// 新增 / 編輯 / 刪除項目
const s = C.createState();
const a = C.addItem(s, { name: ' 測試飼料 ', spec: '2kg', keywords: 'kw', grams: '2000', targetPrice: 500 });
eq(a.name, '測試飼料'); eq(a.grams, 2000); eq(s.items.length, 1);
throws(() => C.addItem(s, { name: '  ' }), '空白名稱應拒絕');
throws(() => C.addItem(s, { name: 'x', grams: -1 }), '負克數應拒絕');
throws(() => C.addItem(s, { name: 'x', targetPrice: 'abc' }), '非數字目標價應拒絕');
C.editItem(s, a.id, { name: '改名飼料', spec: '3kg', keywords: '', grams: null, targetPrice: null });
eq(C.findItem(s, a.id).name, '改名飼料'); eq(C.findItem(s, a.id).grams, null);
throws(() => C.editItem(s, 'nope', { name: 'x' }), '編輯不存在項目應拒絕');

// 記錄價格 / 歷史排序 / 最低價提示
C.editItem(s, a.id, { name: '改名飼料', spec: '3kg', keywords: '', grams: 3000, targetPrice: 500 });
const p1 = C.addPrice(s, a.id, { price: 620, store: '甲', date: '2026-01-05' });
C.addPrice(s, a.id, { price: 480, store: '乙', date: '2026-01-12' });
throws(() => C.addPrice(s, a.id, { price: 0, date: '2026-01-01' }), '價格 0 應拒絕');
throws(() => C.addPrice(s, a.id, { price: 100, date: '2026-02-30' }), '無效日期應拒絕');
throws(() => C.addPrice(s, 'nope', { price: 100 }), '不存在項目記價應拒絕');
eq(C.historyOf(s, a.id)[0].price, 480, '歷史應新到舊排序');
eq(C.lowestOf(s, a.id).price, 480); eq(C.latestOf(s, a.id).price, 480);
let sum = C.summarize(s, a.id);
eq(sum.isLatestLowest, true); eq(sum.reachedTarget, true); eq(sum.count, 2);
ok(Math.abs(sum.pricePerGram - 0.16) < 1e-9, '每克價格');
C.addPrice(s, a.id, { price: 700, date: '2026-01-20' });
sum = C.summarize(s, a.id);
eq(sum.isLatestLowest, false, '漲價後不再是最低'); eq(sum.reachedTarget, false);
eq(C.lowestOf(s, a.id).price, 480, '最低價仍保留');

// 刪除價格 / 刪除項目連帶歷史
C.deletePrice(s, p1.id); eq(C.historyOf(s, a.id).length, 2);
throws(() => C.deletePrice(s, p1.id), '重複刪除應拒絕');
const b = C.addItem(s, { name: '另一項' });
C.addPrice(s, b.id, { price: 10, date: '2026-01-01' });
C.deleteItem(s, a.id);
eq(s.items.length, 1); eq(s.history.length, 1, '刪項目應連帶刪其歷史');
throws(() => C.deleteItem(s, a.id), '重複刪項目應拒絕');
eq(C.summarize(s, b.id).isLatestLowest, true);

// 序列化 / localStorage 介面 / 損壞資料
const mem = { v: null, getItem() { return this.v; }, setItem(k, v) { this.v = v; } };
C.save(mem, s);
const back = C.load(mem);
eq(back.items.length, 1); eq(back.history.length, 1);
eq(C.deserialize('not json'), null); eq(C.deserialize('{"version":99,"items":[],"history":[]}'), null);
eq(C.deserialize(''), null);
const orphan = C.deserialize(JSON.stringify({ version: 1, items: [], history: [{ id: 'x', itemId: 'gone', price: 1, date: '2026-01-01' }] }));
eq(orphan.history.length, 0, '孤兒歷史應濾除');

// 範例資料：虛構且有標示
const seed = C.seedExample();
ok(seed.items.length >= 1 && seed.items.every(i => i.name.includes('【範例】')), '範例須標示');
ok(seed.history.every(h => h.note.includes('虛構範例')), '範例價格須標示虛構');

// HTML 跳脫與 index.html 基本檢查
eq(C.escapeHtml('<b>"x"</b>'), '&lt;b&gt;&quot;x&quot;&lt;/b&gt;');
const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
ok(html.includes('core.js') && html.includes('localStorage'), 'index 應載入 core 並用 localStorage');
ok(!/https?:\/\//.test(html), 'index 不應引用外部資源');
ok(C.validDateStr('2026-12-26') && !C.validDateStr('2026-13-01'), '日期驗證');

console.log(`PASS ${n} assertions`);
