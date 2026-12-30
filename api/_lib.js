// Shared helpers for the 808 Studio API (CommonJS, Node runtime on Vercel).
const crypto = require('crypto');

const REPO = process.env.GITHUB_REPO || 'Mozi101/808-studio';
const BRANCH = process.env.GITHUB_BRANCH || 'main';
const TRACKS_PATH = 'data/tracks.json';
const ADMIN_LOGIN = (process.env.ADMIN_GITHUB_LOGIN || 'Mozi101').toLowerCase();
const RAW_URL = `https://raw.githubusercontent.com/${REPO}/${BRANCH}/${TRACKS_PATH}`;

/* ---------------- tracks ---------------- */

let cache = { at: 0, data: null };

async function readTracks(force) {
  const now = Date.now();
  if (process.env.LOCAL_TRACKS) {
    try {
      const fs = require('fs');
      const d = JSON.parse(fs.readFileSync(process.env.LOCAL_TRACKS, 'utf8'));
      return { tracks: Array.isArray(d.tracks) ? d.tracks : [] };
    } catch (e) { return { tracks: [] }; }
  }
  if (!force && cache.data && now - cache.at < 5_000) return cache.data;

  // The contents API is authoritative and never serves a stale copy; the raw
  // CDN keeps a file for minutes no matter what query string you add.
  const token = process.env.GITHUB_TOKEN;
  if (token) {
    try {
      const r = await fetch(
        `https://api.github.com/repos/${REPO}/contents/${TRACKS_PATH}?ref=${BRANCH}&t=${now}`,
        {
          cache: 'no-store',
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/vnd.github+json',
            'User-Agent': '808-studio',
          },
        }
      );
      if (r.ok) {
        const j = await r.json();
        const txt = Buffer.from(j.content || '', 'base64').toString('utf8');
        const d = JSON.parse(txt);
        const out = { tracks: Array.isArray(d.tracks) ? d.tracks : [] };
        cache = { at: now, data: out };
        return out;
      }
    } catch (e) {}
  }

  try {
    const r = await fetch(`${RAW_URL}?t=${now}`, { cache: 'no-store' });
    if (r.ok) {
      const d = await r.json();
      const out = { tracks: Array.isArray(d.tracks) ? d.tracks : [] };
      cache = { at: now, data: out };
      return out;
    }
  } catch (e) {}
  if (cache.data) return cache.data;
  return { tracks: [] };
}

function publicTrack(t) {
  return {
    id: t.id,
    title: t.title || '',
    type: t.type || 'beat',
    year: t.year || '',
    kind: t.kind === 'video' ? 'video' : 'audio',
    src: `/api/media/${t.id}`,
  };
}

/* ---------------- github ---------------- */

async function gh(method, path, token, body) {
  const res = await fetch(`https://api.github.com/repos/${REPO}/${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': '808-studio',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch (e) { json = null; }
  if (!res.ok) {
    const msg = (json && json.message) || text || `GitHub ${res.status}`;
    const err = new Error(msg);
    err.status = res.status;
    throw err;
  }
  return json;
}

async function writeTracks(list, token, message) {
  let sha = null;
  try {
    const cur = await gh('GET', `contents/${TRACKS_PATH}?ref=${BRANCH}`, token);
    sha = cur && cur.sha;
  } catch (e) {
    if (e.status !== 404) throw e;
  }
  const content = Buffer.from(JSON.stringify({ tracks: list }, null, 2) + '\n', 'utf8').toString('base64');
  await gh('PUT', `contents/${TRACKS_PATH}`, token, {
    message: message || 'Update catalogue',
    content,
    branch: BRANCH,
    ...(sha ? { sha } : {}),
  });
  cache = { at: 0, data: { tracks: list } };
}

/* ---------------- drive links ---------------- */

function driveId(input) {
  if (!input) return null;
  const s = String(input).trim();
  if (/\/folders\//.test(s)) return null;
  let m = s.match(/\/file\/d\/([-\w]{20,})/);
  if (m) return m[1];
  m = s.match(/[?&]id=([-\w]{20,})/);
  if (m) return m[1];
  m = s.match(/\/d\/([-\w]{20,})/);
  if (m) return m[1];
  m = s.match(/^([-\w]{25,})$/);
  if (m) return m[1];
  return null;
}

/* ---------------- session ---------------- */

function key() {
  return crypto.createHash('sha256').update(process.env.SESSION_SECRET || 'dev-only-secret').digest();
}

function seal(obj) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const ct = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64url');
}

function unseal(str) {
  try {
    const raw = Buffer.from(String(str), 'base64url');
    const iv = raw.subarray(0, 12);
    const tag = raw.subarray(12, 28);
    const ct = raw.subarray(28);
    const d = crypto.createDecipheriv('aes-256-gcm', key(), iv);
    d.setAuthTag(tag);
    const out = Buffer.concat([d.update(ct), d.final()]);
    return JSON.parse(out.toString('utf8'));
  } catch (e) {
    return null;
  }
}

function parseCookies(req) {
  const out = {};
  const raw = req.headers.cookie || '';
  raw.split(';').forEach((p) => {
    const i = p.indexOf('=');
    if (i > -1) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
  });
  return out;
}

function setCookie(res, name, value, opts = {}) {
  const bits = [`${name}=${encodeURIComponent(value)}`, 'Path=/', 'HttpOnly', 'SameSite=Lax'];
  if (opts.maxAge != null) bits.push(`Max-Age=${opts.maxAge}`);
  if (process.env.NODE_ENV === 'production' || process.env.VERCEL) bits.push('Secure');
  res.setHeader('Set-Cookie', [...(res.getHeader('Set-Cookie') || []), bits.join('; ')]);
}

function session(req) {
  const c = parseCookies(req);
  if (!c.s808) return null;
  const s = unseal(c.s808);
  if (!s) return null;
  if (!s.token && s.mode !== 'password') return null;
  return s;
}

function id(prefix) {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

module.exports = {
  REPO, BRANCH, TRACKS_PATH, ADMIN_LOGIN,
  readTracks, publicTrack, gh, writeTracks, driveId,
  seal, unseal, parseCookies, setCookie, session, id,
};
