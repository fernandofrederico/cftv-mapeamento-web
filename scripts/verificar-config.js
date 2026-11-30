require('dotenv').config({ quiet: true });
const { getRuntimeConfig } = require('../src/config/runtime-config');
const { getSessionSecret } = require('../src/security/session-secret');
const { criarToken, linkRedefinicao } = require('../src/security/password-reset');
try {
  getSessionSecret({...process.env,NODE_ENV:'production'});
  linkRedefinicao(criarToken(), {...process.env,NODE_ENV:'production'});
  const c = getRuntimeConfig();
  const faltam = ['host','user','password','database'].filter(k=>!c.database[k]);
  if (faltam.length) throw new Error('MySQL incompleto: '+faltam.join(', '));
  if (!/^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(c.adminPasswordHash) || !process.env.ADMIN_EMAIL) throw new Error('Configuração do administrador ausente ou inválida.');
  if (['SMTP_HOST','SMTP_USER','SMTP_PASS'].some(k=>!process.env[k])) throw new Error('Configuração SMTP incompleta.');
  console.log('Configuração obrigatória válida; conectividade, envio e restauração precisam de testes no ambiente autorizado.');
} catch (e) { console.error(e.message); process.exitCode=1; }
