/* KIDCHORE1 r2 · Playwright 2-device fake-hub gate runner (uses real HUBID1 KID_RECORD_FORMS & HUBFW1 fwRefuse). */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { KID_RECORD_FORMS, tapIdOk, fwRefuse } from "../lights-write-proxy.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const FX_DIR = path.join(ROOT, "scripts/qa/fixtures/kc2");
const PY = path.join(ROOT, "scripts/qa/kidchore1r2.py");
const KEY_RE = /^house-checkoffs:(hayes|harris|ainsley):(week:)?\d{4}-\d{2}-\d{2}$/;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".ttf": "font/ttf",
  ".woff2": "font/woff2",
  ".webmanifest": "application/manifest+json"
};

function fwForm(id) {
  const f = KID_RECORD_FORMS.find((r) => r.re.test(String(id)));
  return f && f.fw ? f : null;
}

function readFx(rel) {
  return JSON.parse(fs.readFileSync(path.join(FX_DIR, rel), "utf8"));
}

async function gate(feedDelayMs, onlyPinEnv) {
  const state = {
    hubNow: 1796752800000,
    fixture: "dec",
    fetchedAt: "2026-12-08T12:00:00-06:00",
    feedStatus: 200,
    taps: {}
  };

  function getCalMonths() {
    const map = {
      dec: "cal-months-dec.json",
      nohandoff: "cal-months-nohandoff.json",
      cf1: "cf1/cal-months.json",
      "cf1-nomin": "cf1-nomin/cal-months.json"
    };
    const obj = readFx(map[state.fixture] || "cal-months-dec.json");
    if (state.fetchedAt) obj.fetchedAt = state.fetchedAt;
    return obj;
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    const p = url.pathname;

    if (p === "/__ctl" && req.method === "POST") {
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        const msg = JSON.parse(body || "{}");
        if (msg.reset) {
          state.taps = {};
          state.feedStatus = 200;
        }
        if (msg.fixture) state.fixture = msg.fixture;
        if (typeof msg.hubNow === "number") state.hubNow = msg.hubNow;
        if (msg.fetchedAt) state.fetchedAt = msg.fetchedAt;
        if (typeof msg.feedStatus === "number") state.feedStatus = msg.feedStatus;
        if (msg.seedTaps) {
          for (const [k, row] of Object.entries(msg.seedTaps)) {
            state.taps[k] = Object.assign(state.taps[k] || {}, row);
          }
        }
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ ok: true }));
      });
      return;
    }

    if (p === "/api/taps") {
      if (req.method === "GET") {
        res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
        res.end(JSON.stringify({ ok: true, now: state.hubNow, taps: state.taps }));
        return;
      }
      if (req.method === "POST") {
        let body = "";
        req.on("data", (c) => (body += c));
        req.on("end", () => {
          const msg = JSON.parse(body || "{}");
          const changes = Array.isArray(msg.changes) ? msg.changes : [];
          let applied = 0;
          for (const c of changes) {
            if (!c || !KEY_RE.test(String(c.key)) || !tapIdOk(String(c.id)) || typeof c.v !== "boolean") continue;
            const age = typeof c.age === "number" && isFinite(c.age) && c.age >= 0 && c.age < 86400000 ? c.age : null;
            const t = age !== null ? state.hubNow - age : (typeof c.t === "number" && isFinite(c.t) ? c.t : state.hubNow);
            const k = (state.taps[c.key] = state.taps[c.key] || {});
            const cur = k[c.id];
            const fw = fwForm(c.id);
            if (fw) {
              if (cur) continue;
              if (fwRefuse(t, state.hubNow)) continue;
              k[c.id] = { v: c.v, t };
              applied++;
              continue;
            }
            if (!cur || t > cur.t) { k[c.id] = { v: c.v, t }; applied++; }
            else if (t === cur.t && c.v && !cur.v) { k[c.id] = { v: true, t }; applied++; }
          }
          res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
          res.end(JSON.stringify({ ok: true, applied, now: state.hubNow, taps: state.taps }));
        });
        return;
      }
    }

    if (p.startsWith("/api/private/")) {
      if (feedDelayMs > 0) await new Promise((r) => setTimeout(r, feedDelayMs));
      const name = p.slice("/api/private/".length);
      if (state.feedStatus !== 200 && name !== "private-names.json") {
        res.writeHead(state.feedStatus, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "outage" }));
        return;
      }
      let data = null;
      if (name === "cal-months.json") data = getCalMonths();
      else if (name === "cal-live.json") data = readFx("cal-live-dec.json");
      else if (name === "kids-week.json") data = readFx("kids-week-dec.json");
      else if (name === "private-names.json") data = { school: [] };
      if (data) {
        res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
        res.end(JSON.stringify(data));
        return;
      }
      res.writeHead(404); res.end(); return;
    }

    /* Static files from repo root */
    const rel = p === "/" ? "sheet-index.html" : p.replace(/^\/+/, "");
    const full = path.resolve(ROOT, rel);
    if (!full.startsWith(ROOT + path.sep) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
      res.writeHead(404); res.end("not found"); return;
    }
    const ext = path.extname(full).toLowerCase();
    res.writeHead(200, { "content-type": MIME[ext] || "application/octet-stream", "cache-control": "no-store" });
    fs.createReadStream(full).pipe(res);
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const baseUrl = "http://127.0.0.1:" + port;

  try {
    const PYBIN = process.env.QA_PYTHON || (fs.existsSync("/workspace/pwenv/bin/python3") ? "/workspace/pwenv/bin/python3" : "python3");
    const r = await new Promise((resolve, reject) => {
      const child = spawn(PYBIN, [PY, baseUrl], {
        env: { ...process.env, PYTHONUNBUFFERED: "1", ...(onlyPinEnv ? { KC2_PIN: String(onlyPinEnv) } : {}) },
      });
      let stdout = "", stderr = "";
      child.stdout.on("data", (d) => { stdout += d; });
      child.stderr.on("data", (d) => { stderr += d; });
      const timer = setTimeout(() => { child.kill("SIGKILL"); reject(new Error("kidchore1r2.py timeout")); }, 180000);
      child.on("close", (status) => { clearTimeout(timer); resolve({ status, stdout, stderr }); });
      child.on("error", (err) => { clearTimeout(timer); reject(err); });
    });
    assert.equal(r.status, 0, "kidchore1r2.py failed:\nSTDOUT:\n" + r.stdout + "\nSTDERR:\n" + r.stderr);
    const out = JSON.parse(r.stdout.trim().split("\n").pop());
    assert.deepEqual(out.errors, [], "pageerrors: " + JSON.stringify(out.errors));
    assert.equal(out.ok, true);
    const allPins = ["pin1_kids_wall_phone", "pin2_two_device_sync", "pin3_lock_freeze_late", "pin4_conflict_and_unitless", "pin5_timetravel_and_custody", "pin6_three_surfaces_and_hold1"];
    const onlyPin = Number(onlyPinEnv || 0);
    const reqPins = onlyPin >= 1 && onlyPin <= 6 ? [allPins[onlyPin - 1]] : allPins;
    for (const k of reqPins) assert.equal(out.results[k]?.ok, true, "Pin failed: " + k);
    if (reqPins.includes("pin1_kids_wall_phone")) assert.equal(out.results.pin1_kids_wall_phone.count, 6);
  } finally {
    server.close();
  }
}

test("KIDCHORE1 r2 Playwright 2-device fake-hub gate (all 6 pin groups, 3 kids x wall+phone, 0 pageerrors)", () => gate(0, process.env.KC2_PIN));

// IL-184 (Alfred, PACKLIST1 r2 PASS, Dec 24 2026 2:48 PM CT): pin1 only, with every /api/private/ feed delayed 2.5 s,
// so the chores section is built after the page's first text lift. kid-chores.js must lift the stage again (reliftStage)
// or the stars text stays under 20 px. Pin1 only: pin4's 500 ms wait fails under the delay.
test("IL-184 KIDCHORE1 r2 pin1 with the feeds delayed 2.5 s (kid-chores.js lifts the stage again after it builds)", () => gate(2500, "1"));
