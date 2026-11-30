const fs = require('node:fs/promises');
const {createWriteStream}=require('node:fs');
const {spawn}=require('node:child_process');
const {pipeline}=require('node:stream/promises');
const {createGzip}=require('node:zlib');
const path=require('node:path'), os=require('node:os');
function opcaoMySQL(v) {
  const s=String(v);
  if (/[\r\n\0]/.test(s)) throw new Error('Configuração MySQL inválida.');
  return '"' + s.replace(/\\/g,'\\\\').replace(/"/g,'\\"') + '"';
}
async function backup(c,destino,bin='mysqldump') {
  if (!destino || !path.isAbsolute(destino)) throw new Error('Defina BACKUP_DIR como caminho absoluto privado.');
  if (!c.host || !c.user || !c.password || !/^[a-zA-Z0-9_$][a-zA-Z0-9_$-]*$/.test(c.database||'') || !Number.isInteger(c.port) || c.port<1 || c.port>65535) throw new Error('Configuração MySQL inválida.');
  const raiz=await fs.realpath(path.join(__dirname,'..'));
  const alvo=path.resolve(destino);
  const interno=p=>p===raiz || p.startsWith(raiz+path.sep);
  if(interno(alvo)) throw new Error('Destino dentro do projeto.');
  await fs.mkdir(alvo,{recursive:true,mode:0o700});
  const pasta=await fs.realpath(alvo);
  if(interno(pasta) || ((await fs.stat(pasta)).mode & 0o077)) throw new Error('Destino deve estar fora do projeto com permissão 0700.');
  const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'cftv-dump-'));
  const ini=path.join(tmp,'mysql.cnf');
  const nome='cftv-'+new Date().toISOString().replace(/[:.]/g,'-')+'-'+require('node:crypto').randomBytes(4).toString('hex')+'.sql.gz';
  const parcial=path.join(pasta,nome+'.part'), final=path.join(pasta,nome);
  let filho;
  try {
    await fs.writeFile(ini,'[client]\nhost='+opcaoMySQL(c.host)+'\nport='+c.port+'\nuser='+opcaoMySQL(c.user)+'\npassword='+opcaoMySQL(c.password)+'\n',{mode:0o600,flag:'wx'});
    filho=spawn(bin,['--defaults-extra-file='+ini,'--single-transaction','--quick','--skip-lock-tables','--no-tablespaces','--hex-blob',c.database],{env:{PATH:process.env.PATH||'/usr/bin:/bin',LANG:'C'},stdio:['ignore','pipe','ignore']});
    const saida=new Promise((resolve,reject)=>{filho.once('error',reject);filho.once('close',code=>code===0?resolve():reject(new Error('mysqldump terminou com código '+code)));});
    await Promise.all([saida,pipeline(filho.stdout,createGzip(),createWriteStream(parcial,{flags:'wx',mode:0o600}))]);
    await fs.rename(parcial,final);
    return final;
  } catch(e) {
    if(filho && filho.exitCode===null) filho.kill();
    await fs.rm(parcial,{force:true}).catch(()=>{});
    throw e;
  } finally {await fs.rm(tmp,{recursive:true,force:true});}
}
if(require.main===module){
  require('dotenv').config({quiet:true});
  Promise.resolve().then(()=>backup(require('../src/config/runtime-config').getRuntimeConfig().database,process.env.BACKUP_DIR,process.env.MYSQLDUMP_BIN||'mysqldump'))
    .then(f=>console.log('Backup criado:',path.basename(f)))
    .catch(e=>{console.error('Backup não concluído:',e.code||e.message);process.exitCode=1;});
}
module.exports={backup,opcaoMySQL};
