const { readTracks, publicTrack } = require('./_lib');

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'method_not_allowed' });
    return;
  }
  try {
    const data = await readTracks(false);
    const tracks = (data.tracks || []).map(publicTrack);
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=30, stale-while-revalidate=120');
    res.status(200).json({ tracks });
  } catch (e) {
    res.status(500).json({ error: 'tracks_unavailable' });
  }
};
