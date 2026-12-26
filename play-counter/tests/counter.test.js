import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import worker from '../src/index.js';
import { decide, handle, MISSIONS, OPT_IN, UPSERT } from '../src/counter.js';

const schema = readFileSync(new URL('../schema.sql', import.meta.url), 'utf8');
const NOON = new Date('2026-03-05T12:00:00Z');

// Minimal D1 stand-in: prepare().bind().run()/first()/all(), real SQL via node:sqlite.
function makeDb({ fail = false } = {}) {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(schema);
  return {
    sqlite,
    prepare(sql) {
      return {
        bind(...params) {
          return {
            async run() {
              if (fail) throw new Error('D1_ERROR: down');
              const r = sqlite.prepare(sql).run(...params);
              return { success: true, meta: { changes: Number(r.changes) } };
            },
            async first() {
              if (fail) throw new Error('D1_ERROR: down');
              return sqlite.prepare(sql).get(...params) ?? null;
            },
          };
        },
      };
    },
  };
}

const rows = (db) => db.sqlite.prepare('SELECT * FROM plays ORDER BY day, event, mission, country').all().map((r) => ({ ...r }));

function post(body, { country = 'US', headers = {}, path = '/count', method = 'POST', raw } = {}) {
  const req = new Request(`https://simonelongo.com${path}`, {
    method,
    headers: { Origin: 'https://simonelongo.com', ...headers },
    ...(['GET', 'HEAD'].includes(method) ? {} : { body: raw ?? JSON.stringify(body) }),
  });
  if (country !== null) Object.defineProperty(req, 'cf', { value: { country } });
  return req;
}

async function send(db, req, extraEnv = {}, now = NOON) {
  return handle(req, { DB: db, ...extraEnv }, now);
}

test('1. US undecided: each request counts once, two make n = 2 on one row', async () => {
  const db = makeDb();
  assert.equal((await send(db, post({ e: 'new', c: 0 }))).status, 204);
  assert.equal((await send(db, post({ e: 'new', c: 0 }))).status, 204);
  assert.deepEqual(rows(db), [{ day: '2026-03-05', event: 'new', mission: '', country: 'US', n: 2 }]);
});

test('2. mission stores its id; other events store empty mission even if m is sent', async () => {
  const db = makeDb();
  await send(db, post({ e: 'mission', m: 'delicate' }));
  await send(db, post({ e: 'resume', m: 'delicate' }));
  assert.deepEqual(rows(db).map((r) => [r.event, r.mission]), [['mission', 'delicate'], ['resume', '']]);
});

for (const country of ['DE', 'GB']) {
  test(`3. opt-in region ${country}: needs c = 1, held is fine`, async () => {
    const db = makeDb();
    assert.equal((await send(db, post({ e: 'new', c: 0 }, { country }))).status, 202);
    assert.equal((await send(db, post({ e: 'new' }, { country }))).status, 202);
    assert.deepEqual(rows(db), []);
    assert.equal((await send(db, post({ e: 'new', c: 1 }, { country }))).status, 204);
    assert.equal((await send(db, post({ e: 'new', c: 1, h: 1 }, { country }))).status, 204);
    assert.equal(rows(db)[0].n, 2);
    assert.equal(rows(db)[0].country, country);
  });
}

test('4. non-opt-in region with h = 1 is not counted again', async () => {
  const db = makeDb();
  assert.equal((await send(db, post({ e: 'new', c: 1, h: 1 }, { country: 'US' }))).status, 202);
  assert.equal((await send(db, post({ e: 'new', c: 0, h: 1 }, { country: 'US' }))).status, 202);
  assert.deepEqual(rows(db), []);
});

test('5. unknown country is opt-in and stored as ZZ', async () => {
  const db = makeDb();
  for (const country of [null, 'XX', 'zz1', 'u', 'us', '']) {
    assert.equal((await send(db, post({ e: 'new', c: 0 }, { country }))).status, 202, String(country));
  }
  assert.deepEqual(rows(db), []);
  for (const country of [null, 'XX', 'zz1', 'us']) {
    assert.equal((await send(db, post({ e: 'new', c: 1 }, { country }))).status, 204, String(country));
  }
  assert.deepEqual(rows(db).map((r) => [r.country, r.n]), [['ZZ', 4]]);
});

