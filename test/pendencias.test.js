const test=require('node:test'), assert=require('node:assert/strict');
const {criarToken,hashToken,linkRedefinicao,escaparHtml}=require('../src/security/password-reset');
const {getSessionSecret}=require('../src/security/session-secret');
const {analisarCadastros}=require('../scripts/auditar-cadastros');
const {backup,opcaoMySQL}=require('../scripts/backup-banco');
const {requireAuth,requireAdmin,requireGuest}=require('../src/middlewares/auth');
const fs=require('node:fs/promises'), os=require('node:os'), path=require('node:path');
test('token único, hash e formatos inválidos',()=>{
  const t=criarToken();assert.match(t,/^[a-f0-9]{64}$/);assert.notEqual(t,criarToken());
  assert.match(hashToken(t),/^sha256:[a-f0-9]{64}$/);assert.notEqual(t,hashToken(t));assert.equal(hashToken(hashToken(t)),null);assert.equal(hashToken('x'),null);
});
test('recuperação usa origem confiável e HTTPS',()=>{
  const t=criarToken();
  assert.equal(linkRedefinicao(t,{NODE_ENV:'production',APP_BASE_URL:'https://exemplo.test'}),'https://exemplo.test/redefinir-senha/'+t);
  assert.throws(()=>linkRedefinicao(t,{NODE_ENV:'production',APP_BASE_URL:'http://exemplo.test'}));
  assert.throws(()=>linkRedefinicao(t,{APP_BASE_URL:'https://user:pass@exemplo.test'}));
  assert.throws(()=>linkRedefinicao(t,{APP_BASE_URL:'https://exemplo.test/path'}));
  assert.equal(escaparHtml('<b>&"'),'&lt;b&gt;&amp;&quot;');
});
test('produção rejeita segredo fraco ou padrão',()=>{
  for(const s of ['', 'chave-apenas-para-desenvolvimento-local','x'.repeat(64),'troque-por-uma-chave-longa-e-aleatoria']) assert.throws(()=>getSessionSecret({NODE_ENV:'production',SESSION_SECRET:s}));
  const s=require('node:crypto').randomBytes(32).toString('hex');
  assert.equal(getSessionSecret({NODE_ENV:'production',SESSION_SECRET:s}),s);
});
test('usuário comum não tem permissão administrativa',()=>{
  function resultado(m,usuario){let r;const res={locals:{},redirect:x=>{r=x;},status:n=>({send:()=>{r=n;}})};m({session:{usuario}},res,()=>{r='next';});return r;}
  assert.equal(resultado(requireAdmin,null),'/login');assert.equal(resultado(requireAdmin,{perfil:'usuario'}),403);assert.equal(resultado(requireAdmin,{perfil:'administrador'}),'next');
  assert.equal(resultado(requireAuth,{perfil:'usuario'}),'next');assert.equal(resultado(requireGuest,{perfil:'usuario'}),'/dashboard');
});
test('auditoria identifica divergências sem alterar os dados',()=>{
  const caixas=[{id:1,switch_ip:'192.0.2.1',switch_portas:4}];
  const cameras=[{id:1,caixa_id:1,porta:1,numero:'A1',ip:'192.0.2.1'},{id:2,caixa_id:1,porta:1,numero:'a1',ip:'192.0.2.2'},{id:3,caixa_id:1,porta:5,numero:'',ip:'erro'},{id:4,caixa_id:99,porta:1,numero:'B',ip:''}];
  const antes=JSON.stringify({caixas,cameras}),p=analisarCadastros(cameras,caixas).problemas;
  assert.equal(JSON.stringify({caixas,cameras}),antes);assert.deepEqual(p.camera_sem_caixa,[4]);assert.deepEqual(p.porta_fora_capacidade,[3]);assert.deepEqual(p.camera_sem_numero,[3]);assert.deepEqual(p.camera_ip_invalido,[3]);assert.deepEqual(p.camera_sem_ip,[4]);assert.deepEqual(p.ip_duplicado,[['switch:1','camera:1']]);assert.deepEqual(p.numero_duplicado,[[1,2]]);assert.deepEqual(p.porta_duplicada,[[1,2]]);
});
test('backup simulado protegido e sem arquivos parciais em falha',async()=>{
  assert.equal(opcaoMySQL('a"b\\c'),'"a\\"b\\\\c"');assert.throws(()=>opcaoMySQL('a\nb'));
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'cftv-backup-test-'));
  try{
    const c={host:'localhost',user:'teste',password:'ficticio',database:'teste',port:3306},bin=path.join(dir,'dump');
    await fs.writeFile(bin,'#!/bin/sh\nprintf "SELECT 1;\\n"\n',{mode:0o700});
    const f=await backup(c,dir,bin);
    assert.equal(require('node:zlib').gunzipSync(await fs.readFile(f)).toString(),'SELECT 1;\n');assert.equal((await fs.stat(f)).mode&0o777,0o600);
    await fs.writeFile(bin,'#!/bin/sh\nprintf "parcial"\nexit 1\n',{mode:0o700});
    await assert.rejects(backup(c,dir,bin));assert.ok(!(await fs.readdir(dir)).some(n=>n.endsWith('.part')));
  } finally {await fs.rm(dir,{recursive:true,force:true});}
});
