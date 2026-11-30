function getSessionSecret(env = process.env) {
  const secret = String(env.SESSION_SECRET || '');
  if (env.NODE_ENV === 'production') {
    if (Buffer.byteLength(secret, 'utf8') < 32 || new Set(secret).size < 12 ||
        /^(troque-por-|chave-apenas-|change[-_ ]?me|password|secret)/i.test(secret)) {
      throw new Error('SESSION_SECRET de produção deve ser aleatório e ter pelo menos 32 bytes.');
    }
    return secret;
  }
  return secret || 'chave-apenas-para-desenvolvimento-local';
}
module.exports = { getSessionSecret };
