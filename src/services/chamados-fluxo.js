const STATUS = ['aberto','em_andamento','resolvido','cancelado'];
const PRIORIDADES = ['baixa','media','alta','urgente'];
const texto = v => typeof v === 'string' ? v.trim() : '';
const ids = v => [...new Set([].concat(v || []).map(x => typeof x === 'string' && /^\d+$/.test(x) ? Number(x) : x).filter(x => Number.isSafeInteger(x) && x > 0))];
function dataValida(v) {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(v + 'T12:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0,10) === v;
}
function hojeBrasil(agora = new Date()) {
  const partes = new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(agora);
  const p=Object.fromEntries(partes.map(x=>[x.type,x.value]));
  return p.year+'-'+p.month+'-'+p.day;
}
function lerNovo(body = {}, administrador = false) {
  const jaConcluido = administrador && body.ja_concluido === 'on';
  return {
    tipo: body.tipo === 'preventiva' ? 'preventiva' : 'conserto',
    titulo: texto(body.titulo), descricao: texto(body.descricao),
    prioridade: PRIORIDADES.includes(body.prioridade) ? body.prioridade : 'media',
    caixaIds: ids(body.caixa_ids), cameraIds: ids(body.camera_ids),
    equipamentoOutro: texto(body.equipamento_outro),
    responsavelNome: administrador ? texto(body.responsavel_nome) : '',
    dataPrevista: administrador && !jaConcluido ? texto(body.data_prevista) : '',
    jaConcluido, solucao: jaConcluido ? texto(body.solucao) : '',
    dataConclusao: jaConcluido ? texto(body.data_conclusao) : '',
    statusInicial: jaConcluido ? 'resolvido' : 'aberto'
  };
}
function validarNovo(f, hoje = hojeBrasil()) {
  if (!f.titulo || f.titulo.length > 255) return 'Informe um título de até 255 caracteres.';
  if (!f.caixaIds.length && !f.cameraIds.length && !f.equipamentoOutro) return 'Selecione pelo menos um equipamento ou informe outro.';
  if (f.equipamentoOutro.length > 255 || f.responsavelNome.length > 255 || f.descricao.length > 10000 || f.solucao.length > 10000) return 'Confira o tamanho dos campos preenchidos.';
  if (f.dataPrevista && !dataValida(f.dataPrevista)) return 'Informe uma data prevista válida.';
  if (f.jaConcluido) return validarAtendimento({status:'resolvido',data:f.dataConclusao,solucao:f.solucao},hoje);
  return null;
}
function lerAtendimento(body={}) {
  return {status:texto(body.status),data:texto(body.data_conclusao),solucao:texto(body.solucao),motivo:texto(body.motivo),responsavel:texto(body.responsavel_nome),prevista:texto(body.data_prevista)};
}
function validarAtendimento(f, hoje = hojeBrasil()) {
  if (!STATUS.includes(f.status)) return 'Situação inválida.';
  if ((f.responsavel||'').length>255 || (f.solucao||'').length>10000 || (f.motivo||'').length>10000) return 'Confira o tamanho dos campos preenchidos.';
  if (f.prevista && !dataValida(f.prevista)) return 'Informe uma data prevista válida.';
  if (f.status==='resolvido' && (!dataValida(f.data)||f.data>hoje)) return 'Informe a data real do serviço, sem usar uma data futura.';
  if (f.status==='resolvido' && !f.solucao) return 'Descreva o serviço realizado antes de concluir.';
  if (f.status==='cancelado' && !f.motivo) return 'Informe o motivo do cancelamento.';
  return null;
}
function podeAlterar(status) { return status === 'aberto' || status === 'em_andamento'; }
function normalizarBusca(v) { return texto(String(v??'')).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase(); }
function correspondeBusca(termo, chamado, equipamentos=[]) {
  const q=normalizarBusca(termo).replace(/^#/,'');
  if(!q) return true;
  const campos=[chamado.id,chamado.titulo,chamado.equipamento_outro,chamado.aberto_por_nome,chamado.responsavel_nome,...equipamentos.map(e=>e.label)];
  return q.split(/\s+/).every(p=>campos.some(c=>normalizarBusca(c).includes(p)));
}
function tipoAnexo(dados) {
  if(!Buffer.isBuffer(dados)) return null;
  if(dados.subarray(0,5).toString()==='%PDF-') return 'application/pdf';
  if(dados.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))) return 'image/png';
  if(dados.subarray(0,3).equals(Buffer.from('ffd8ff','hex'))) return 'image/jpeg';
  return null;
}
module.exports={lerNovo,validarNovo,lerAtendimento,validarAtendimento,podeAlterar,correspondeBusca,tipoAnexo,hojeBrasil,dataValida,STATUS,PRIORIDADES};
