(() => {
  const $ = id => document.getElementById(id);
  const form = $('formNovoChamado');
  const normal = s => String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  if (form) {
    const selecionados = () => Array.from(form.querySelectorAll('.ux-picker input:checked'));
    function atualizar() {
      const items=selecionados(), caixas=items.filter(x=>x.name==='caixa_ids').length, cameras=items.length-caixas;
      $('contadorEquipamentos').textContent=caixas+' caixa(s) · '+cameras+' câmera(s)';
      const outro=$('equipamento_outro').value.trim();
      const nomes=items.slice(0,4).map(x=>x.closest('label').textContent.trim());
      if(items.length>4)nomes.push('e mais '+(items.length-4));
      if(outro)nomes.push(outro);
      $('resumoSelecao').textContent=nomes.length?nomes.join(' · '):'Nenhum equipamento selecionado.';
      if(items.length||outro)$('erroEquipamentos').hidden=true;
      document.querySelectorAll('[data-total]').forEach(el=>{
        const box=$(el.dataset.total);
        el.textContent=box.querySelectorAll('[data-item]:not([hidden])').length+' visíveis';
      });
    }
    form.querySelectorAll('[data-lista]').forEach(input=>input.addEventListener('input',()=>{
      const box=$(input.dataset.lista), termo=normal(input.value); let count=0;
      box.querySelectorAll('[data-item]').forEach(item=>{item.hidden=!normal(item.textContent).includes(termo);if(!item.hidden)count++;});
      box.querySelector('[data-sem-resultados]').hidden=count>0;
      atualizar();
    }));
    form.querySelectorAll('[data-marcar]').forEach(btn=>btn.addEventListener('click',()=>{
      $(btn.dataset.marcar).querySelectorAll('[data-item]:not([hidden]) input').forEach(cb=>{cb.checked=true;});atualizar();
    }));
    $('limparEquipamentos').addEventListener('click',()=>{selecionados().forEach(cb=>{cb.checked=false;});atualizar();});
    form.addEventListener('change',atualizar);
    $('equipamento_outro').addEventListener('input',atualizar);
    const modo=$('ja_concluido');
    if(modo){
      const ajustar=()=>{
        const sim=modo.checked;$('camposConclusao').hidden=!sim;$('campoPrevista').hidden=sim;
        for(const id of ['solucao','data_conclusao']){$(id).required=sim;$(id).disabled=!sim;}
        $('data_prevista').disabled=sim;
        $('botaoEnviarChamado').textContent=sim?'Registrar serviço concluído':'Abrir chamado';
      };
      modo.addEventListener('change',ajustar);ajustar();
    }
    const anexo=$('anexo'), lista=$('arquivosEscolhidos'), erro=$('erroArquivos');
    const verificarArquivos=()=>{
      const arquivos=Array.from(anexo.files||[]);
      const invalidos=arquivos.length>5||arquivos.some(f=>f.size>3*1024*1024||f.size===0||!/\.(jpe?g|png|pdf)$/i.test(f.name));
      erro.hidden=!invalidos;erro.textContent=invalidos?'Selecione até 5 arquivos JPG, PNG ou PDF de até 3 MB.':'';
      lista.replaceChildren();
      arquivos.forEach(f=>{const item=document.createElement('div');item.textContent=f.name+' · '+(f.size/1024).toFixed(0)+' KB';lista.append(item);});
      if(arquivos.length){
        const botao=document.createElement('button');botao.type='button';botao.className='btn secondary';botao.textContent='Remover arquivos';botao.addEventListener('click',()=>{anexo.value='';verificarArquivos();});lista.append(botao);
      }
      return !invalidos;
    };
    anexo.addEventListener('change',verificarArquivos);
    form.addEventListener('submit',e=>{
      if(!selecionados().length&&!$('equipamento_outro').value.trim()){
        e.preventDefault();$('erroEquipamentos').hidden=false;$('equipamentos').scrollIntoView({block:'center'});$('equipamento_outro').focus();return;
      }
      if(!verificarArquivos()){e.preventDefault();anexo.focus();}
    });
    atualizar();
  }
  document.querySelectorAll('form[data-prevent-double]').forEach(f=>{
    f.addEventListener('submit',e=>{
      if(e.defaultPrevented)return;
      if(f.dataset.enviando==='1'){e.preventDefault();return;}
      if(f.dataset.confirm&&!window.confirm(f.dataset.confirm)){e.preventDefault();return;}
      f.dataset.enviando='1';
      const b=f.querySelector('button[type=submit]');
      if(b){b.dataset.original=b.textContent;b.textContent='Salvando…';b.disabled=true;}
    });
  });
  window.addEventListener('pageshow',()=>{
    document.querySelectorAll('form[data-prevent-double]').forEach(f=>{
      delete f.dataset.enviando;
      const b=f.querySelector('button[type=submit]');if(b&&b.dataset.original){b.textContent=b.dataset.original;b.disabled=false;}
    });
  });
})();
