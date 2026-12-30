const { session, setCookie } = require('../_lib');

module.exports = async function handler(req, res) {
  const s = session(req);
  if (req.method === 'DELETE' || (req.query && req.query.logout === '1')) {
    setCookie(res, 's808', '', { maxAge: 0 });
    return res.status(200).json({ signed_in: false });
  }
  if (!s) return res.status(200).json({ signed_in: false });
  res.status(200).json({ signed_in: true, login: s.login });
};
