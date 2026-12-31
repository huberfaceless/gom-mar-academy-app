import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { collect, plain, publicAddress, sites, type Article } from '../server/marketingWordPress';
import { marketingHandler } from '../server/marketingIndex';

const [host, other] = sites;
assert.equal(plain('<p>A &amp; B</p><script>bad()</script><style>body{}</style><img onerror="bad"><p>C</p>'), 'A & B\nC');
for (const ip of ['127.0.0.1', '10.0.0.5', '169.254.169.254', '::1', '100.64.1.1', '192.168.0.1', '0.0.0.0']) {
  assert.throws(() => publicAddress(['8.8.8.8', ip]));
}
for (const site of ['localhost', host + '.example.org', host + '@localhost', host + ':8443']) {
  let called = false;
  await assert.rejects(collect(site, async () => { called = true; throw Error(); }));
  assert.equal(called, false);
}
const row = (id: number) => ({ id, title: { rendered: 'Title' }, content: { rendered: '<p>Text</p>', protected: false },
  link: 'https://' + host + '/' + id, modified_gmt: '2026-01-01T00:00:00' });
const first = { total: '11', pages: '2', rows: Array.from({ length: 10 }, (_, i) => row(i + 1)) };
const last = { ...first, rows: [row(11)] };
const full = await collect(host, async (_, page) => page === 1 ? first : last);
assert.equal(full.length, 11);
for (const bad of [{ rows: [] }, { total: '12' }, { pages: '1' }, { rows: [row(10)] },
  { rows: [{ ...row(11), link: 'javascript:alert(1)' }] }, { rows: [{}] }, { total: '101' }]) {
  await assert.rejects(collect(host, async (_, page) => page === 1 ? first : { ...last, ...bad }));
}
const routes = readFileSync('server.ts', 'utf8');
for (const path of ['/api/marketing-index/:host', '/api/marketing-index/:host/sync']) {
  assert.ok(routes.includes(`'${path}', requireVerifiedMember, requireAcademyAdmin, marketingIndex)`));
}
const db = new Map<string, { syncedAt: string | null; articles: Article[] }>();
let uid = 'alice';
let source = full;
let fail = false;
function handler() {
  return marketingHandler(() => uid, async key => ({
    snapshot: db.get(key) || { syncedAt: null, articles: [] },
    async save(next) { db.set(key, next); },
  }), async () => {
    if (fail) return collect(host, async (_, page) => { if (page === 1) return first; throw Error('timeout'); });
    return structuredClone(source);
  });
}
async function run(method = 'POST', site = host, route = handler()) {
  let status = 200;
  let articles: Article[] = [];
  const res = { set() {}, sendStatus(n: number) { status = n; }, status(n: number) { status = n; return res; },
    json(data: { articles?: Article[] }) { articles = data.articles || []; } };
  await route({ method, params: { host: site }, body: { uid: 'alice', host }, query: { uid: 'alice' } } as any, res as any, () => {});
  return { status, articles };
}
delete process.env.MARKETING_INTELLIGENCE_PILOT;
assert.equal((await run()).status, 404);
process.env.MARKETING_INTELLIGENCE_PILOT = 'true';
const route = handler();
assert.deepEqual((await run('POST', host, route)).articles, full);
assert.equal((await run('POST', host, route)).status, 429);
assert.deepEqual((await run()).articles, full);
assert.deepEqual((await run('GET', other)).articles, []);
uid = 'bob';
assert.deepEqual((await run('GET')).articles, []);
source = full.slice(0, 1);
await run();
uid = 'alice';
fail = true;
assert.equal((await run()).status, 502);
assert.deepEqual((await run('GET')).articles, full);
fail = false;
assert.equal((await run()).articles.filter(a => a.missing).length, 10);
source = full;
assert.deepEqual((await run()).articles, full);
assert.equal(db.size, 2);
console.log('Marketing Intelligence OK');
