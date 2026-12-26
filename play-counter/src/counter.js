// Play counter: one running total per UTC day, event, mission and country.
// It never stores or logs anything about a visitor.

const ORIGIN = 'https://simonelongo.com';
const MAX_BODY_BYTES = 200;
// Story missions in the game. Add an id here (and redeploy) when the game gains one.
// Any other well-formed id is counted together as OTHER, so a flood of junk ids
// can only ever grow one row per day and country.
export const MISSIONS = new Set(['delicate', 'dirty-money']);
const OTHER = '(other)';
const EVENTS = new Set(['new', 'resume', 'mission']);
const MISSION_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const UNKNOWN = 'ZZ';

// Regions where the visitor must have accepted the analytics banner (c = 1).
export const OPT_IN = new Set([
  'AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE',
  'IS LI NO',
  'GB',
  'AX GF GP MQ RE YT MF',
  'GI JE GG IM',
  UNKNOWN,
].join(' ').split(' '));

// Pure counting rule. Returns the country to store and whether to count.
export function decide(rawCountry, c, h) {
  const country = /^[A-Z]{2}$/.test(rawCountry ?? '') && rawCountry !== 'XX' ? rawCountry : UNKNOWN;
  const count = OPT_IN.has(country) ? c === 1 : h !== 1;
  return { count, country };
}

// One atomic upsert, no subqueries.
export const UPSERT = `
INSERT INTO plays (day, event, mission, country, n)
VALUES (?1, ?2, ?3, ?4, 1)
ON CONFLICT (day, event, mission, country) DO UPDATE SET n = n + 1`;

function reply(status, headers = {}) {
  return new Response(null, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
}

async function readBody(request) {
  if (!request.body) return '';
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    all.set(chunk, at);
    at += chunk.byteLength;
  }
  return new TextDecoder().decode(all);
}

export async function handle(request, env, now = new Date()) {
  const url = new URL(request.url);
  if (url.pathname !== '/count') return reply(404);
  if (request.method !== 'POST') return reply(405, { Allow: 'POST' });
  if (request.headers.get('Origin') !== ORIGIN) return reply(403);
  const site = request.headers.get('Sec-Fetch-Site');
  if (site !== null && site !== 'same-origin') return reply(403);

  if (env.LIMITER) {
    let allowed = true;
    try {
      allowed = (await env.LIMITER.limit({ key: request.headers.get('CF-Connecting-IP') ?? '' })).success;
    } catch {
      allowed = true; // fail open: counting is best effort
    }
    if (!allowed) return reply(429);
  }

  const text = await readBody(request);
  if (text === null) return reply(413);
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    return reply(400);
  }
  if (body === null || typeof body !== 'object' || Array.isArray(body)) return reply(400);

  const event = body.e;
  if (typeof event !== 'string' || !EVENTS.has(event)) return reply(400);
  let mission = '';
  if (event === 'mission') {
    mission = body.m;
    if (typeof mission !== 'string' || mission.length > 40 || !MISSION_ID.test(mission)) return reply(400);
    if (!MISSIONS.has(mission)) mission = OTHER;
  }

  const { count, country } = decide(request.cf?.country, body.c, body.h);
  if (!count) return reply(202);

  try {
    const day = new Date(now).toISOString().slice(0, 10);
    await env.DB.prepare(UPSERT).bind(day, event, mission, country).run();
    return reply(204);
  } catch {
    return reply(503);
  }
}

// What the entry point calls: an unexpected failure is still a quiet 503.
export function answer(request, env) {
  return handle(request, env).catch(() => reply(503));
}
