const { Readable } = require('stream');
const { readTracks } = require('../_lib');

// Streams a catalogue item from its source and hands it back as if it lived
// on this site: same origin, same path, no third-party URL reaches the player.
//
// Every response is bounded to CHUNK bytes. A media element asking for
// "bytes=140000000-" on a 252 MB file would otherwise hold one serverless
// invocation open for the whole download and get cut at the function limit,
// which is what made playback stop and seeks break. A bounded 206 with an
// honest Content-Range lets the element pull the next slice when it needs it.

const CHUNK = Math.min(48, Math.max(4, Number(process.env.MEDIA_CHUNK_MB) || 16)) * 1024 * 1024;
const metas = new Map(); // drive id -> { size, type, at }

// The catalogue lives in git, so every media request would otherwise hit the
// GitHub API. A burst of range requests on a cold instance made that fail and
// answered 404 mid-playback, which the player shows as a broken file. Keep the
// id -> track map for ten minutes and never lose a good copy.
let trackMap = { at: 0, map: new Map() };

async function trackFor(slug) {
  const now = Date.now();
  if (trackMap.map.has(slug) && now - trackMap.at < 600e3) return trackMap.map.get(slug);
  for (let attempt = 0; attempt < 2; attempt++) {
    let data = null;
    try { data = await readTracks(attempt > 0); } catch (e) { data = null; }
    const list = ((data && data.tracks) || []).filter((t) => t && t.id && t.drive);
    if (list.length) {
      trackMap = { at: Date.now(), map: new Map(list.map((t) => [t.id, t])) };
      if (trackMap.map.has(slug)) return trackMap.map.get(slug);
    }
  }
  return trackMap.map.get(slug) || null;
}

function parseRange(header, total) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(header || '').trim());
  if (!m) return null;
  let start, end;
  if (m[1] === '') {
    const n = parseInt(m[2], 10);
    if (!isFinite(n) || n <= 0) return 'bad';
    start = Math.max(0, total - n);
    end = total - 1;
  } else {
    start = parseInt(m[1], 10);
    end = m[2] === '' ? total - 1 : parseInt(m[2], 10);
  }
  if (!isFinite(start) || !isFinite(end) || start < 0) return 'bad';
  if (start >= total) return 'unsatisfiable';
  end = Math.min(end, total - 1);
  if (end < start) end = start;
  return { start, end };
}

function upstreams(id) {
  const list = [];
  if (process.env.DRIVE_API_KEY) {
    list.push(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media&key=${encodeURIComponent(process.env.DRIVE_API_KEY)}&supportsAllDrives=true`);
  }
  list.push(`https://drive.usercontent.google.com/download?id=${encodeURIComponent(id)}&export=download&confirm=t`);
  return list;
}

async function openUpstream(id, rangeHeader, tries) {
  const headers = { 'User-Agent': 'Mozilla/5.0 (compatible; 808studio/1.0)' };
  if (rangeHeader) headers.Range = rangeHeader;
  for (let round = 0; round < (tries || 1); round++) {
  for (const url of upstreams(id)) {
    let r;
    try {
      r = await fetch(url, { headers, redirect: 'follow', method: 'GET' });
    } catch (e) {
      continue;
    }
    const ct = (r.headers.get('content-type') || '').toLowerCase();
    const ok = r.status === 200 || r.status === 206;
    if (!ok || ct.startsWith('text/html')) {
      try { await r.body?.cancel(); } catch (e) {}
      continue;
    }
    return r;
  }
  }
  return null;
}

async function metaOf(id, kind) {
  const hit = metas.get(id);
  if (hit && Date.now() - hit.at < 3600e3) return hit;
  const r = await openUpstream(id, 'bytes=0-0');
  if (!r) return null;
  const type = (r.headers.get('content-type') || '').toLowerCase();
  try { await r.body?.cancel(); } catch (e) {}
  const cr = r.headers.get('content-range') || '';
  const m = /\/(\d+)\s*$/.exec(cr);
  let size = m ? parseInt(m[1], 10) : parseInt(r.headers.get('content-length') || '0', 10);
  if (!isFinite(size) || size <= 0) size = 0;
  if (!size) return null;
  // Google reports the real file type; only fall back when it says nothing useful.
  let clean = type && !/^(application\/octet-stream|binary\/octet-stream|text\/plain)$/.test(type) ? type : '';
  if (!clean) clean = kind === 'video' ? 'video/mp4' : 'audio/mpeg';
  const meta = { size, type: clean, at: Date.now() };
  metas.set(id, meta);
  return meta;
}

module.exports = async function handler(req, res) {
  const slug = String((req.query && req.query.slug) || '').trim();
  if (!slug) return res.status(404).end();

  const track = await trackFor(slug);
  if (!track) return res.status(404).json({ error: 'not_found' });

  const id = track.drive;
  const meta = await metaOf(id, track.kind);
  if (!meta) return res.status(502).json({ error: 'media_unavailable' });
  const total = meta.size;

  const etag = `"808-${id}-${total}"`;
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('ETag', etag);
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');

  let span = parseRange(req.headers.range, total);
  if (span === 'unsatisfiable') {
    res.setHeader('Content-Range', `bytes */${total}`);
    return res.status(416).end();
  }
  if (!span) span = { start: 0, end: total - 1 };
  const end = Math.min(span.end, span.start + CHUNK - 1);

  res.statusCode = 206;
  res.setHeader('Content-Range', `bytes ${span.start}-${end}/${total}`);
  res.setHeader('Content-Length', String(end - span.start + 1));
  res.setHeader('Content-Type', meta.type);

  if (req.method === 'HEAD') return res.end();

  const upstream = await openUpstream(id, `bytes=${span.start}-${end}`, 2);
  if (!upstream) return res.status(502).json({ error: 'media_unavailable' });

  const body = Readable.fromWeb(upstream.body);
  body.on('error', () => { try { res.destroy(); } catch (e) {} });
  body.pipe(res);
};
