// 工程總控（獨立版）核心邏輯自動測試
// 執行：node test.mjs（需 Node 18+，無外部相依）
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import Core from "./core.js";

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
}

const sample = Core.SAMPLE_PROJECTS;

test("範例資料為虛構佔位且 id 不重複", () => {
  assert.ok(sample.length >= 4);
  const ids = new Set(sample.map((p) => p.id));
  assert.equal(ids.size, sample.length);
  for (const p of sample) {
    assert.ok(p.id.startsWith("example-"), p.id);
    assert.ok(Core.STATUSES.includes(p.status));
    assert.ok(Core.GIT_STATES.includes(p.git));
    assert.ok(Core.BACKUP_STATES.includes(p.backup));
  }
});

test("搜尋比對名稱／標籤／路徑且不分大小寫", () => {
  assert.equal(Core.filterProjects(sample, { query: "alpha" }).length, 1);
  assert.equal(Core.filterProjects(sample, { query: "ALPHA" }).length, 1);
  assert.ok(Core.filterProjects(sample, { query: "範例" }).length >= 4);
  assert.equal(Core.filterProjects(sample, { query: "不存在的關鍵字xyz" }).length, 0);
  assert.equal(Core.filterProjects(sample, { query: "" }).length, sample.length);
});

test("依狀態／Git 化／備份篩選", () => {
  const active = Core.filterProjects(sample, { status: "active" });
  assert.ok(active.length > 0 && active.every((p) => p.status === "active"));
  const gitYes = Core.filterProjects(sample, { git: "yes" });
  assert.ok(gitYes.length > 0 && gitYes.every((p) => p.git === "yes"));
  const noBackup = Core.filterProjects(sample, { backup: "no" });
  assert.ok(noBackup.every((p) => p.backup === "no"));
  assert.equal(
    Core.filterProjects(sample, { status: "all", git: "all", backup: "all" }).length,
    sample.length
  );
});

test("組合篩選（搜尋＋狀態＋Git＋備份）", () => {
  const result = Core.filterProjects(sample, {
    query: "範例",
    status: "active",
    git: "yes",
    backup: "yes",
  });
  assert.ok(result.length >= 1);
  assert.ok(
    result.every((p) => p.status === "active" && p.git === "yes" && p.backup === "yes")
  );
});

test("normalizeProject 修正不合法列舉、去重標籤、補 id", () => {
  const p = Core.normalizeProject(
    { name: "  測試專案  ", status: "bogus", git: "maybe", backup: 42, tags: "a, b，a、c" },
    0
  );
  assert.equal(p.name, "測試專案");
  assert.equal(p.status, "active");
  assert.equal(p.git, "no");
  assert.equal(p.backup, "no");
  assert.deepEqual(p.tags, ["a", "b", "c"]);
  assert.ok(p.id.length > 0);
  const empty = Core.normalizeProject(null, 2);
  assert.equal(empty.name, "未命名專案");
  assert.equal(empty.id, "project-3");
});

test("validateDataset 接受陣列與 {projects}，擋重複 id 與壞格式", () => {
  assert.equal(Core.validateDataset(sample).ok, true);
  assert.equal(Core.validateDataset({ projects: sample }).ok, true);
  const dup = Core.validateDataset([sample[0], sample[0]]);
  assert.equal(dup.ok, false);
  assert.ok(dup.errors.some((e) => e.includes("重複")));
  assert.equal(Core.validateDataset("nope").ok, false);
  assert.equal(Core.validateDataset(null).ok, false);
});

test("匯出／匯入 JSON round-trip 不遺失欄位", () => {
  const text = Core.serializeDataset(sample, "2026-01-01T00:00:00.000Z");
  const parsed = JSON.parse(text);
  assert.equal(parsed.version, Core.DATASET_VERSION);
  const back = Core.parseDataset(text);
  assert.deepEqual(back, sample.map((p, i) => Core.normalizeProject(p, i)));
  // 純陣列格式也可匯入
  assert.equal(Core.parseDataset(JSON.stringify(sample)).length, sample.length);
});

test("parseDataset 對壞 JSON／壞結構丟出可讀錯誤", () => {
  assert.throws(() => Core.parseDataset("{not json"), /JSON 解析失敗/);
  assert.throws(() => Core.parseDataset('{"foo":1}'), /資料格式不正確/);
});

test("upsert 新增與取代、remove 刪除，且不修改原陣列", () => {
  const before = sample.slice();
  const added = Core.upsertProject(sample, { id: "example-new", name: "新範例" });
  assert.equal(added.length, sample.length + 1);
  assert.equal(sample.length, before.length);
  const replaced = Core.upsertProject(added, {
    id: "example-new",
    name: "新範例（改名）",
    status: "done",
  });
  assert.equal(replaced.length, added.length);
  assert.equal(replaced.find((p) => p.id === "example-new").name, "新範例（改名）");
  const removed = Core.removeProject(replaced, "example-new");
  assert.equal(removed.length, sample.length);
  assert.equal(Core.removeProject(sample, "no-such-id").length, sample.length);
});

test("summarize 統計總數與各分類", () => {
  const s = Core.summarize(sample);
  assert.equal(s.total, sample.length);
  const statusSum = Object.values(s.byStatus).reduce((a, b) => a + b, 0);
  assert.equal(statusSum, sample.length);
  assert.equal(Core.summarize([]).total, 0);
  assert.equal(Core.summarize(null).total, 0);
});

test("escapeHtml 跳脫特殊字元", () => {
  assert.equal(
    Core.escapeHtml('<script>alert("x")</script>'),
    "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;"
  );
  assert.equal(Core.escapeHtml(null), "");
});

test("index.html 無外部資源、含 localStorage 與匯入匯出入口", () => {
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  assert.ok(!/https?:\/\//.test(html), "不應引用外部 URL");
  assert.ok(html.includes("localStorage"));
  assert.ok(html.includes('src="core.js"'));
  assert.ok(html.includes("匯入 JSON") && html.includes("匯出 JSON"));
});

console.log(`\nPASS ${passed} tests`);
