const { seal, setCookie } = require('../_lib');

// Starts a GitHub device-flow sign-in: the dashboard shows a short code,
// the owner approves it on github.com, and the token never leaves the server.
module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method_not_allowed' });

  const clientId = process.env.GITHUB_CLIENT_ID;
  if (!clientId) return res.status(500).json({ error: 'missing_client_id' });

  const r = await fetch('https://github.com/login/device/code', {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ client_id: clientId, scope: 'repo read:user' }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.device_code) {
    return res.status(502).json({ error: 'github_unavailable' });
  }

  setCookie(res, 'd808', seal({
    device: d.device_code,
    user_code: d.user_code,
    interval: d.interval || 5,
    started: Date.now(),
  }), { maxAge: 900 });
  console.log('[auth] start', { ok: true });
  res.status(200).json({
    user_code: d.user_code,
    verification_uri: d.verification_uri || 'https://github.com/login/device',
    interval: d.interval || 5,
    expires_in: d.expires_in || 900,
  });
};
