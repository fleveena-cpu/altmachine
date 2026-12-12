#!/usr/bin/env node
// AltMachine progress script. Node standard library only. Never type a % or a task status by hand:
// change the facts in docs/tasks/T-xx.md (activity Status, Steps, Started, Blocked, Dropped) and run this.
//
//   node scripts/plan.mjs --update        recalculate % columns and the summary block in docs/PLAN.md
//   node scripts/plan.mjs --check         fail if anything is stale, malformed or inconsistent
//   node scripts/plan.mjs --live [--fetch] write .plan/STATUS.md (all worktrees, branches, main)
//   node scripts/plan.mjs --watch         keep .plan/STATUS.md current (VS Code task plan:watch)
//
// Rules: docs/PLAN.md "How progress works" and CLAUDE.md "Plan rules".

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ACTIVITY_STATUSES = ["Not started", "In progress", "Blocked", "Done", "Dropped"];
const STATUS_ORDER = ["Blocked", "Not started", "In progress", "In review", "Done"];
const TASK_DIR = path.join("docs", "tasks");
const PLAN_FILE = path.join("docs", "PLAN.md");
const START = "<!-- plan:summary:start -->";
const END = "<!-- plan:summary:end -->";
const FETCH_MINUTES = Number(process.env.PLAN_FETCH_MINUTES || 5);
const STALE_HOURS = 2;

// ---------- helpers ----------

function gitRaw(args, cwd) {
  try {
    return execFileSync("git", args, {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      windowsHide: true,
      maxBuffer: 16 * 1024 * 1024,
    });
  } catch {
    return null;
  }
}

function git(args, cwd) {
  const out = gitRaw(args, cwd);
  return out === null ? null : out.trim();
}

function repoRoot() {
  return git(["rev-parse", "--show-toplevel"], process.cwd()) || process.cwd();
}

/** The main worktree, so every worktree writes the same .plan/STATUS.md. */
function mainWorktree(root) {
  const common = git(["rev-parse", "--path-format=absolute", "--git-common-dir"], root);
  if (!common) return root;
  return path.basename(common) === ".git" ? path.dirname(common) : root;
}

function readText(file) {
  return fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n");
}

function writeIfChanged(file, content) {
  if (fs.existsSync(file) && readText(file) === content) return false;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
  return true;
}

function cells(line) {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((c) => c.trim());
}

const isEmpty = (v) => v === undefined || v === "" || v === "-";

// ---------- parsing ----------