test('decide: pure counting rule', () => {
  assert.deepEqual(decide('US', 0, 0), { count: true, country: 'US' });
  assert.deepEqual(decide('US', 1, 1), { count: false, country: 'US' });
  assert.deepEqual(decide('FR', 0, 0), { count: false, country: 'FR' });
  assert.deepEqual(decide('FR', 1, 1), { count: true, country: 'FR' });
  assert.deepEqual(decide('XX', 1, 0), { count: true, country: 'ZZ' });
  assert.deepEqual(decide(undefined, 0, 0), { count: false, country: 'ZZ' });
  assert.deepEqual(decide('GG', 0, 0), { count: false, country: 'GG' });
  assert.deepEqual(decide('CA', 0, 1), { count: false, country: 'CA' });
});

test('6. every rejection returns its status and writes nothing', async () => {
  const db = makeDb();
  const cases = [
    ['wrong path', post({ e: 'new' }, { path: '/other' }), 404],
    ['root path', post({ e: 'new' }, { path: '/' }), 404],
    ['GET', post(null, { method: 'GET' }), 405],
    ['PUT', post({ e: 'new' }, { method: 'PUT' }), 405],
    ['DELETE', post(null, { method: 'DELETE' }), 405],
    ['OPTIONS', post(null, { method: 'OPTIONS' }), 405],
    ['no origin', post({ e: 'new' }, { headers: { Origin: '' } }), 403],
    ['wrong origin', post({ e: 'new' }, { headers: { Origin: 'https://evil.example' } }), 403],
    ['origin with www', post({ e: 'new' }, { headers: { Origin: 'https://www.simonelongo.com' } }), 403],
    ['cross-site', post({ e: 'new' }, { headers: { 'Sec-Fetch-Site': 'cross-site' } }), 403],
    ['same-site', post({ e: 'new' }, { headers: { 'Sec-Fetch-Site': 'same-site' } }), 403],
    ['oversized', post(null, { raw: JSON.stringify({ e: 'new', pad: 'x'.repeat(250) }) }), 413],
    ['invalid json', post(null, { raw: '{nope' }), 400],
    ['empty body', post(null, { raw: '' }), 400],
    ['array', post([{ e: 'new' }]), 400],
    ['null', post(null, { raw: 'null' }), 400],
    ['string', post('new'), 400],
    ['unknown event', post({ e: 'buy' }), 400],
    ['missing event', post({ c: 1 }), 400],
    ['mission without id', post({ e: 'mission' }), 400],
    ['mission non-string id', post({ e: 'mission', m: 5 }), 400],
    ['uppercase id', post({ e: 'mission', m: 'Job' }), 400],
    ['space id', post({ e: 'mission', m: 'a b' }), 400],
    ['41 char id', post({ e: 'mission', m: 'a'.repeat(41) }), 400],
    ['leading dash', post({ e: 'mission', m: '-a' }), 400],
    ['trailing dash', post({ e: 'mission', m: 'a-' }), 400],
    ['double dash', post({ e: 'mission', m: 'a--b' }), 400],
    ['proto', post({ e: 'mission', m: '__proto__' }), 400],
    ['empty id', post({ e: 'mission', m: '' }), 400],
  ];
  for (const [name, req, status] of cases) {
    const res = await send(db, req);
    assert.equal(res.status, status, name);
    if (status === 405) assert.equal(res.headers.get('Allow'), 'POST', name);
  }
  assert.deepEqual(rows(db), []);
  // A 40 char id is accepted.
  assert.equal((await send(db, post({ e: 'mission', m: 'a'.repeat(40) }))).status, 204);
});

test('7. extra keys never reach the database', async () => {
  const db = makeDb();
  await send(db, post({ e: 'new', c: 0, ip: '203.0.113.9', name: 'Sam', save: { x: 1 }, h: 0 }));
  assert.deepEqual(db.sqlite.prepare('PRAGMA table_info(plays)').all().map((c) => c.name), ['day', 'event', 'mission', 'country', 'n']);
  assert.deepEqual(rows(db), [{ day: '2026-03-05', event: 'new', mission: '', country: 'US', n: 1 }]);
  assert.ok(!JSON.stringify(rows(db)).includes('203.0.113.9'));
});

test('8. unknown well-formed ids are counted together as (other); flood makes one row', async () => {
  const db = makeDb();
  for (let i = 0; i < 200; i++) {
    assert.equal((await send(db, post({ e: 'mission', m: `junk-${i}` }))).status, 204);
  }
  assert.deepEqual(rows(db), [{ day: '2026-03-05', event: 'mission', mission: '(other)', country: 'US', n: 200 }]);
});

