const { ADMIN_LOGIN, parseCookies, unseal, seal, setCookie } = require('../_lib');

// Polled by the dashboard while the owner approves the code on GitHub.
module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method_not_allowed' });

  const clientId = process.env.GITHUB_CLIENT_ID;
  const cookies = parseCookies(req);
  const pending = cookies.d808 ? unseal(cookies.d808) : null;
  if (!clientId || !pending || !pending.device) {
    return res.status(400).json({ status: 'no_pending_login' });
  }

  const r = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_id: clientId,
      device_code: pending.device,
      grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
    }),
  });
  const d = await r.json().catch(() => ({}));

  if (d.error === 'authorization_pending' || d.error === 'slow_down') {
    console.log('[auth] poll', { status: 'pending' });
    return res.status(200).json({ status: 'pending' });
  }
  if (d.error) {
    console.log('[auth] poll', { status: d.error });
    return res.status(200).json({ status: d.error === 'expired_token' ? 'expired' : 'denied' });
  }
  if (!d.access_token) return res.status(200).json({ status: 'pending' });

  const me = await fetch('https://api.github.com/user', {
    headers: {
      Authorization: `Bearer ${d.access_token}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': '808-studio',
    },
  }).then((x) => x.json()).catch(() => null);

  const login = (me && me.login) || '';
  if (!login || login.toLowerCase() !== ADMIN_LOGIN) {
    console.log('[auth] poll', { status: 'not_owner', login });
    setCookie(res, 'd808', '', { maxAge: 0 });
    return res.status(403).json({ status: 'not_owner', login });
  }

  console.log('[auth] poll', { status: 'ok', login });
  setCookie(res, 's808', seal({ token: d.access_token, login }), { maxAge: 60 * 60 * 24 * 30 });
  setCookie(res, 'd808', '', { maxAge: 0 });
  res.status(200).json({ status: 'ok', login });
};
