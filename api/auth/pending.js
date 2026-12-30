const { parseCookies, unseal } = require('../_lib');

// Tells the desk whether a sign-in is already in progress in this browser,
// so a reload never throws away an approval the owner already gave.
module.exports = function handler(req, res) {
  const cookies = parseCookies(req);
  const p = cookies.d808 ? unseal(cookies.d808) : null;
  if (!p || !p.device) return res.status(200).json({ pending: false });
  const age = p.started ? Math.round((Date.now() - p.started) / 1000) : null;
  res.status(200).json({
    pending: true,
    user_code: p.user_code || null,
    verification_uri: 'https://github.com/login/device',
    interval: p.interval || 5,
    age,
    expired: age != null && age > 870,
  });
};
