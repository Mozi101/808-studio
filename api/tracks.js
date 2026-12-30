const { readTracks, publicTrack } = require('./_lib');

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'method_not_allowed' });
    return;
  }
  try {
    const fresh = String((req.query && req.query.fresh) || '') === '1';
    const data = await readTracks(fresh);
    const tracks = (data.tracks || []).map(publicTrack);
    res.setHeader('Cache-Control', fresh ? 'no-store' : 'public, max-age=0, s-maxage=30, stale-while-revalidate=120');
    res.status(200).json({ tracks });
  } catch (e) {
    res.status(500).json({ error: 'tracks_unavailable' });
  }
};
