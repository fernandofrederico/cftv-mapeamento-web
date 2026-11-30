const test=require('node:test'),assert=require('node:assert/strict');
const {lerNovo,validarNovo,lerAtendimento,validarAtendimento,podeAlterar,correspondeBusca,tipoAnexo,hojeBrasil}=require('../src/services/chamados-fluxo');
const hoje='2026-11-29';
test('usuário comum só abre; dados administrativos forjados não são aceitos',()=>{
 const f=lerNovo({titulo:'Câmera offline',caixa_ids:['1','1','0','-2','x'],ja_concluido:'on',data_conclusao:hoje,solucao:'teste',responsavel_nome:'Admin',data_prevista:hoje},false);
 assert.deepEqual(f.caixaIds,[1]);assert.equal(f.statusInicial,'aberto');assert.equal(f.jaConcluido,false);assert.equal(f.solucao,'');assert.equal(f.dataConclusao,'');assert.equal(f.responsavelNome,'');assert.equal(f.dataPrevista,'');assert.equal(validarNovo(f,hoje),null);
});
test('abertura exige título e equipamento e mantém campos selecionados',()=>{
 assert.ok(validarNovo(lerNovo({titulo:'Problema'},false),hoje));
 assert.ok(validarNovo(lerNovo({equipamento_outro:'Totem'},false),hoje));
 assert.equal(validarNovo(lerNovo({titulo:'Totem',equipamento_outro:'Interfone'},false),hoje),null);
 assert.equal(lerNovo({descricao:'Descrição',camera_ids:['3','4']},false).descricao,'Descrição');
});
test('serviço já concluído exige solução e data real válida',()=>{
 const body={titulo:'Troca',camera_ids:['3'],ja_concluido:'on',solucao:'Substituição testada',data_conclusao:hoje};
 assert.equal(validarNovo(lerNovo(body,true),hoje),null);
 assert.ok(validarNovo(lerNovo({...body,solucao:''},true),hoje));
 assert.ok(validarNovo(lerNovo({...body,data_conclusao:'2026-11-30'},true),hoje));
 assert.ok(validarNovo(lerNovo({...body,data_conclusao:'2026-02-30'},true),hoje));
});
test('conclusão, cancelamento, estados finais e data prevista',()=>{
 assert.equal(validarAtendimento(lerAtendimento({status:'em_andamento',data_prevista:'2026-12-01'}),hoje),null);
 assert.ok(validarAtendimento(lerAtendimento({status:'resolvido',data_conclusao:hoje}),hoje));
 assert.equal(validarAtendimento(lerAtendimento({status:'resolvido',data_conclusao:hoje,solucao:'Reparo testado'}),hoje),null);
 assert.ok(validarAtendimento(lerAtendimento({status:'cancelado'}),hoje));
 assert.equal(validarAtendimento(lerAtendimento({status:'cancelado',motivo:'Duplicado'}),hoje),null);
 assert.ok(validarAtendimento(lerAtendimento({status:'__proto__'}),hoje));
 assert.equal(podeAlterar('resolvido'),false);assert.equal(podeAlterar('cancelado'),false);assert.equal(podeAlterar('aberto'),true);
});
test('busca por número, acentos, equipamento e responsável',()=>{
 const c={id:42,titulo:'Câmera sem imagem',responsavel_nome:'João'},e=[{label:'Caixa 17 · Portaria'}];
 for(const q of ['#42','camera','portaria','joao','camera caixa 17']) assert.equal(correspondeBusca(q,c,e),true);
 assert.equal(correspondeBusca('inexistente',c,e),false);
});
test('anexos são reconhecidos pelo conteúdo',()=>{
 assert.equal(tipoAnexo(Buffer.from('%PDF-1.7')),'application/pdf');assert.equal(tipoAnexo(Buffer.from('89504e470d0a1a0a','hex')),'image/png');assert.equal(tipoAnexo(Buffer.from('ffd8ff','hex')),'image/jpeg');assert.equal(tipoAnexo(Buffer.from('<html>')) ,null);
});
test('data do serviço usa fuso brasileiro',()=>assert.equal(hojeBrasil(new Date('2026-11-30T01:30:00Z')),'2026-11-29'));
