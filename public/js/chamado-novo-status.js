
    function filtrarLista(input, containerId) {
      const termo = input.value.toLowerCase();
      document.querySelectorAll('#' + containerId + ' .item-selecionavel').forEach((item) => {
        item.style.display = item.textContent.toLowerCase().includes(termo) ? '' : 'none';
      });
    }

    function atualizarContadorCameras() {
      const total = document.querySelectorAll('#listaCameras input[type="checkbox"]:checked').length;
      const contador = document.getElementById('contadorCameras');
      contador.textContent = total > 0 ? `${total} câmera(s) selecionada(s)` : '';
    }

    document.getElementById('listaCameras').addEventListener('change', atualizarContadorCameras);

    function atualizarCamposConclusao() {
      const concluido = document.getElementById('ja_concluido').checked;
      document.getElementById('data_conclusao').required = concluido;
      const prevista = document.getElementById('data_prevista');
      prevista.disabled = concluido;
      prevista.closest('.form-group').classList.toggle('hidden', concluido);
      document.getElementById('campoSolucao').classList.toggle('hidden', !concluido);
      document.getElementById('campoDataConclusao').classList.toggle('hidden', !concluido);
      document.getElementById('botaoEnviarChamado').textContent = concluido
        ? 'Registrar manutenção concluída'
        : 'Abrir chamado';
    }
  
    const campoConclusao = document.getElementById('ja_concluido');
    if (campoConclusao) {
      campoConclusao.addEventListener('change', atualizarCamposConclusao);
      atualizarCamposConclusao();
    }
    document.querySelectorAll('[data-lista]').forEach(input =>
      input.addEventListener('input', () => filtrarLista(input, input.dataset.lista))
    );
