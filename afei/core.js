/* 阿肥的（寵物用品價格追蹤）核心邏輯：瀏覽器與 node 測試共用，零依賴。 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AfeiCore = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var STORAGE_KEY = 'afei-price-tracker-v1';
  var VERSION = 1;
  var counter = 0;

  function makeId(prefix) {
    counter += 1;
    return prefix + '-' + Date.now().toString(36) + '-' + counter.toString(36) +
      '-' + Math.random().toString(36).slice(2, 8);
  }
  function trimStr(v) { return typeof v === 'string' ? v.trim() : ''; }
  function numOrNull(v) {
    if (v === '' || v === null || v === undefined) return null;
    var n = Number(v);
    return Number.isFinite(n) ? n : NaN;
  }
  function validDateStr(s) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    var d = new Date(s + 'T00:00:00Z');
    return !isNaN(d) && d.toISOString().slice(0, 10) === s;
  }
  function todayStr(now) {
    var d = now ? new Date(now) : new Date();
    var p = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }

  function validateItemInput(input) {
    input = input || {};
    var name = trimStr(input.name);
    if (!name) throw new Error('項目名稱不可空白');
    var grams = numOrNull(input.grams);
    if (Number.isNaN(grams) || (grams !== null && grams <= 0)) throw new Error('克數必須是大於 0 的數字，或留空');
    var target = numOrNull(input.targetPrice);
    if (Number.isNaN(target) || (target !== null && target <= 0)) throw new Error('目標價必須是大於 0 的數字，或留空');
    return {
      name: name, spec: trimStr(input.spec), keywords: trimStr(input.keywords),
      grams: grams, targetPrice: target
    };
  }
  function validatePriceInput(input) {
    input = input || {};
    var price = numOrNull(input.price);
    if (price === null || Number.isNaN(price) || price <= 0) throw new Error('價格必須是大於 0 的數字');
    var date = trimStr(input.date) || todayStr();
    if (!validDateStr(date)) throw new Error('日期格式必須是 YYYY-MM-DD 且為有效日期');
    return { price: price, store: trimStr(input.store), date: date, note: trimStr(input.note) };
  }

  function createState() { return { version: VERSION, items: [], history: [] }; }

  function addItem(state, input) {
    var v = validateItemInput(input);
    var item = Object.assign({ id: makeId('item') }, v);
    state.items.push(item);
    return item;
  }
  function findItem(state, id) {
    return state.items.find(function (i) { return i.id === id; }) || null;
  }
  function editItem(state, id, input) {
    var item = findItem(state, id);
    if (!item) throw new Error('找不到要編輯的項目');
    Object.assign(item, validateItemInput(input));
    return item;
  }
  function deleteItem(state, id) {
    var before = state.items.length;
    state.items = state.items.filter(function (i) { return i.id !== id; });
    if (state.items.length === before) throw new Error('找不到要刪除的項目');
    state.history = state.history.filter(function (h) { return h.itemId !== id; });
  }
  function addPrice(state, itemId, input) {
    if (!findItem(state, itemId)) throw new Error('找不到要記錄價格的項目');
    var rec = Object.assign({ id: makeId('price'), itemId: itemId }, validatePriceInput(input));
    state.history.push(rec);
    return rec;
  }
  function deletePrice(state, priceId) {
    var before = state.history.length;
    state.history = state.history.filter(function (h) { return h.id !== priceId; });
    if (state.history.length === before) throw new Error('找不到要刪除的價格紀錄');
  }
  function historyOf(state, itemId) {
    return state.history.filter(function (h) { return h.itemId === itemId; })
      .slice().sort(function (a, b) {
        return a.date === b.date ? (a.id < b.id ? 1 : -1) : (a.date < b.date ? 1 : -1);
      });
  }
  function lowestOf(state, itemId) {
    var hs = historyOf(state, itemId);
    if (!hs.length) return null;
    return hs.reduce(function (best, h) { return h.price < best.price ? h : best; }, hs[0]);
  }
  function latestOf(state, itemId) {
    var hs = historyOf(state, itemId);
    return hs.length ? hs[0] : null;
  }
  /* 最低價提示：最新價是否為歷史最低、是否已達目標價、每克價格。 */
  function summarize(state, itemId) {
    var item = findItem(state, itemId);
    if (!item) throw new Error('找不到項目');
    var latest = latestOf(state, itemId);
    var lowest = lowestOf(state, itemId);
    return {
      item: item, latest: latest, lowest: lowest,
      count: historyOf(state, itemId).length,
      isLatestLowest: !!(latest && lowest && latest.price <= lowest.price),
      reachedTarget: !!(latest && item.targetPrice !== null && latest.price <= item.targetPrice),
      pricePerGram: (latest && item.grams) ? latest.price / item.grams : null
    };
  }

  function serialize(state) { return JSON.stringify(state); }
  function deserialize(text) {
    if (!text) return null;
    try {
      var data = JSON.parse(text);
      if (!data || data.version !== VERSION || !Array.isArray(data.items) || !Array.isArray(data.history)) return null;
      var ids = {};
      data.items.forEach(function (i) { ids[i.id] = true; });
      data.history = data.history.filter(function (h) { return ids[h.itemId]; });
      return data;
    } catch (e) { return null; }
  }
  function load(storage) {
    try { return deserialize(storage.getItem(STORAGE_KEY)); } catch (e) { return null; }
  }
  function save(storage, state) { storage.setItem(STORAGE_KEY, serialize(state)); }

  /* 虛構範例（非真實商品與價格），首次開啟時顯示，可直接刪除。 */
  function seedExample() {
    var state = createState();
    var a = addItem(state, { name: '【範例】虛構貓飼料', spec: '範例規格 2kg', keywords: '範例 關鍵字', grams: 2000, targetPrice: 500 });
    addPrice(state, a.id, { price: 620, store: '範例商店甲', date: '2026-01-05', note: '虛構範例' });
    addPrice(state, a.id, { price: 480, store: '範例商店乙', date: '2026-01-12', note: '虛構範例' });
    var b = addItem(state, { name: '【範例】虛構貓砂', spec: '範例規格 10L', keywords: '範例 關鍵字', grams: null, targetPrice: null });
    addPrice(state, b.id, { price: 350, store: '範例商店甲', date: '2026-01-08', note: '虛構範例' });
    return state;
  }

  function escapeHtml(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  return {
    STORAGE_KEY: STORAGE_KEY, VERSION: VERSION, todayStr: todayStr, validDateStr: validDateStr,
    createState: createState, addItem: addItem, editItem: editItem, deleteItem: deleteItem,
    findItem: findItem, addPrice: addPrice, deletePrice: deletePrice, historyOf: historyOf,
    lowestOf: lowestOf, latestOf: latestOf, summarize: summarize,
    serialize: serialize, deserialize: deserialize, load: load, save: save,
    seedExample: seedExample, escapeHtml: escapeHtml
  };
});
