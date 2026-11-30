const crypto = require('node:crypto');
function criarToken() { return crypto.randomBytes(32).toString('hex'); }
function hashToken(token) {
  return typeof token === 'string' && /^[a-f0-9]{64}$/.test(token)
    ? 'sha256:' + crypto.createHash('sha256').update(token).digest('hex') : null;
}
function linkRedefinicao(token, env = process.env) {
  if (!hashToken(token)) throw new Error('Token inválido.');
  const prod = env.NODE_ENV === 'production';
  const base = new URL(env.APP_BASE_URL || (prod
    ? 'https://cftvmonterrey.protejaservicos.com.br' : 'http://localhost:' + (env.PORT || 3000)));
  if (!['http:', 'https:'].includes(base.protocol) || (prod && base.protocol !== 'https:') ||
      base.username || base.password || base.search || base.hash || base.pathname !== '/') {
    throw new Error('APP_BASE_URL deve ser a origem da aplicação (HTTPS em produção).');
  }
  return new URL('/redefinir-senha/' + token, base).href;
}
function escaparHtml(texto) {
  const mapa = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return String(texto || '').replace(/[&<>"']/g, c => mapa[c]);
}
module.exports = { criarToken, hashToken, linkRedefinicao, escaparHtml };
