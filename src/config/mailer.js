const nodemailer = require('nodemailer');

let transportadorCache = null;

function getTransportador() {
  if (transportadorCache) {
    return transportadorCache;
  }

  const host = process.env.SMTP_HOST;
  const porta = Number(process.env.SMTP_PORT || 465);
  const usuario = process.env.SMTP_USER;
  const senha = process.env.SMTP_PASS;

  if (!host || !usuario || !senha) {
    return null;
  }

  transportadorCache = nodemailer.createTransport({
    host,
    port: porta,
    secure: porta === 465,
    auth: { user: usuario, pass: senha },
  });

  return transportadorCache;
}

async function enviarEmail({ para, assunto, html, texto }) {
  const transportador = getTransportador();

  if (!transportador) {
    throw new Error(
      'SMTP não configurado (faltam SMTP_HOST, SMTP_USER ou SMTP_PASS nas variáveis de ambiente).'
    );
  }

  const remetente =
    process.env.SMTP_FROM || `CFTV Mapeamento <${process.env.SMTP_USER}>`;

  await transportador.sendMail({
    from: remetente,
    to: para,
    subject: assunto,
    html,
    text: texto,
  });
}

module.exports = { enviarEmail };
