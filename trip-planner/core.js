// 出去玩（行程規劃）核心邏輯：純函式，瀏覽器與 Node 共用，零依賴。
// 資料模型 trip: {id,title,date,location,notes,activities:[{id,text,done}],createdAt,updatedAt}
(function (global) {
  "use strict";
  var STORAGE_KEY = "trip-planner-v1";
  var seq = 0;
  function uid(prefix) {
    seq += 1;
    return (prefix || "id") + "-" + Date.now().toString(36) + "-" + seq.toString(36) + "-" + Math.floor(Math.random() * 1e6).toString(36);
  }
  function trim(v) { return typeof v === "string" ? v.trim() : ""; }
  function isValidDate(s) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s || "")) return false;
    var d = new Date(s + "T00:00:00Z");
    return !isNaN(d) && d.toISOString().slice(0, 10) === s;
  }
  function normalizeActivity(a) {
    a = a || {};
    return { id: trim(a.id) || uid("act"), text: trim(a.text), done: a.done === true };
  }
  function normalizeTrip(t) {
    t = t || {};
    var acts = Array.isArray(t.activities) ? t.activities.map(normalizeActivity).filter(function (a) { return a.text; }) : [];
    return {
      id: trim(t.id) || uid("trip"),
      title: trim(t.title), date: trim(t.date), location: trim(t.location), notes: trim(t.notes),
      activities: acts,
      createdAt: trim(t.createdAt) || new Date().toISOString(),
      updatedAt: trim(t.updatedAt) || new Date().toISOString()
    };
  }
  function validateTrip(t) {
    var errors = [];
    t = t || {};
    if (!trim(t.title)) errors.push("標題必填");
    if (!trim(t.date)) errors.push("日期必填");
    else if (!isValidDate(trim(t.date))) errors.push("日期格式須為 YYYY-MM-DD 且為有效日期");
    if (trim(t.title).length > 100) errors.push("標題過長（上限 100 字）");
    if (Array.isArray(t.activities) && t.activities.length > 100) errors.push("活動過多（上限 100 項）");
    return errors;
  }
  function createTrip(input) {
    var t = normalizeTrip(input);
    var errors = validateTrip(t);
    if (errors.length) throw new Error(errors.join("；"));
    return t;
  }
  function sortTrips(trips) {
    return (trips || []).slice().sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      return String(a.createdAt) < String(b.createdAt) ? -1 : 1;
    });
  }
  function addTrip(trips, input) { return sortTrips((trips || []).concat([createTrip(input)])); }
  function updateTrip(trips, id, patch) {
    var found = false;
    var next = (trips || []).map(function (t) {
      if (t.id !== id) return t;
      found = true;
      var merged = normalizeTrip(Object.assign({}, t, patch, { id: t.id, createdAt: t.createdAt, updatedAt: new Date().toISOString() }));
      var errors = validateTrip(merged);
      if (errors.length) throw new Error(errors.join("；"));
      return merged;
    });
    if (!found) throw new Error("找不到行程：" + id);
    return sortTrips(next);
  }
  function deleteTrip(trips, id) {
    var next = (trips || []).filter(function (t) { return t.id !== id; });
    if (next.length === (trips || []).length) throw new Error("找不到行程：" + id);
    return next;
  }
  function toggleActivity(trips, tripId, activityId) {
    var found = false;
    var next = (trips || []).map(function (t) {
      if (t.id !== tripId) return t;
      return Object.assign({}, t, {
        updatedAt: new Date().toISOString(),
        activities: t.activities.map(function (a) {
          if (a.id !== activityId) return a;
          found = true;
          return Object.assign({}, a, { done: !a.done });
        })
      });
    });
    if (!found) throw new Error("找不到活動：" + activityId);
    return next;
  }
  function tripProgress(trip) {
    var total = trip && trip.activities ? trip.activities.length : 0;
    var done = total ? trip.activities.filter(function (a) { return a.done; }).length : 0;
    return { done: done, total: total, percent: total ? Math.round(done / total * 100) : 0 };
  }
  function stats(trips) {
    trips = trips || [];
    var totalActs = 0, doneActs = 0;
    trips.forEach(function (t) { var p = tripProgress(t); totalActs += p.total; doneActs += p.done; });
    return { trips: trips.length, activities: totalActs, doneActivities: doneActs };
  }
  function exportJSON(trips) {
    return JSON.stringify({ app: "trip-planner", version: 1, exportedAt: new Date().toISOString(), trips: sortTrips(trips || []) }, null, 2);
  }
  function importJSON(text) {
    var data;
    try { data = JSON.parse(text); } catch (e) { throw new Error("JSON 格式錯誤"); }
    var list = Array.isArray(data) ? data : data && data.trips;
    if (!Array.isArray(list)) throw new Error("找不到 trips 陣列");
    return sortTrips(list.map(function (t) { return createTrip(t); }));
  }
  function loadTrips(storage) {
    try {
      var raw = storage.getItem(STORAGE_KEY);
      if (!raw) return [];
      var list = JSON.parse(raw);
      if (!Array.isArray(list)) return [];
      return sortTrips(list.map(normalizeTrip).filter(function (t) { return validateTrip(t).length === 0; }));
    } catch (e) { return []; }
  }
  function saveTrips(storage, trips) { storage.setItem(STORAGE_KEY, JSON.stringify(sortTrips(trips || []))); }
  function sampleTrips() {
    // 虛構範例，僅供示範介面，非任何私人行程。
    return [createTrip({
      title: "（虛構範例）週末小旅行", date: "2099-01-01", location: "範例地點",
      notes: "這是虛構範例，可直接刪除後新增自己的行程。",
      activities: [{ text: "（範例）整理行李", done: true }, { text: "（範例）出發", done: false }]
    })];
  }
  function escapeHtml(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  var api = { STORAGE_KEY: STORAGE_KEY, uid: uid, isValidDate: isValidDate, normalizeTrip: normalizeTrip, validateTrip: validateTrip, createTrip: createTrip, sortTrips: sortTrips, addTrip: addTrip, updateTrip: updateTrip, deleteTrip: deleteTrip, toggleActivity: toggleActivity, tripProgress: tripProgress, stats: stats, exportJSON: exportJSON, importJSON: importJSON, loadTrips: loadTrips, saveTrips: saveTrips, sampleTrips: sampleTrips, escapeHtml: escapeHtml };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.TripPlanner = api;
})(typeof window !== "undefined" ? window : globalThis);
