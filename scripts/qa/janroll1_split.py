#!/usr/bin/env python3
"""Render janroll1 in separate shards, then merge all four parts for the unchanged assertions."""
import json, os, subprocess, sys, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PARTS = {
    1: ["flagoff", "time", "tap"],
    2: ["swaps", "phases", "chore"],
    3: ["perf", "stack", "welcome"],
    4: ["gate", "backdrop"],
}

def fail(msg):
    raise SystemExit("STOP janroll1 split: " + msg)

def cache():
    d = os.environ.get("JANROLL1_SPLIT_DIR", "")
    p = Path(d)
    if not d or not p.is_absolute() or p.is_symlink():
        fail("JANROLL1_SPLIT_DIR must be an absolute directory, not a link")
    return p

def key():
    k = os.environ.get("JANROLL1_SPLIT_KEY", "")
    if not k:
        fail("JANROLL1_SPLIT_KEY is missing")
    return k

def render(n):
    d = cache()
    d.mkdir(parents=True, exist_ok=True, mode=0o700)
    # A rerun invalidates this part and every later part.
    for i in range(n, 5):
        (d / f"part{i}.json").unlink(missing_ok=True)
    e = dict(os.environ, JANROLL1_SECTIONS=",".join(PARTS[n]))
    with tempfile.TemporaryDirectory(prefix="jr-", dir=os.environ.get("TMPDIR") or None) as shots:
        e["JANROLL1_SHOTS"] = shots
        r = subprocess.run([sys.executable, str(ROOT / "scripts/qa/janroll1_render.py")],
                           cwd=ROOT, env=e, stdout=subprocess.PIPE, text=True, timeout=1100)
    if r.returncode:
        fail(f"part {n} renderer exited {r.returncode}")
    data = json.loads(r.stdout.strip().splitlines()[-1])
    if not isinstance(data, dict):
        fail(f"part {n} did not return an object")
    dest = d / f"part{n}.json"
    tmp = d / f".part{n}.tmp"
    tmp.write_text(json.dumps({"key": key(), "part": n, "sections": PARTS[n], "data": data}))
    tmp.replace(dest)

def merge(dest):
    d = cache()
    merged = {}
    for n, sections in PARTS.items():
        p = d / f"part{n}.json"
        if not p.is_file() or p.is_symlink():
            fail(f"part {n} is missing")
        rec = json.loads(p.read_text())
        if rec.get("key") != key() or rec.get("part") != n or rec.get("sections") != sections:
            fail(f"part {n} belongs to another package or section set")
        for k, v in rec["data"].items():
            if k in ("cases", "errors", "flash", "perf"):
                target = merged.setdefault(k, {})
                overlap = set(target) & set(v)
                if overlap:
                    fail(f"overlap in {k}: {sorted(overlap)}")
                target.update(v)
            elif k == "http_errors":
                merged[k] = sorted(set(merged.get(k, [])) | set(v))
            elif k in merged and merged[k] != v:
                fail(f"overlap in {k}")
            else:
                merged[k] = v
    Path(dest).write_text(json.dumps(merged))

if __name__ == "__main__":
    if len(sys.argv) == 3 and sys.argv[1] == "render" and sys.argv[2] in ("1", "2", "3", "4"):
        render(int(sys.argv[2]))
    elif len(sys.argv) == 3 and sys.argv[1] == "merge":
        merge(sys.argv[2])
    else:
        fail("usage: janroll1_split.py render <1-4> | merge <destination>")
