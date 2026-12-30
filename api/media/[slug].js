const { Readable } = require('stream');
const { readTracks } = require('../_lib');

// Streams a catalogue item from its source and hands it back as if it lived
// on this site: same origin, same path, no third-party URL reaches the player.
module.exports = async function handler(req, res) {
  const slug = String((req.query && req.query.slug) || '').trim();
  if (!slug) return res.status(404).end();

  const data = await readTracks(false);
  const track = (data.tracks || []).find((t) => t.id === slug && t.drive);
  if (!track) return res.status(404).json({ error: 'not_found' });

  const id = track.drive;
  const upstreams = [];
  if (process.env.DRIVE_API_KEY) {
    upstreams.push(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media&key=${encodeURIComponent(process.env.DRIVE_API_KEY)}&supportsAllDrives=true`);
  }
  upstreams.push(`https://drive.usercontent.google.com/download?id=${encodeURIComponent(id)}&export=download&confirm=t`);
  upstreams.push(`https://drive.google.com/uc?export=download&id=${encodeURIComponent(id)}`);

  const headers = { 'User-Agent': 'Mozilla/5.0 (compatible; 808studio/1.0)' };
  if (req.headers.range) headers.Range = req.headers.range;

  let lastStatus = 502;
  for (const url of upstreams) {
    let upstream;
    try {
      upstream = await fetch(url, { headers, redirect: 'follow', method: 'GET' });
    } catch (e) {
      continue;
    }
    const ct = (upstream.headers.get('content-type') || '').toLowerCase();
    const okStatus = upstream.status === 200 || upstream.status === 206;
    if (!okStatus || ct.startsWith('text/html')) {
      // Google's "can't scan this file for viruses" page, or an error page.
      lastStatus = upstream.status === 200 ? 502 : upstream.status;
      try { await upstream.body?.cancel(); } catch (e) {}
      continue;
    }

    res.statusCode = upstream.status;
    const pass = ['content-type', 'content-length', 'content-range', 'last-modified', 'etag'];
    for (const h of pass) {
      const v = upstream.headers.get(h);
      if (v) res.setHeader(h, v);
    }
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400');
    res.setHeader('Content-Disposition', 'inline');

    if (req.method === 'HEAD' || !upstream.body) {
      res.end();
      return;
    }
    const body = Readable.fromWeb(upstream.body);
    body.on('error', () => { try { res.destroy(); } catch (e) {} });
    body.pipe(res);
    return;
  }

  res.status(502).json({ error: 'media_unavailable', status: lastStatus });
};
