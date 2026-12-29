/* SPOT1 QA rig (box only): the REAL scripts/spotify-control.mjs talking to scripts/qa/spotify-mock.mjs, behind the same
 * /api/spotify* routes lights-write-proxy.mjs serves. HOME must be a scratch dir. Prints {"hub":port} once listening.
 * POST /_qa {"fail":"offline"|""} is not needed: the test aborts requests itself. POST /_disconnect drops the login. */
import http from "node:http";
import os from "node:os";

if (!/spot1/.test(os.homedir())) { console.error("refusing: HOME is not a SPOT1 scratch dir"); process.exit(3); }
const spotify = await import("../spotify-control.mjs");
spotify.setClientId("0123456789abcdef0123456789abcdef");
const start = spotify.authStart("sheet-spotify.html");
const hop = await fetch(start.url, { redirect: "manual" });
const to = new URL(hop.headers.get("location"));
await spotify.authExchange(to.searchParams.get("code"), to.searchParams.get("state"));

const json = (res, code, body) => { res.writeHead(code, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }); res.end(JSON.stringify(body)); };
const read = (req) => new Promise((r) => { let s = ""; req.on("data", (d) => (s += d)); req.on("end", () => { try { r(JSON.parse(s || "{}")); } catch { r({}); } }); });
const srv = http.createServer(async (req, res) => {
  const u = new URL(req.url, "http://hub.invalid"), p = u.pathname, sp = u.searchParams;
  const fail = (e) => json(res, e.status && e.status >= 400 && e.status < 600 ? e.status : 502, { ok: false, error: e.code || "error", message: String(e.message || e), retryAfter: e.retryAfter || 0 });
  try {
    if (p === "/_disconnect") return json(res, 200, spotify.disconnect());
    if (p === "/api/spotify" && req.method === "GET") return json(res, 200, { ...(await spotify.snapshot({ devices: sp.get("devices") === "1" })), ts: new Date().toISOString() });
    if (p === "/api/spotify/devices") return json(res, 200, { ok: true, devices: await spotify.devices() });
    if (p === "/api/spotify/browse") {
      const kind = String(sp.get("kind") || ""), arg = String(sp.get("q") || sp.get("id") || "");
      return json(res, 200, { ok: true, ...(await spotify.browse(kind, arg, { offset: sp.get("offset"), types: sp.get("types") || undefined })) });
    }
    if (p === "/api/spotify/control" && req.method === "POST") return json(res, 200, await spotify.control(await read(req)));
    return json(res, 404, { ok: false, error: "not found" });
  } catch (e) { return fail(e); }
});
srv.listen(0, "127.0.0.1", () => console.log(JSON.stringify({ hub: srv.address().port })));
