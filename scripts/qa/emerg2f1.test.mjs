/* EMERG2R7 regression checks. No browser. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const rd = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
function scratch(fn) {
  const d = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), "f1-"));
  try { return fn(d); } finally { fs.rmSync(d, { recursive: true, force: true }); }
}

test("EMERG2R7 IL-198: fewer than 3 strip rows fails and prints the full dump", () => scratch((d) => {
  const py = String.raw`
import ast, contextlib, io, json, sys
src = open(sys.argv[1]).read()
tree = ast.parse(src)
keep = [n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name in ("wait_strip_visible", "strip_failures")]
main = next(n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name == "main")
start = next(i for i, n in enumerate(main.body) if isinstance(n, ast.Expr) and "print(json.dumps(out))" in ast.unparse(n))
finish = ast.FunctionDef(name="finish", args=ast.arguments(posonlyargs=[], args=[], kwonlyargs=[], kw_defaults=[], defaults=[]), body=main.body[start:], decorator_list=[])
mod = ast.fix_missing_locations(ast.Module(body=keep + [finish], type_ignores=[]))
ns = dict(json=json, sys=sys, STRIP="strip", STRIP_DUMP="dump")
exec(compile(mod, sys.argv[1], "exec"), ns)
for label in ("strip", "strip_eve", "strip_resize"):
  for shown in (0, 2, 3):
    class Page:
      def evaluate(self, expr):
        return {"label": label, "detail": "x" * 900} if expr == "dump" else {"strip": True, "shown": shown, "built": 18, "counted": 0}
      def wait_for_timeout(self, ms): pass
    err, out = io.StringIO(), io.StringIO()
    with contextlib.redirect_stderr(err), contextlib.redirect_stdout(out):
      r = ns["wait_strip_visible"](Page(), label, bound_ms=0)
      rows = {k: {"strip": True, "shown": 3} for k in ("strip", "strip_eve", "strip_resize")}
      rows[label] = r
      ns["out"] = rows
      rc = ns["finish"]()
    if shown < 3:
      assert rc == 1, (label, shown, rc)
      assert "IL198_STRIP_DUMP" in err.getvalue(), label
    else:
      assert not rc, rc
      assert "IL198_STRIP_DUMP" not in err.getvalue()
`;
  // Avoid depending on a duplicate label key: the Python snippet's injected dump is overwritten by the real label.
  const p = spawnSync("python3", ["-c", py, path.join(ROOT, "scripts/qa/hotfix1_r7.py")], { encoding: "utf8" });
  assert.equal(p.status, 0, p.stdout + p.stderr);

  const qa = path.join(d, "scripts/qa");
  fs.mkdirSync(qa, { recursive: true });
  fs.copyFileSync(path.join(ROOT, "scripts/qa/hotfix1-r7.test.mjs"), path.join(qa, "hotfix1-r7.test.mjs"));
  const bin = path.join(d, "bin");
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, "python3"), `#!/usr/bin/env bash
if [ "$1" = "-c" ]; then exit 0; fi
exec /usr/bin/python3 "$@"
`, { mode: 0o755 });
  for (const shown of [0, 2, 3]) {
    for (const emit of [true, false]) {
      const result = Object.fromEntries(["strip", "strip_eve", "strip_resize"].map((k) => [k, { strip: true, shown: 3, errors: 0, edited: 1, qz: 3, counted: 0, built: 3, overlap: 0, spill: 0, clamp: 0, ell: 0, past: 0, morePast: 0, bare: 0, noMer: 0, small: 0, lines: 0 }]));
      result.strip_eve.shown = shown;
      result.strip_eve.built = shown;
      const dump = "IL198_STRIP_DUMP " + JSON.stringify({ label: "strip_eve", detail: "FULL-DUMP-" + "y".repeat(900) });
      fs.writeFileSync(path.join(qa, "hotfix1_r7.py"),
        "import sys\n" + (shown < 3 && emit ? "print(" + JSON.stringify(dump) + ", file=sys.stderr)\n" : "") +
        "print(" + JSON.stringify(JSON.stringify(result)) + ")\n");
      const env = { ...process.env, PATH: bin + ":" + process.env.PATH };
      delete env.NODE_TEST_CONTEXT;
      delete env.QA_NO_BROWSER;
      const r = spawnSync(process.execPath, ["--test", "--test-reporter=spec", "--test-name-pattern=kid strip 7:10 PM", path.join(qa, "hotfix1-r7.test.mjs")], { encoding: "utf8", env });
      const text = r.stdout + r.stderr;
      assert.match(text, /kid strip 7:10 PM/);
      if (shown < 3) {
        assert.notEqual(r.status, 0, text);
        assert.ok(text.includes("IL198_STRIP_DUMP"), text);
        if (emit) assert.ok(/^(?:# |✖ )?IL198_STRIP_DUMP .*FULL-DUMP-/m.test(text) && text.includes("FULL-DUMP-" + "y".repeat(900)), text);
      } else {
        assert.equal(r.status, 0, text);
      }
    }
  }
}));

test("EMERG2R7 shards: janroll1 is separate, complete in four parts, and test.sh always reports a result", () => scratch((d) => {
  const t = rd("scripts/qa/emerg2f1/test.sh");
  const shards = new Map();
  for (const m of t.matchAll(/^  (shard\d+)\) SU="([^"]*)"(.*);;$/gm)) shards.set(m[1], m[2].split(/\s+/));
  assert.ok(shards.has("shard8"));
  assert.ok(!shards.get("shard8").includes("scripts/qa/janroll1.test.mjs"));
  assert.ok(shards.get("shard8").includes("scripts/qa/emerg2_static.test.mjs"));
  const owners = [...shards].filter(([, su]) => su.includes("scripts/qa/janroll1.test.mjs")).map(([n]) => n);
  assert.deepEqual(owners, ["shard12"]);
  assert.deepEqual(shards.get("shard12"), ["scripts/qa/janroll1.test.mjs"]);
  assert.match(t, /shard10\) SU="scripts\/qa\/janroll1-render-part\.test\.mjs"; JANROLL1_PARTS=1,2 ;;/);
  assert.match(t, /shard11\) SU="scripts\/qa\/janroll1-render-part\.test\.mjs"; JANROLL1_PARTS=3,4 ;;/);
  assert.match(t, /janroll1_split\.py" merge .*\|\| exit 1/);
  for (let i = 1; i <= 12; i++) assert.ok(shards.has("shard" + i), "missing shard" + i);

  const qa = path.join(d, "tree/scripts/qa");
  fs.mkdirSync(qa, { recursive: true });
  fs.copyFileSync(path.join(ROOT, "scripts/qa/janroll1_split.py"), path.join(qa, "janroll1_split.py"));
  fs.writeFileSync(path.join(qa, "janroll1_render.py"),
    "import os,json\ns=os.environ['JANROLL1_SECTIONS'].split(',')\nprint(json.dumps({'cases':{x:1 for x in s},'errors':{},'http_errors':[]}))\n");
  const env = { ...process.env, TMPDIR: d, JANROLL1_SPLIT_DIR: path.join(d, "cache"), JANROLL1_SPLIT_KEY: "package-a", PYTHONDONTWRITEBYTECODE: "1" };
  const call = (...args) => spawnSync("python3", [path.join(qa, "janroll1_split.py"), ...args], { encoding: "utf8", env });
  const dest = path.join(d, "merged.json");
  for (const n of ["1", "2", "3"]) assert.equal(call("render", n).status, 0);
  assert.notEqual(call("merge", dest).status, 0, "missing part must fail");
  assert.equal(call("render", "4").status, 0);
  let r = call("merge", dest);
  assert.equal(r.status, 0, r.stderr);
  const actual = Object.keys(JSON.parse(fs.readFileSync(dest, "utf8")).cases).sort();
  const renderer = rd("scripts/qa/janroll1_render.py");
  const expected = [...renderer.matchAll(/if want\("([a-z]+)"\)/g)].map((m) => m[1]).sort();
  assert.deepEqual(actual, expected);
  env.JANROLL1_SPLIT_KEY = "package-b";
  assert.notEqual(call("merge", dest).status, 0, "another package's parts must fail");
  env.JANROLL1_SPLIT_KEY = "package-a";
  fs.writeFileSync(path.join(qa, "janroll1_render.py"), "raise SystemExit(3)\n");
  assert.notEqual(call("render", "1").status, 0);
  assert.notEqual(call("merge", dest).status, 0, "failed rerun must invalidate old parts");

  const start = t.indexOf("# EMERG2R7: every exit");
  assert.ok(start >= 0, "result handler missing");
  const end = t.indexOf("K=$(/usr/bin/realpath", start);
  assert.ok(end > start);
  const header = "#!/usr/bin/bash\nset -euo pipefail\n" + t.slice(start, end);
  const cases = [
    ["FROZEN_COMPLETE=1", 0],
    ["exit 1", 1],
    ["exit 2", 2],
    ["/usr/bin/false", 1],
    ['echo "$EMERG2R7_UNSET_VARIABLE"', 1],
    ["kill -TERM $$", 143],
    ["exit 0", 1]
  ];
  for (const [body, code] of cases) {
    const e = { ...process.env };
    delete e.EMERG2R7_UNSET_VARIABLE;
    const p = spawnSync("/usr/bin/bash", ["-c", header + body + "\n"], { encoding: "utf8", env: e });
    assert.equal(p.status, code, body + "\n" + p.stdout + p.stderr);
    assert.deepEqual(p.stdout.split("\n").filter((l) => l.startsWith("FROZEN_TEST_RC=")), ["FROZEN_TEST_RC=" + code], body);
  }
  for (const args of [[], [path.join(d, "no-such-package")]]) {
    const p = spawnSync("/usr/bin/bash", [path.join(ROOT, "scripts/qa/emerg2f1/test.sh"), ...args], { encoding: "utf8" });
    assert.notEqual(p.status, 0);
    assert.match(p.stdout, /^FROZEN_TEST_RC=[1-9][0-9]*$/m);
  }
}));

test("EMERG2R8 IL-203: changed assets carry the current release stamp, including dynamically loaded scripts", () => {
  const stamp = JSON.parse(rd("version.json")).token;
  const manifest = JSON.parse(rd("scripts/release-manifest.json"));
  assert.equal(manifest.cur.token, stamp, "release manifest stamp differs from version.json");
  assert.ok(typeof stamp === "string" && stamp.length > 0, "version.json has no release stamp");
  const walk = (dir, out = []) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.isDirectory()) {
        if (!/^(scripts|tests?|docs|plates|plates-receipt|vendor|node_modules|\.git)$/.test(e.name)) walk(path.join(dir, e.name), out);
      } else if (/\.(html|js|mjs|css)$/.test(e.name)) out.push(path.join(dir, e.name));
    }
    return out;
  };
  const files = walk(ROOT);
  const changed = ["kid-chores.js", "house-fresh.js", "house-links.js", "kid-world.js", "wardos-stage.js", "private-feed.js", "prism-face.js", "wardos-deck.js"];
  const counts = Object.fromEntries(changed.map((a) => [a, 0]));
  const tagRe = (asset) => new RegExp("(?<![\\w-])" + asset.replace(".", "\\.") + "(?:\\?v=([A-Za-z0-9_.-]+))?", "g");
  for (const f of files) {
    const s = fs.readFileSync(f, "utf8");
    for (const asset of changed) {
      const re = tagRe(asset);
      for (const m of s.matchAll(re)) {
        const before = s.slice(Math.max(0, m.index - 24), m.index);
        const after = s.slice(m.index + asset.length, m.index + asset.length + 4);
        const tagged = m[1] !== undefined;
        const scriptSrc = /(?:src|href)\s*=\s*["']$/.test(before) && !/\*=\s*["']$/.test(before);
        const dynamic = /src\s*===\s*["']$/.test(before);
        const loader = tagged || scriptSrc || dynamic;
        if (!loader) continue;
        if (!tagged && dynamic && !s.slice(m.index, m.index + 80).includes("?v=")) {
          assert.fail(path.relative(ROOT, f) + ": untagged loader " + asset);
        }
        if (!tagged && scriptSrc && !after.startsWith("?v=")) {
          assert.fail(path.relative(ROOT, f) + ": untagged loader " + asset);
        }
        counts[asset]++;
        if (m[1] === undefined) {
          const near = s.slice(m.index, m.index + 220);
          const dyn = near.match(/\?v=([A-Za-z0-9_.-]+)/);
          if (dynamic && dyn) {
            assert.equal(dyn[1], stamp, path.relative(ROOT, f) + ": stale dynamic " + asset + "?v=" + dyn[1] + " (want ?v=" + stamp + ")");
            continue;
          }
          assert.fail(path.relative(ROOT, f) + ": untagged loader " + asset);
        }
        assert.equal(m[1], stamp, path.relative(ROOT, f) + ": stale " + m[0] + " (want ?v=" + stamp + ")");
      }
    }
  }
  for (const asset of ["kid-chores.js", "house-fresh.js", "house-links.js", "kid-world.js", "wardos-stage.js"]) {
    assert.ok(counts[asset] > 0, asset + " has no loader reference");
  }
  assert.ok(rd("house-links.js").includes("wardos-stage.js?v=" + stamp));
  assert.ok(rd("kid-world.js").includes('src === "wardos-stage.js" ? src + "?v=' + stamp + '"'));
  assert.ok(manifest.used.includes(stamp), "current stamp is not recorded as used");
  for (const a of ["kid-chores.js", "house-fresh.js"]) {
    assert.ok(!manifest.prev.assets[a].tags.includes(stamp), a + " reused its stamp");
    assert.deepEqual(manifest.cur.assets[a].tags, [stamp]);
  }
});

test("EMERG2R7 house-fresh mutant uses TMPDIR under /workspace", () => scratch((d) => {
  const py = String.raw`
import ast, os, sys, tempfile, shutil
from pathlib import Path
src = open(sys.argv[1]).read()
tree = ast.parse(src)
main = next(n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name == "main")
idx = next(i for i, n in enumerate(main.body) if isinstance(n, ast.Expr) and ast.unparse(n) == "print('CONTROL_GREEN')")
end = next(i for i, n in enumerate(main.body) if isinstance(n, ast.Try))
body = main.body[idx + 1:end]
fn = ast.FunctionDef(name="make", args=ast.arguments(posonlyargs=[], args=[], kwonlyargs=[], kw_defaults=[], defaults=[]), body=body + [ast.Return(value=ast.Name(id="tmp", ctx=ast.Load()))], decorator_list=[])
mod = ast.fix_missing_locations(ast.Module(body=[fn], type_ignores=[]))
ns = dict(os=os, tempfile=tempfile, Path=Path)
exec(compile(mod, sys.argv[1], "exec"), ns)
os.environ["TMPDIR"] = sys.argv[2]
p = ns["make"]()
assert isinstance(p, Path)
try:
    assert p.parent == Path(sys.argv[2]).resolve(), str(p)
finally:
    shutil.rmtree(p)
for bad in ("/var/tmp/emerg2f1-not-created", "/workspace/emerg2f1-not-created/dist"):
    os.environ["TMPDIR"] = bad
    assert ns["make"]() == 1, bad
`;
  const p = spawnSync("python3", ["-c", py, path.join(ROOT, "scripts/qa/housefresh_stamp_mutant.py"), d], { encoding: "utf8" });
  assert.equal(p.status, 0, p.stdout + p.stderr);
}));
