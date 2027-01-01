/* EMERG1 Part B shard split for HOLD1, outside the guard test (hub-outage-hold.test.mjs stays byte-identical to 73234495).
   Loaded with: node --import ./hold1-shard-preload.mjs --test --test-name-pattern=<half> ...
   HOLD1_GROUPS (comma list) is handed to hub_outage_hold.py as its group list, while HOLD1_ONLY stays unset so the guard test
   never calls t.skip. The name pattern keeps the other half's tests from registering at all, so no test is skipped. */
export async function load(url, context, nextLoad) {
  const r = await nextLoad(url, context);
  const g = process.env.HOLD1_GROUPS || "";
  if (!g || !/\/scripts\/qa\/hub-outage-hold\.test\.mjs$/.test(url)) return r;
  if (!/^[a-z0-9,]+$/.test(g)) throw new Error("HOLD1_GROUPS must be a comma list of group names");
  const src = String(r.source);
  const from = 'ROOT, process.env.HOLD1_ONLY || ""';
  if (!src.includes(from)) throw new Error("hold1 shard loader: spawn line not found");
  return { ...r, source: src.replace(from, 'ROOT, ' + JSON.stringify(g)) };
}
