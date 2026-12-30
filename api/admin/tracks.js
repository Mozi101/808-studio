const { session, readTracks, writeTracks, driveId, id } = require('../_lib');

const TYPES = ['beat', 'record', 'video'];

function clean(t, existing) {
  const title = String(t.title || '').trim().slice(0, 120);
  const type = TYPES.includes(t.type) ? t.type : 'beat';
  const year = String(t.year || '').trim().slice(0, 4);
  const kind = t.kind === 'video' || type === 'video' ? 'video' : 'audio';
  const drive = t.drive ? String(t.drive).trim() : driveId(t.driveUrl);
  return {
    id: existing || t.id || id('t'),
    title,
    type,
    year,
    kind,
    drive,
  };
}

module.exports = async function handler(req, res) {
  const s = session(req);
  if (!s) return res.status(401).json({ error: 'not_signed_in' });
  const token = s.token || process.env.GITHUB_TOKEN;

  if (req.method === 'GET') {
    const data = await readTracks(true);
    return res.status(200).json({ tracks: data.tracks || [] });
  }

  if (req.method === 'PUT' || req.method === 'POST') {
    let body = req.body;
    if (typeof body === 'string') {
      try { body = JSON.parse(body); } catch (e) { body = null; }
    }
    const incoming = body && Array.isArray(body.tracks) ? body.tracks : null;
    if (!incoming) return res.status(400).json({ error: 'bad_body' });
    if (incoming.length > 200) return res.status(400).json({ error: 'too_many' });

    const out = [];
    for (const t of incoming) {
      const row = clean(t, t.id);
      if (!row.title) return res.status(400).json({ error: 'title_required' });
      if (!row.drive) return res.status(400).json({ error: 'drive_link_invalid', title: row.title });
      out.push(row);
    }

    try {
      await writeTracks(out, token, `Catalogue: ${out.length} item${out.length === 1 ? '' : 's'}`);
    } catch (e) {
      return res.status(e.status === 401 || e.status === 403 ? 403 : 502).json({ error: 'github_write_failed', message: e.message });
    }
    return res.status(200).json({ ok: true, tracks: out });
  }

  res.status(405).json({ error: 'method_not_allowed' });
};