test('8b. known ids still count under their own id after a flood, never folded into (other)', async () => {
  const db = makeDb();
  for (let i = 0; i < 100; i++) await send(db, post({ e: 'mission', m: `junk-${i}` }));
  for (const m of ['delicate', 'dirty-money', 'delicate']) assert.equal((await send(db, post({ e: 'mission', m }))).status, 204);
  const byMission = Object.fromEntries(rows(db).map((r) => [r.mission, r.n]));
  assert.deepEqual(byMission, { '(other)': 100, delicate: 2, 'dirty-money': 1 });
  assert.deepEqual([...MISSIONS].sort(), ['delicate', 'dirty-money']);
});

test('8c. mission column only ever holds empty, a known id, or (other)', async () => {
  const db = makeDb();
  const bodies = [{ e: 'new', m: 'delicate' }, { e: 'resume', m: 'zzz' }, { e: 'mission', m: 'delicate' },
    { e: 'mission', m: 'x' }, { e: 'mission', m: 'a-b-c' }, { e: 'mission', m: '(other)' }, { e: 'mission', m: 'a'.repeat(40) }];
  for (const b of bodies) await send(db, post(b));
  const allowed = new Set(['', ...MISSIONS, '(other)']);
  assert.ok(rows(db).length > 0);
  for (const r of rows(db)) assert.ok(allowed.has(r.mission), r.mission);
});

