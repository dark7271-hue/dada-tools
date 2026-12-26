/*
 * 工程總控（獨立版）核心邏輯
 * 純函式、無外部相依：瀏覽器以一般 <script> 載入（掛到 globalThis），
 * Node 測試以 import 載入（CommonJS 匯出）。兩邊共用同一份邏輯。
 * 本檔只含虛構範例資料，不含任何真實專案、帳號或狀態。
 */
(function (global) {
  "use strict";

  var STATUSES = ["active", "paused", "done", "archived"];
  var GIT_STATES = ["yes", "partial", "no"];
  var BACKUP_STATES = ["yes", "partial", "no"];

  var STATUS_LABELS = {
    active: "進行中",
    paused: "暫停",
    done: "已完成",
    archived: "已封存"
  };
  var GIT_LABELS = { yes: "已 Git 化", partial: "部分 Git 化", no: "未 Git 化" };
  var BACKUP_LABELS = { yes: "已備份", partial: "部分備份", no: "未備份" };

  var DATASET_VERSION = 1;

  // 虛構範例：僅示範欄位結構，名稱與路徑皆為通用佔位範例。
  var SAMPLE_PROJECTS = [
    {
      id: "example-alpha",
      name: "範例專案 Alpha（排班工具）",
      description: "示範用的排班頁面，欄位內容為虛構範例。",
      status: "active",
      git: "yes",
      backup: "yes",
      tags: ["範例", "工具"],
      path: "apps/example-alpha",
      updatedAt: "2026-01-01"
    },
    {
      id: "example-beta",
      name: "範例專案 Beta（記帳頁）",
      description: "示範用的記帳頁面，尚未完成備份流程。",
      status: "active",
      git: "partial",
      backup: "no",
      tags: ["範例", "財務介面"],
      path: "apps/example-beta",
      updatedAt: "2026-01-02"
    },
    {
      id: "example-gamma",
      name: "範例專案 Gamma（庫存表）",
      description: "示範用的庫存清單，目前暫停開發。",
      status: "paused",
      git: "no",
      backup: "partial",
      tags: ["範例", "清單"],
      path: "apps/example-gamma",
      updatedAt: "2026-01-03"
    },
    {
      id: "example-delta",
      name: "範例專案 Delta（筆記同步）",
      description: "示範用的筆記同步工具，已完成第一版。",
      status: "done",
      git: "yes",
      backup: "yes",
      tags: ["範例", "同步"],
      path: "apps/example-delta",
      updatedAt: "2026-01-04"
    },
    {
      id: "example-epsilon",
      name: "範例專案 Epsilon（照片整理）",
      description: "示範用的照片整理腳本，已封存保留。",
      status: "archived",
      git: "yes",
      backup: "partial",
      tags: ["範例", "腳本"],
      path: "apps/example-epsilon",
      updatedAt: "2026-01-05"
    },
    {
      id: "example-zeta",
      name: "範例專案 Zeta（備份檢查）",
      description: "示範用的備份檢查清單，待補 Git 化。",
      status: "active",
      git: "no",
      backup: "yes",
      tags: ["範例", "備份"],
      path: "apps/example-zeta",
      updatedAt: "2026-01-06"
    }
  ];

  function cleanText(value, maxLen) {
    if (value === null || value === undefined) return "";
    var text = String(value).trim();
    if (typeof maxLen === "number" && text.length > maxLen) {
      text = text.slice(0, maxLen);
    }
    return text;
  }

  function pickEnum(value, allowed, fallback) {
    return allowed.indexOf(value) !== -1 ? value : fallback;
  }

  function slugify(text, fallback) {
    var slug = cleanText(text)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
    return slug || fallback;
  }

  function normalizeTags(value) {
    var raw = [];
    if (Array.isArray(value)) raw = value;
    else if (typeof value === "string") raw = value.split(/[,，、]/);
    var seen = {};
    var tags = [];
    raw.forEach(function (item) {
      var tag = cleanText(item, 40);
      if (tag && !seen[tag]) {
        seen[tag] = true;
        tags.push(tag);
      }
    });
    return tags.slice(0, 12);
  }

  // 將任意輸入整理成固定欄位結構；不合法的列舉值退回安全預設。
  function normalizeProject(input, index) {
    var src = input && typeof input === "object" ? input : {};
    var name = cleanText(src.name, 120) || "未命名專案";
    var fallbackId = "project-" + (typeof index === "number" ? index + 1 : 1);
    return {
      id: slugify(src.id || name, fallbackId),
      name: name,
      description: cleanText(src.description, 500),
      status: pickEnum(src.status, STATUSES, "active"),
      git: pickEnum(src.git, GIT_STATES, "no"),
      backup: pickEnum(src.backup, BACKUP_STATES, "no"),
      tags: normalizeTags(src.tags),
      path: cleanText(src.path, 200),
      updatedAt: cleanText(src.updatedAt, 40)
    };
  }

  // 接受陣列、{projects:[...]} 兩種形狀；回傳 {ok, errors, projects}。
  function validateDataset(data) {
    var errors = [];
    var list = null;
    if (Array.isArray(data)) list = data;
    else if (data && Array.isArray(data.projects)) list = data.projects;
    if (!list) {
      return { ok: false, errors: ["資料格式不正確：需要專案陣列或含 projects 陣列的物件"], projects: [] };
    }
    var projects = list.map(function (item, i) {
      if (!item || typeof item !== "object" || Array.isArray(item)) {
        errors.push("第 " + (i + 1) + " 筆不是物件");
      }
      return normalizeProject(item, i);
    });
    var seen = {};
    projects.forEach(function (p) {
      if (seen[p.id]) errors.push("專案 id 重複：" + p.id);
      seen[p.id] = true;
    });
    return { ok: errors.length === 0, errors: errors, projects: projects };
  }

  function parseDataset(text) {
    var data;
    try {
      data = JSON.parse(String(text));
    } catch (err) {
      throw new Error("JSON 解析失敗：" + err.message);
    }
    var result = validateDataset(data);
    if (!result.ok) throw new Error(result.errors.join("；"));
    return result.projects;
  }

  function serializeDataset(projects, exportedAt) {
    var normalized = (Array.isArray(projects) ? projects : []).map(function (p, i) {
      return normalizeProject(p, i);
    });
    return JSON.stringify(
      {
        version: DATASET_VERSION,
        exportedAt: cleanText(exportedAt) || null,
        projects: normalized
      },
      null,
      2
    );
  }

  // query 比對 id／名稱／說明／路徑／標籤（不分大小寫）；
  // status／git／backup 為 "all" 或空值時不過濾。
  function filterProjects(projects, filters) {
    var f = filters || {};
    var query = cleanText(f.query).toLowerCase();
    return (Array.isArray(projects) ? projects : []).filter(function (p) {
      if (f.status && f.status !== "all" && p.status !== f.status) return false;
      if (f.git && f.git !== "all" && p.git !== f.git) return false;
      if (f.backup && f.backup !== "all" && p.backup !== f.backup) return false;
      if (!query) return true;
      var haystack = [p.id, p.name, p.description, p.path]
        .concat(p.tags || [])
        .join(" ")
        .toLowerCase();
      return haystack.indexOf(query) !== -1;
    });
  }

  function summarize(projects) {
    var list = Array.isArray(projects) ? projects : [];
    var summary = {
      total: list.length,
      byStatus: {},
      byGit: {},
      byBackup: {}
    };
    STATUSES.forEach(function (s) { summary.byStatus[s] = 0; });
    GIT_STATES.forEach(function (s) { summary.byGit[s] = 0; });
    BACKUP_STATES.forEach(function (s) { summary.byBackup[s] = 0; });
    list.forEach(function (p) {
      if (p.status in summary.byStatus) summary.byStatus[p.status] += 1;
      if (p.git in summary.byGit) summary.byGit[p.git] += 1;
      if (p.backup in summary.byBackup) summary.byBackup[p.backup] += 1;
    });
    return summary;
  }

  // 依 id 新增或取代；回傳新陣列，不修改原陣列。
  function upsertProject(projects, project) {
    var list = (Array.isArray(projects) ? projects : []).slice();
    var normalized = normalizeProject(project, list.length);
    var idx = -1;
    list.forEach(function (p, i) { if (p.id === normalized.id) idx = i; });
    if (idx === -1) list.push(normalized);
    else list[idx] = normalized;
    return list;
  }

  function removeProject(projects, id) {
    return (Array.isArray(projects) ? projects : []).filter(function (p) {
      return p.id !== id;
    });
  }

  function escapeHtml(value) {
    return String(value === null || value === undefined ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  var api = {
    STATUSES: STATUSES,
    GIT_STATES: GIT_STATES,
    BACKUP_STATES: BACKUP_STATES,
    STATUS_LABELS: STATUS_LABELS,
    GIT_LABELS: GIT_LABELS,
    BACKUP_LABELS: BACKUP_LABELS,
    DATASET_VERSION: DATASET_VERSION,
    SAMPLE_PROJECTS: SAMPLE_PROJECTS,
    normalizeProject: normalizeProject,
    normalizeTags: normalizeTags,
    validateDataset: validateDataset,
    parseDataset: parseDataset,
    serializeDataset: serializeDataset,
    filterProjects: filterProjects,
    summarize: summarize,
    upsertProject: upsertProject,
    removeProject: removeProject,
    escapeHtml: escapeHtml
  };

  global.EngineeringDashboardCore = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