/** Parse one task file's text. Returns { task, errors }. */
export function parseTask(text, fileName) {
  const errors = [];
  const lines = text.split("\n");
  const title = lines.find((l) => l.startsWith("# "));
  const m = title && title.match(/^# (T-\d{2,})\s+(.*)$/);
  if (!m) errors.push(`${fileName}: first heading must be "# T-xx Title"`);
  const task = {
    id: m ? m[1] : fileName.replace(/\.md$/, ""),
    title: m ? m[2].trim() : "",
    file: fileName,
    fields: {},
    activities: [],
    acceptance: 0,
  };
  for (const line of lines) {
    if (/^[A-Z][A-Za-z ]+: /.test(line) && line.includes(":") && !line.startsWith("|")) {
      for (const part of line.split(" | ")) {
        const i = part.indexOf(": ");
        if (i > 0) task.fields[part.slice(0, i).trim()] = part.slice(i + 2).trim();
      }
    }
  }
  let section = "";
  for (const line of lines) {
    if (line.startsWith("## ")) section = line.slice(3).trim();
    else if (section === "Acceptance criteria" && /^\s*[-*] \S/.test(line)) task.acceptance++;
    else if (section === "Activities" && /^\|\s*T-\d+\.\d+\s*\|/.test(line)) {
      const c = cells(line);
      if (c.length < 6) {
        errors.push(`${fileName}: activity row needs 6 columns: ${line}`);
        continue;
      }
      const [id, name, weight, steps, status, pct] = c;
      task.activities.push({
        id,
        name,
        weight: isEmpty(weight) ? 1 : Number(weight),
        steps: isEmpty(steps) ? "-" : steps,
        status,
        pctWritten: pct,
      });
    }
  }
  return { task, errors };
}

function list(v) {
  return isEmpty(v)
    ? []
    : v
        .split(",")
        .map((s) => s.trim())
        .filter((s) => s && s !== "-");
}

function parsePlan(text) {
  const reqs = new Map();
  const milestones = new Map();
  for (const line of text.split("\n")) {
    const c = line.startsWith("|") ? cells(line) : null;
    if (!c) continue;
    if (/^R-\d{2,}$/.test(c[0])) reqs.set(c[0], { id: c[0], title: c[1], milestone: c[4] || "" });
    if (/^M\d+$/.test(c[0])) milestones.set(c[0], { id: c[0], name: c[1] });
  }
  return { reqs, milestones };
}

// ---------- calculation ----------

function stepsOf(a) {
  const m = /^(\d+)\/(\d+)$/.exec(a.steps);
  return m ? { done: Number(m[1]), total: Number(m[2]) } : null;
}

export function activityPct(a) {
  if (a.status === "Done") return 100;
  if (a.status === "In progress" || a.status === "Blocked") {
    const s = stepsOf(a);
    return s && s.total > 0 ? Math.floor((100 * s.done) / s.total) : 0;
  }
  return 0;
}

function weighted(activities) {
  const live = activities.filter((a) => a.status !== "Dropped");
  const total = live.reduce((n, a) => n + a.weight, 0);
  if (total === 0) return 0;
  return Math.floor(live.reduce((n, a) => n + activityPct(a) * a.weight, 0) / total);
}

/** Status from the facts. live=true and source not main turns 100% into "In review". */
export function taskStatus(t, { onMain = true } = {}) {
  if (!isEmpty(t.fields.Dropped)) return "Dropped";
  if (!isEmpty(t.fields.Blocked) || t.activities.some((a) => a.status === "Blocked"))
    return "Blocked";
  const pct = weighted(t.activities);
  if (pct === 100) return onMain ? "Done" : "In review";
  if (
    !isEmpty(t.fields.Started) ||
    t.activities.some((a) => ["In progress", "Done"].includes(a.status))
  )
    return "In progress";
  return "Not started";
}

function rollupStatus(statuses) {
  const s = statuses.filter((x) => x !== "Dropped");
  if (s.length === 0) return "Dropped";
  if (s.every((x) => x === "Done")) return "Done";
  if (s.every((x) => x === "Not started")) return "Not started";
  if (s.includes("Blocked")) return "Blocked";
  return "In progress";
}

function leastAdvanced(statuses) {
  const s = statuses.filter((x) => x !== "Dropped");
  if (s.length === 0) return "Dropped";
  if (s.every((x) => x === "Done")) return "Done";
  return s.reduce((a, b) => (STATUS_ORDER.indexOf(a) <= STATUS_ORDER.indexOf(b) ? a : b));
}

function expandDeps(t, tasks) {
  const out = [];
  for (const d of list(t.fields.Depends)) {
    if (/^M\d+$/.test(d))
      out.push(...tasks.filter((x) => x.fields.Milestone === d).map((x) => x.id));
    else out.push(d);
  }
  return out;
}

function model(tasks, plan, opts = {}) {
  const statusOf = opts.statusOf || ((t) => taskStatus(t));
  const rows = tasks.map((t) => ({
    t,
    pct: weighted(t.activities),
    status: statusOf(t),
    done: t.activities.filter((a) => a.status === "Done").length,
    total: t.activities.filter((a) => a.status !== "Dropped").length,
  }));
  const inScope = (r) => r.status !== "Dropped";
  const milestones = [...plan.milestones.values()].map((m) => {
    const rs = rows.filter((r) => r.t.fields.Milestone === m.id);
    const acts = rs.filter(inScope).flatMap((r) => r.t.activities);
    return {
      ...m,
      status: rs.length ? rollupStatus(rs.map((r) => r.status)) : "Not started",
      pct: weighted(acts),
      done: rs.filter((r) => r.status === "Done").length,
      total: rs.filter(inScope).length,
    };
  });
  const reqs = [...plan.reqs.values()].map((q) => {
    const rs = rows.filter((r) => list(r.t.fields.Requirements).includes(q.id));
    return {
      ...q,
      tasks: rs.map((r) => r.t.id),
      status: rs.length ? leastAdvanced(rs.map((r) => r.status)) : "Not started",
      pct: weighted(rs.filter(inScope).flatMap((r) => r.t.activities)),
    };
  });
  const overall = weighted(rows.filter(inScope).flatMap((r) => r.t.activities));
  return { rows, milestones, reqs, overall };
}

// ---------- loading ----------

function loadTasksFromDir(dir) {
  const tasks = [];
  const errors = [];
  if (!fs.existsSync(dir)) return { tasks, errors: [`missing ${dir}`] };
  for (const f of fs
    .readdirSync(dir)
    .filter((f) => /^T-\d+\.md$/.test(f))
    .sort()) {
    const r = parseTask(readText(path.join(dir, f)), f);
    tasks.push(r.task);
    errors.push(...r.errors);
  }
  return { tasks, errors };
}

// ---------- rendering ----------

function renderSummary(m) {
  const out = [];
  out.push(`Overall: **${m.overall}%**`, "");
  out.push("| Milestone | Status | % | Tasks done/total |", "|---|---|---|---|");
  for (const x of m.milestones)
    out.push(`| ${x.id} ${x.name} | ${x.status} | ${x.pct} | ${x.done}/${x.total} |`);
  out.push("", "| Requirement | Status | % | Tasks |", "|---|---|---|---|");
  for (const q of m.reqs)
    out.push(`| ${q.id} ${q.title} | ${q.status} | ${q.pct} | ${q.tasks.join(", ") || "-"} |`);
  out.push(
    "",
    "| Task | Title | Milestone | Owner | Status | % | Activities done/total | Blocked reason | PR |",
    "|---|---|---|---|---|---|---|---|---|",
  );
  for (const r of m.rows) {
    const f = r.t.fields;
    out.push(
      `| ${r.t.id} | ${r.t.title} | ${f.Milestone || "-"} | ${f.Owner || "-"} | ${r.status} | ${r.pct} | ${r.done}/${r.total} | ${f.Blocked || "-"} | ${f.PR || "-"} |`,
    );
  }
  for (const r of m.rows) {
    out.push("", `<details><summary>${r.t.id} activities</summary>`, "");
    out.push("| Activity | Status | % | Steps |", "|---|---|---|---|");
    for (const a of r.t.activities)
      out.push(`| ${a.id} ${a.name} | ${a.status} | ${activityPct(a)} | ${a.steps} |`);
    out.push("", "</details>");
  }
  return out.join("\n");
}

function replaceSummary(planText, summary) {
  const s = planText.indexOf(START);
  const e = planText.indexOf(END);
  if (s < 0 || e < 0) return null;
  return `${planText.slice(0, s + START.length)}\n${summary}\n${planText.slice(e)}`;
}

function withPctColumn(text, task) {
  const byId = new Map(task.activities.map((a) => [a.id, a]));
  let section = "";
  return text
    .split("\n")
    .map((line) => {
      if (line.startsWith("## ")) section = line.slice(3).trim();
      if (section !== "Activities" || !/^\|\s*T-\d+\.\d+\s*\|/.test(line)) return line;
      const c = cells(line);
      const a = byId.get(c[0]);
      if (!a) return line;
      c[5] = String(activityPct(a));
      return `| ${c.join(" | ")} |`;
    })
    .join("\n");
}

// ---------- commands ----------

function update(root) {
  const dir = path.join(root, TASK_DIR);
  const { tasks } = loadTasksFromDir(dir);
  for (const t of tasks) {
    const file = path.join(dir, t.file);
    writeIfChanged(file, withPctColumn(readText(file), t));
  }
  const planPath = path.join(root, PLAN_FILE);
  const planText = readText(planPath);
  const next = replaceSummary(planText, renderSummary(model(tasks, parsePlan(planText))));
  if (next === null) {
    console.error(`plan: ${PLAN_FILE} has no ${START} ... ${END} block`);
    return 1;
  }
  const changed = writeIfChanged(planPath, next);
  console.log(changed ? "plan: summary updated" : "plan: summary already current");
  return 0;
}

export function check(root) {
  const dir = path.join(root, TASK_DIR);
  const { tasks, errors } = loadTasksFromDir(dir);
  const planText = readText(path.join(root, PLAN_FILE));
  const plan = parsePlan(planText);
  const arch = fs.existsSync(path.join(root, "docs/ARCHITECTURE.md"))
    ? readText(path.join(root, "docs/ARCHITECTURE.md"))
    : "";
  const screens = fs.existsSync(path.join(root, "docs/ux/SCREENS.md"))
    ? readText(path.join(root, "docs/ux/SCREENS.md"))
    : "";
  const ids = new Map();
  const byId = new Map(tasks.map((t) => [t.id, t]));
  for (const t of tasks) {
    if (ids.has(t.id)) errors.push(`duplicate task ID ${t.id} (${ids.get(t.id)}, ${t.file})`);
    ids.set(t.id, t.file);
    if (`${t.id}.md` !== t.file)
      errors.push(`${t.file}: heading ID ${t.id} does not match file name`);
    for (const k of [
      "Milestone",
      "Requirements",
      "Components",
      "Screens",
      "Owner",
      "Depends",
      "Started",
      "Blocked",
      "Dropped",
    ])
      if (!(k in t.fields)) errors.push(`${t.file}: missing field "${k}"`);
    if (!plan.milestones.has(t.fields.Milestone))
      errors.push(`${t.file}: unknown milestone ${t.fields.Milestone}`);
    for (const r of list(t.fields.Requirements))
      if (!plan.reqs.has(r)) errors.push(`${t.file}: unknown requirement ${r}`);
    for (const c of list(t.fields.Components))
      if (!arch.includes(c)) errors.push(`${t.file}: ${c} not in docs/ARCHITECTURE.md`);
    for (const s of list(t.fields.Screens))
      if (!screens.includes(s)) errors.push(`${t.file}: ${s} not in docs/ux/SCREENS.md`);
    if (
      !list(t.fields.Requirements).length &&
      !list(t.fields.Components).length &&
      !list(t.fields.Screens).length
    )
      errors.push(`${t.file}: traces to no requirement, component or screen`);
    if (t.acceptance === 0) errors.push(`${t.file}: no acceptance criteria`);
    if (t.activities.length < 2) errors.push(`${t.file}: needs at least 2 activities`);
    const last = t.activities[t.activities.length - 1];
    if (!last || !last.name.startsWith("Definition of done verified"))
      errors.push(`${t.file}: last activity must be "Definition of done verified"`);
    for (const a of t.activities) {
      if (!a.id.startsWith(`${t.id}.`))
        errors.push(`${t.file}: activity ${a.id} does not belong to ${t.id}`);
      if (!ACTIVITY_STATUSES.includes(a.status))
        errors.push(`${t.file}: ${a.id} has invalid status "${a.status}"`);
      if (!(a.weight > 0)) errors.push(`${t.file}: ${a.id} weight must be a positive number`);
      if (a.steps !== "-") {
        const s = stepsOf(a);
        if (!s) errors.push(`${t.file}: ${a.id} Steps must be "-" or done/total`);
        else if (s.done > s.total)
          errors.push(`${t.file}: ${a.id} Steps ${a.steps} exceeds its total`);
        else if (a.status === "Done" && s.done < s.total)
          errors.push(`${t.file}: ${a.id} is Done with open steps`);
      }
      if (a.pctWritten !== String(activityPct(a)))
        errors.push(
          `${t.file}: ${a.id} % is ${a.pctWritten}, calculated ${activityPct(a)} (run plan --update; never edit % by hand)`,
        );
    }
    const actIds = t.activities.map((a) => a.id);
    if (new Set(actIds).size !== actIds.length) errors.push(`${t.file}: duplicate activity IDs`);
  }
  for (const t of tasks) {
    for (const d of expandDeps(t, tasks)) {
      if (!byId.has(d)) errors.push(`${t.file}: depends on missing ${d}`);
      else if (!isEmpty(t.fields.Started) && weighted(byId.get(d).activities) !== 100)
        errors.push(`${t.file}: started but dependency ${d} is not Done`);
    }
  }
  // dependency cycles
  const state = new Map();
  const visit = (id, trail) => {
    if (state.get(id) === "done") return;
    if (state.get(id) === "visiting") {
      errors.push(`dependency cycle: ${[...trail, id].join(" -> ")}`);
      return;
    }
    state.set(id, "visiting");
    const t = byId.get(id);
    if (t) for (const d of expandDeps(t, tasks)) if (d !== id) visit(d, [...trail, id]);
    state.set(id, "done");
  };
  for (const t of tasks) visit(t.id, []);
  for (const q of plan.reqs.values())
    if (!tasks.some((t) => list(t.fields.Requirements).includes(q.id)) && q.milestone === "M1")
      errors.push(`requirement ${q.id} (M1) has no task`);
  const expected = replaceSummary(planText, renderSummary(model(tasks, plan)));
  if (expected === null) errors.push(`${PLAN_FILE}: missing summary block markers`);
  else if (expected !== planText) errors.push(`${PLAN_FILE}: summary is stale (run plan --update)`);
  return errors;
}

// ---------- live view ----------

function taskFilesFromRef(root, ref) {
  const names = git(
    ["ls-tree", "--name-only", `${ref}:${TASK_DIR.split(path.sep).join("/")}`],
    root,
  );
  if (!names) return new Map();
  const out = new Map();
  for (const n of names.split("\n").filter((x) => /^T-\d+\.md$/.test(x))) {
    const text = gitRaw(["show", `${ref}:${TASK_DIR.split(path.sep).join("/")}/${n}`], root);
    if (text !== null) out.set(n, text.replace(/\r\n/g, "\n"));
  }
  return out;
}

function taskFilesFromDir(dir) {
  const out = new Map();
  const d = path.join(dir, TASK_DIR);
  if (!fs.existsSync(d)) return out;
  for (const n of fs.readdirSync(d).filter((x) => /^T-\d+\.md$/.test(x))) {
    const file = path.join(d, n);
    out.set(n, { text: readText(file), mtime: fs.statSync(file).mtimeMs });
  }
  return out;
}

function worktrees(root) {
  const out = git(["worktree", "list", "--porcelain"], root);
  if (!out) return [{ path: root, branch: null }];
  const list_ = [];
  let cur = null;
  for (const line of out.split("\n")) {
    if (line.startsWith("worktree ")) list_.push((cur = { path: line.slice(9), branch: null }));
    else if (line.startsWith("branch ") && cur)
      cur.branch = line.slice(7).replace("refs/heads/", "");
  }
  return list_;
}

function mainRef(root) {
  for (const r of ["main", "origin/main"])
    if (git(["rev-parse", "--verify", "--quiet", r], root)) return r;
  return null;
}

function branchRefs(root, pattern) {
  const out = git(
    ["for-each-ref", "--sort=-committerdate", "--format=%(refname:short)", pattern],
    root,
  );
  return out ? out.split("\n").filter(Boolean) : [];
}

function loadGh(stateDir) {
  try {
    return JSON.parse(fs.readFileSync(path.join(stateDir, "gh.json"), "utf8"));
  } catch {
    return { fetchedAt: null, prs: [] };
  }
}

function fetchRemote(root, stateDir) {
  git(["fetch", "--quiet", "--prune"], root);
  let prs = [];
  try {
    const out = execFileSync(
      "gh",
      ["pr", "list", "--state", "open", "--json", "number,headRefName,url,statusCheckRollup"],
      { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], windowsHide: true },
    );
    prs = JSON.parse(out).map((p) => {
      const checks = p.statusCheckRollup || [];
      const ci =
        checks.length === 0
          ? "-"
          : checks.every((c) => (c.conclusion || c.state) === "SUCCESS")
            ? "green"
            : checks.some((c) => ["FAILURE", "ERROR"].includes(c.conclusion || c.state))
              ? "failing"
              : "running";
      return { number: p.number, branch: p.headRefName, url: p.url, ci };
    });
  } catch {
    // gh missing or not signed in: PR and CI columns show "-"
  }
  writeIfChanged(
    path.join(stateDir, "gh.json"),
    JSON.stringify({ fetchedAt: new Date().toISOString(), prs }, null, 2),
  );
}

