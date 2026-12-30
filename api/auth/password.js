const crypto = require('crypto');
const { setCookie, seal } = require('../_lib');

// Password sign-in for the studio desk. The password itself is never stored:
// only a scrypt hash of it, kept in the deployment's environment.
function check(password) {
  const stored = process.env.ADMIN_PASSWORD_HASH || '';
  if (!stored || !password) return false;
  const [saltHex, hashHex] = stored.split(':');
  if (!saltHex || !hashHex) return false;
  const hash = crypto.scryptSync(String(password), Buffer.from(saltHex, 'hex'), 32);
  const a = Buffer.from(hashHex, 'hex');
  if (a.length !== hash.length) return false;
  return crypto.timingSafeEqual(a, hash);
}

const hits = new Map();

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method_not_allowed' });

  const ip = (req.headers['x-forwarded-for'] || 'x').split(',')[0].trim();
  const now = Date.now();
  const rec = hits.get(ip) || { n: 0, t: now };
  if (now - rec.t > 10 * 60 * 1000) { rec.n = 0; rec.t = now; }
  if (rec.n >= 12) return res.status(429).json({ error: 'too_many_attempts' });

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = null; } }
  const password = body && body.password;

  if (!check(password)) {
    rec.n += 1;
    hits.set(ip, rec);
    await new Promise((r) => setTimeout(r, 400));
    return res.status(401).json({ error: 'wrong_password' });
  }

  hits.delete(ip);
  setCookie(res, 's808', seal({ login: 'owner', mode: 'password', at: Date.now() }), {
    maxAge: 60 * 60 * 24 * 30,
  });
  res.status(200).json({ ok: true });
};
