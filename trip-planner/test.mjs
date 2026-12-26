// 自動測試：node test.mjs（零依賴）
import { createRequire } from "node:module";
import assert from "node:assert/strict";
const TP = createRequire(import.meta.url)("./core.js");
let passed = 0;
const t = (name, fn) => { fn(); passed++; console.log("PASS", name); };

t("createTrip 基本欄位與活動正規化", () => {
  const trip = TP.createTrip({ title: " A ", date: "2099-01-02", location: "X", activities: [{ text: " a " }, { text: "" }] });
  assert.equal(trip.title, "A"); assert.equal(trip.activities.length, 1); assert.equal(trip.activities[0].done, false);
});
t("validateTrip 必填與日期", () => {
  assert.ok(TP.validateTrip({}).length >= 2);
  assert.ok(TP.validateTrip({ title: "a", date: "2099-02-30" }).length >= 1);
  assert.equal(TP.isValidDate("2099-02-28"), true); assert.equal(TP.isValidDate("28/02/2099"), false);
});
t("新增/排序/編輯/刪除", () => {
  let trips = TP.addTrip([], { title: "後", date: "2099-02-01" });
  trips = TP.addTrip(trips, { title: "先", date: "2099-01-01" });
  assert.deepEqual(trips.map(x => x.title), ["先", "後"]);
  trips = TP.updateTrip(trips, trips[0].id, { location: "Y" });
  assert.equal(trips[0].location, "Y");
  assert.throws(() => TP.updateTrip(trips, "nope", {}));
  trips = TP.deleteTrip(trips, trips[0].id); assert.equal(trips.length, 1);
  assert.throws(() => TP.deleteTrip(trips, "nope"));
});
t("勾選完成與進度統計", () => {
  let trips = TP.addTrip([], { title: "T", date: "2099-01-01", activities: [{ text: "a" }, { text: "b" }] });
  trips = TP.toggleActivity(trips, trips[0].id, trips[0].activities[0].id);
  assert.deepEqual(TP.tripProgress(trips[0]), { done: 1, total: 2, percent: 50 });
  assert.deepEqual(TP.stats(trips), { trips: 1, activities: 2, doneActivities: 1 });
  trips = TP.toggleActivity(trips, trips[0].id, trips[0].activities[0].id);
  assert.equal(TP.tripProgress(trips[0]).done, 0);
  assert.throws(() => TP.toggleActivity(trips, trips[0].id, "nope"));
});
t("匯出/匯入 JSON round-trip", () => {
  const trips = TP.addTrip([], { title: "T", date: "2099-01-01", activities: [{ text: "a", done: true }] });
  const back = TP.importJSON(TP.exportJSON(trips));
  assert.equal(back.length, 1); assert.equal(back[0].title, "T"); assert.equal(back[0].activities[0].done, true);
  assert.throws(() => TP.importJSON("not json")); assert.throws(() => TP.importJSON("{}"));
});
t("localStorage 存讀（注入假 storage）與壞資料容錯", () => {
  const store = {}; const fake = { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; } };
  assert.deepEqual(TP.loadTrips(fake), []);
  TP.saveTrips(fake, TP.sampleTrips());
  assert.equal(TP.loadTrips(fake).length, 1);
  store[TP.STORAGE_KEY] = "{壞掉"; assert.deepEqual(TP.loadTrips(fake), []);
});
t("虛構範例有標示、escapeHtml", () => {
  const s = TP.sampleTrips(); assert.match(s[0].title, /虛構範例/);
  assert.equal(TP.escapeHtml('<a href="x">&\''), "&lt;a href=&quot;x&quot;&gt;&amp;&#39;");
});
console.log(`\n${passed} tests passed`);