function live(root, { fetch = false } = {}) {
  const main = mainWorktree(root);
  const stateDir = path.join(main, ".plan");
  fs.mkdirSync(stateDir, { recursive: true });
  if (fetch) fetchRemote(main, stateDir);
  const gh = loadGh(stateDir);
  const mref = mainRef(main);
  const mainFiles = mref
    ? taskFilesFromRef(main, mref)
    : new Map([...taskFilesFromDir(main)].map(([k, v]) => [k, v.text]));

  // candidates in priority order: worktrees (newest edit first), local branches, remote branches
  const chosen = new Map(); // file -> {text, source, branch, onMain}
  const consider = (file, text, source, branch, onMain) => {
    if (chosen.has(file) || mainFiles.get(file) === text) return;
    chosen.set(file, { text, source, branch, onMain });
  };
  const wts = worktrees(main);
  const wtEntries = [];
  for (const w of wts)
    for (const [file, v] of taskFilesFromDir(w.path)) wtEntries.push({ file, ...v, w });
  wtEntries.sort((a, b) => b.mtime - a.mtime);
  for (const e of wtEntries) {
    const rel = path.relative(main, e.w.path) || ".";
    consider(
      e.file,
      e.text,
      `worktree ${rel}${e.w.branch ? ` (${e.w.branch})` : ""}`,
      e.w.branch,
      false,
    );
  }
  for (const b of branchRefs(main, "refs/heads")) {
    if (b === "main") continue;
    for (const [file, text] of taskFilesFromRef(main, b))
      consider(file, text, `branch ${b}`, b, false);
  }
  for (const b of branchRefs(main, "refs/remotes/origin")) {
    if (b === "origin/main" || b === "origin/HEAD" || b === "origin") continue;
    for (const [file, text] of taskFilesFromRef(main, b))
      consider(file, text, `remote ${b}`, b.replace(/^origin\//, ""), false);
  }
  for (const [file, text] of mainFiles)
    if (!chosen.has(file))
      chosen.set(file, {
        text,
        source: mref ? mref : "working tree",
        branch: mref ? "main" : null,
        onMain: true,
      });

  const tasks = [];
  const meta = new Map();
  for (const [file, v] of [...chosen].sort()) {
    const { task } = parseTask(v.text, file);
    tasks.push(task);
    meta.set(task.id, v);
  }
  const planText = readText(path.join(main, PLAN_FILE));
  const m = model(tasks, parsePlan(planText), {
    statusOf: (t) => taskStatus(t, { onMain: meta.get(t.id).onMain }),
  });

  // stale detection: remember when each activity's (status, steps) last changed
  const seenFile = path.join(stateDir, "seen.json");
  let seen;
  try {
    seen = JSON.parse(fs.readFileSync(seenFile, "utf8"));
  } catch {
    seen = {};
  }
  const now = Date.now();
  for (const t of tasks)
    for (const a of t.activities) {
      const sig = `${a.status}|${a.steps}`;
      if (!seen[a.id] || seen[a.id].sig !== sig) seen[a.id] = { sig, since: now };
    }
  writeIfChanged(seenFile, JSON.stringify(seen, null, 2));

  let heartbeat = "not running";
  try {
    const hb = new Date(fs.readFileSync(path.join(stateDir, "heartbeat"), "utf8").trim());
    const ageMin = (now - hb.getTime()) / 60000;
    heartbeat = `${hb.toISOString()}${ageMin > 2 ? " (STALE: start the plan:watch task)" : ""}`;
  } catch {
    // no watcher yet
  }

  const out = [];
  out.push("# AltMachine live status", "");
  out.push(
    `As of: ${new Date(now).toISOString()} · Last fetch: ${gh.fetchedAt || "never"} · Watcher heartbeat: ${heartbeat}`,
  );
  out.push(`Overall: **${m.overall}%**`, "");
  out.push(
    "> Local work (all worktrees, including uncommitted edits) is exact to within a few seconds. Work on other machines is as fresh as its last push and the last fetch. Generated by scripts/plan.mjs; do not edit.",
    "",
  );
  out.push(
    "## Milestones",
    "",
    "| Milestone | Status | % | Tasks done/total |",
    "|---|---|---|---|",
  );
  for (const x of m.milestones)
    out.push(`| ${x.id} ${x.name} | ${x.status} | ${x.pct} | ${x.done}/${x.total} |`);
  out.push("", "## Requirements", "", "| Requirement | Status | % | Tasks |", "|---|---|---|---|");
  for (const q of m.reqs)
    out.push(`| ${q.id} ${q.title} | ${q.status} | ${q.pct} | ${q.tasks.join(", ") || "-"} |`);
  out.push(
    "",
    "## Tasks",
    "",
    "| Task | Title | Owner | Status | % | Activities done/total | Source | Branch | PR | CI | Flag |",
    "|---|---|---|---|---|---|---|---|---|---|---|",
  );
  for (const r of m.rows) {
    const v = meta.get(r.t.id);
    const branch = !isEmpty(r.t.fields.Branch) ? r.t.fields.Branch : v.branch || "-";
    const pr = gh.prs.find((p) => p.branch === branch);
    const flags = [];
    if (r.pct === 100 && !pr && !v.onMain) flags.push("100% with no PR");
    if (!v.onMain && isEmpty(r.t.fields.Started) && branch !== "-" && branch !== "main")
      flags.push("branch without Started");
    if (pr && pr.ci === "failing") flags.push("CI failing");
    const blocked = /^(\d{4}-\d{2}-\d{2})/.exec(r.t.fields.Blocked || "");
    if (blocked && now - Date.parse(blocked[1]) > 2 * 86400000) flags.push("blocked > 2 days");
    if (r.status === "Done" && /evidence:\s*$/.test(r.t.activities.at(-1)?.name || ""))
      flags.push("Done without evidence");
    for (const a of r.t.activities)
      if (
        a.status === "In progress" &&
        seen[a.id] &&
        now - seen[a.id].since > STALE_HOURS * 3600000
      )
        flags.push(`${a.id} no change > ${STALE_HOURS}h`);
    out.push(
      `| ${r.t.id} | ${r.t.title} | ${r.t.fields.Owner || "-"} | ${r.status} | ${r.pct} | ${r.done}/${r.total} | ${v.source} | ${branch} | ${pr ? `[#${pr.number}](${pr.url})` : r.t.fields.PR || "-"} | ${pr ? pr.ci : "-"} | ${flags.join("; ") || "-"} |`,
    );
  }
  out.push("", "## Activities");
  for (const r of m.rows) {
    out.push(
      "",
      `### ${r.t.id} ${r.t.title} (${r.status}, ${r.pct}%)`,
      "",
      "| Activity | Status | % | Steps |",
      "|---|---|---|---|",
    );
    for (const a of r.t.activities)
      out.push(`| ${a.id} ${a.name} | ${a.status} | ${activityPct(a)} | ${a.steps} |`);
  }
  // Only rewrite when content other than the "As of" line changed, to keep the preview calm.
  const content = out.join("\n") + "\n";
  const file = path.join(stateDir, "STATUS.md");
  const strip = (s) => s.replace(/^As of: .*$/m, "");
  if (!fs.existsSync(file) || strip(readText(file)) !== strip(content))
    fs.writeFileSync(file, content);
  return file;
}

function signature(main) {
  const parts = [];
  for (const w of worktrees(main)) {
    const d = path.join(w.path, TASK_DIR);
    if (!fs.existsSync(d)) continue;
    for (const n of fs.readdirSync(d))
      parts.push(`${d}/${n}:${fs.statSync(path.join(d, n)).mtimeMs}`);
  }
  const refs = git(["for-each-ref", "--format=%(refname) %(objectname)"], main);
  return parts.join("\n") + (refs || "");
}

function watch(root) {
  const main = mainWorktree(root);
  const stateDir = path.join(main, ".plan");
  fs.mkdirSync(stateDir, { recursive: true });
  let last = "";
  let lastFetch = 0;
  let lastBeat = 0;
  console.log(`plan: watching ${path.join(main, TASK_DIR)} in all worktrees (Ctrl+C to stop)`);
  const tick = () => {
    const now = Date.now();
    let force = false;
    if (now - lastBeat >= 60000) {
      fs.writeFileSync(path.join(stateDir, "heartbeat"), new Date(now).toISOString());
      lastBeat = now;
      force = true;
    }
    const doFetch = now - lastFetch >= FETCH_MINUTES * 60000;
    if (doFetch) lastFetch = now;
    const sig = signature(main);
    if (force || doFetch || sig !== last) {
      last = sig;
      try {
        live(root, { fetch: doFetch });
      } catch (e) {
        console.error(`plan: live update failed: ${e.message}`);
      }
    }
  };
  tick();
  setInterval(tick, 2000);
}

// ---------- main ----------

function main() {
  const args = process.argv.slice(2);
  const root = repoRoot();
  if (args.includes("--update")) process.exitCode = update(root);
  else if (args.includes("--check")) {
    const errors = check(root);
    if (errors.length) {
      for (const e of errors) console.error(`plan --check: ${e}`);
      process.exitCode = 1;
    } else console.log("plan --check: OK");
  } else if (args.includes("--live"))
    console.log(`plan: wrote ${live(root, { fetch: args.includes("--fetch") })}`);
  else if (args.includes("--watch")) watch(root);
  else {
    console.log("usage: node scripts/plan.mjs --update | --check | --live [--fetch] | --watch");
    process.exitCode = 2;
  }
}

function isEntry() {
  try {
    return (
      fs.realpathSync(path.resolve(process.argv[1])).toLowerCase() ===
      fs.realpathSync(fileURLToPath(import.meta.url)).toLowerCase()
    );
  } catch {
    return false;
  }
}

if (process.argv[1] && isEntry()) main();
