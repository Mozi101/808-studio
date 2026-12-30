// Diagnostics: which settings the running deployment can see. Names only, never values.
module.exports = function handler(req, res) {
  const has = (k) => Boolean(process.env[k] && String(process.env[k]).trim());
  res.status(200).json({
    client_id: has('GITHUB_CLIENT_ID'),
    session_secret: has('SESSION_SECRET'),
    admin_login: (process.env.ADMIN_GITHUB_LOGIN || 'Mozi101'),
    repo: process.env.GITHUB_REPO || 'Mozi101/808-studio',
    branch: process.env.GITHUB_BRANCH || 'main',
    drive_api_key: has('DRIVE_API_KEY'),
    env_keys: Object.keys(process.env).filter((k) => /GITHUB|SESSION|ADMIN|DRIVE/.test(k)).sort(),
    node: process.version,
  });
};
