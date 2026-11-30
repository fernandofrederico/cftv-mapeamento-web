const { isIP } = require('node:net');
function analisarCadastros(cameras, caixas) {
  const problemas = {};
  const add = (k, id) => (problemas[k] ??= []).push(id);
  const ips = new Map(), numeros = new Map(), portas = new Map();
  function grupo(m, chave, id) {
    if (!m.has(chave)) m.set(chave, []);
    m.get(chave).push(id);
  }
  function ip(valor, id, tipo) {
    const x = String(valor || '').trim().toLowerCase();
    if (!x) add(tipo + '_sem_ip', id);
    else if (!isIP(x)) add(tipo + '_ip_invalido', id);
    else grupo(ips, x, tipo + ':' + id);
  }
  const porId = new Map(caixas.map(c => [Number(c.id), c]));
  for (const b of caixas) ip(b.switch_ip, b.id, 'switch');
  for (const c of cameras) {
    const b = porId.get(Number(c.caixa_id)), p = Number(c.porta);
    if (!b) add('camera_sem_caixa', c.id);
    if (!Number.isSafeInteger(p) || p < 1 || (b && p > Number(b.switch_portas))) add('porta_fora_capacidade', c.id);
    grupo(portas, c.caixa_id + ':' + p, c.id);
    const n = String(c.numero || '').trim().toLowerCase();
    if (!n) add('camera_sem_numero', c.id); else grupo(numeros, n, c.id);
    ip(c.ip, c.id, 'camera');
  }
  for (const [k, m] of [['ip_duplicado', ips], ['numero_duplicado', numeros], ['porta_duplicada', portas]]) {
    for (const ids of m.values()) if (ids.length > 1) add(k, ids);
  }
  return { totalCaixas: caixas.length, totalCameras: cameras.length, problemas };
}
async function executar() {
  require('dotenv').config({ quiet: true });
  const pool = require('../src/config/database').getDatabasePool();
  let conn;
  try {
    conn = await pool.getConnection();
    await conn.query('START TRANSACTION READ ONLY');
    const [caixas] = await conn.query('SELECT id, switch_ip, switch_portas FROM caixas');
    const [cameras] = await conn.query('SELECT id, caixa_id, porta, numero, ip FROM cameras');
    const r = analisarCadastros(cameras, caixas);
    console.log(JSON.stringify({ totalCaixas:r.totalCaixas,totalCameras:r.totalCameras,
      problemas:Object.fromEntries(Object.entries(r.problemas).map(([k,v])=>[k,v.length])),
      ...(process.argv.includes('--detalhes') ? { ids:r.problemas } : {}) }, null, 2));
  } finally {
    if (conn) { await conn.rollback().catch(()=>{}); conn.release(); }
    await pool.end();
  }
}
if (require.main === module) executar().catch(e=>{console.error('Auditoria não concluída:',e.code || 'verifique a configuração');process.exitCode=1;});
module.exports = { analisarCadastros };