test('8d. the write is a plain upsert that does not scan plays', async () => {
  assert.ok(!/select|exists|count\(/i.test(UPSERT.replace(/^\s*insert/i, '')), 'no subquery in the statement');
  const db = makeDb();
  const plan = db.sqlite.prepare('EXPLAIN QUERY PLAN ' + UPSERT).all('2026-03-05', 'mission', '(other)', 'US').map((r) => r.detail).join(' | ');
  assert.ok(!/SCAN plays|SEARCH plays/i.test(plan), plan);
});

test('9. rate limiter: refusal gives 429, key is only passed to the limiter', async () => {
  const db = makeDb();
  const ip = '198.51.100.77';
  const calls = [];
  const limiter = { limit: async (arg) => { calls.push(arg); return { success: false }; } };
  const res = await send(db, post({ e: 'new' }, { headers: { 'CF-Connecting-IP': ip } }), { LIMITER: limiter });
  assert.equal(res.status, 429);
  assert.deepEqual(calls, [{ key: ip }]);
  assert.deepEqual(rows(db), []);

  const ok = { limit: async (arg) => { calls.push(arg); return { success: true }; } };
  assert.equal((await send(db, post({ e: 'new' }, { headers: { 'CF-Connecting-IP': ip } }), { LIMITER: ok })).status, 204);
  assert.ok(!JSON.stringify(db.sqlite.prepare('SELECT * FROM plays').all()).includes(ip));
  // Rejected-before-limit requests do not consume budget.
  const before = calls.length;
  await send(db, post({ e: 'new' }, { headers: { Origin: 'https://evil.example' } }), { LIMITER: ok });
  assert.equal(calls.length, before);
});

test('10. day is the UTC date of the injected clock', async () => {
  const db = makeDb();
  await send(db, post({ e: 'new' }), {}, new Date('2026-03-05T23:59:59.999Z'));
  await send(db, post({ e: 'new' }), {}, new Date('2026-03-06T00:00:00.000Z'));
  assert.deepEqual(rows(db).map((r) => r.day), ['2026-03-05', '2026-03-06']);
});

test('11. no body, no-store, no Set-Cookie on every status', async () => {
  const db = makeDb();
  const failing = makeDb({ fail: true });
  const deny = { limit: async () => ({ success: false }) };
  const cases = [
    [db, post({ e: 'new' }), {}, 204],
    [db, post({ e: 'new', c: 0 }, { country: 'DE' }), {}, 202],
    [db, post({ e: 'new' }, { path: '/x' }), {}, 404],
    [db, post(null, { method: 'GET' }), {}, 405],
    [db, post({ e: 'new' }, { headers: { Origin: 'https://x.example' } }), {}, 403],
    [db, post({ e: 'new' }), { LIMITER: deny }, 429],
    [db, post(null, { raw: 'x'.repeat(300) }), {}, 413],
    [db, post(null, { raw: '{' }), {}, 400],
    [failing, post({ e: 'new' }), {}, 503],
  ];
  for (const [d, req, env, status] of cases) {
    const res = await send(d, req, env);
    assert.equal(res.status, status);
    assert.equal(await res.text(), '', String(status));
    assert.equal(res.headers.get('Cache-Control'), 'no-store', String(status));
    assert.equal(res.headers.get('Set-Cookie'), null, String(status));
  }
});

test('12. database failure gives 503 and does not throw', async () => {
  const res = await send(makeDb({ fail: true }), post({ e: 'mission', m: 'a' }));
  assert.equal(res.status, 503);
});

test('13. nothing is logged', async () => {
  const seen = [];
  const names = ['log', 'info', 'warn', 'error', 'debug'];
  const saved = names.map((n) => console[n]);
  names.forEach((n) => { console[n] = (...a) => seen.push(a); });
  try {
    const db = makeDb();
    await send(db, post({ e: 'new', secret: 'body-marker' }, { headers: { 'CF-Connecting-IP': '198.51.100.8', 'User-Agent': 'UA-marker' } }));
    await send(makeDb({ fail: true }), post({ e: 'new' }, { headers: { 'CF-Connecting-IP': '198.51.100.8' } }));
  } finally {
    names.forEach((n, i) => { console[n] = saved[i]; });
  }
  assert.deepEqual(seen, []);
});

test('14. default export, called as the runtime does (ctx third argument), counts with the real UTC day', async () => {
  const ctx = { waitUntil() {}, passThroughOnException() {} };
  const db = makeDb();
  const before = new Date().toISOString().slice(0, 10);
  const res = await worker.fetch(post({ e: 'new' }), { DB: db }, ctx);
  const after = new Date().toISOString().slice(0, 10);
  assert.equal(res.status, 204);
  const r = rows(db);
  assert.equal(r.length, 1);
  assert.ok([before, after].includes(r[0].day));
});

const EXPECTED_OPT_IN = ('AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE '
  + 'IS LI NO GB AX GF GP MQ RE YT MF GI JE GG IM ZZ').split(' ');

test('15. opt-in list is exactly the expected codes; each needs c = 1', async () => {
  assert.deepEqual([...OPT_IN].sort(), [...EXPECTED_OPT_IN].sort());
  for (const country of EXPECTED_OPT_IN) {
    const db = makeDb();
    const c = country === 'ZZ' ? null : country;
    assert.equal((await send(db, post({ e: 'new', c: 0 }, { country: c }))).status, 202, country);
    assert.deepEqual(rows(db), [], country);
    assert.equal((await send(db, post({ e: 'new', c: 1 }, { country: c }))).status, 204, country);
    assert.equal(rows(db)[0].country, country);
  }
});

test('16. non-opt-in countries count with c = 0 and skip held re-sends', async () => {
  for (const country of ['US', 'CA', 'MX', 'BR', 'AU', 'JP', 'IN', 'CH', 'ZA']) {
    const db = makeDb();
    assert.equal((await send(db, post({ e: 'new', c: 0 }, { country }))).status, 204, country);
    assert.equal((await send(db, post({ e: 'new', c: 1, h: 1 }, { country }))).status, 202, country);
    assert.equal(rows(db)[0].n, 1, country);
  }
});

test('17. marks are strict: only the number 1 means accepted or held', async () => {
  for (const mark of [true, '1', 2, 0, null, [1]]) {
    const db = makeDb();
    assert.equal((await send(db, post({ e: 'new', h: mark }, { country: 'US' }))).status, 204, 'h ' + JSON.stringify(mark));
    assert.equal((await send(db, post({ e: 'new', c: mark }, { country: 'DE' }))).status, 202, 'c ' + JSON.stringify(mark));
    assert.equal(rows(db).length, 1);
  }
});

test('the entry module gives the runtime one thing only: the default fetch handler', async () => {
  // Anything else exported from the entry file is something the Workers runtime
  // would have to interpret. The logic and its test hooks live in counter.js.
  const entry = await import('../src/index.js');
  assert.deepEqual(Object.keys(entry), ['default']);
  assert.deepEqual(Object.keys(entry.default), ['fetch']);
  assert.equal(entry.default.fetch.length, 2);
});
