const form = document.querySelector('#form-anexo');
if (form) {
  const input = form.elements.anexo;
  const status = form.querySelector('[role=status]');
  input.addEventListener('change', async () => {
    const file = input.files[0];
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
      status.textContent = 'Escolha um arquivo de até 3 MB.';
      input.value = '';
      return;
    }
    const data = new FormData(form);
    input.disabled = true;
    status.textContent = 'Salvando…';
    try {
      const response = await fetch(form.action, { method:'POST', body:data, headers:{ Accept:'application/json' } });
      if (response.status !== 201 || !(await response.json()).salvo) throw new Error();
      status.textContent = 'Arquivo salvo.';
      history.replaceState(null, '', '#anexos');
      location.reload();
    } catch {
      status.textContent = 'Falha ao confirmar o envio. Confira sua conexão e atualize a ficha antes de tentar novamente.';
      input.value = '';
      input.disabled = false;
    }
  });
}

async function mostrarPagina(canvas) {
  let tarefa;
  try {
    const pdfjs = await import('/vendor/pdfjs/pdf.min.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.min.mjs';
    tarefa = pdfjs.getDocument({url:canvas.dataset.pdf, isEvalSupported:false, useSystemFonts:true});
    const pdf = await tarefa.promise;
    const pagina = await pdf.getPage(1);
    const base = pagina.getViewport({scale:1});
    const viewport = pagina.getViewport({scale:Math.min(500/base.width, 300/base.height)});
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await pagina.render({canvasContext:canvas.getContext('2d'), viewport}).promise;
  } catch {
    canvas.replaceWith('Prévia indisponível · Baixar PDF');
  } finally {
    if (tarefa) await tarefa.destroy();
  }
}
const observer = new IntersectionObserver(entries => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    observer.unobserve(entry.target);
    mostrarPagina(entry.target);
  }
});
document.querySelectorAll('canvas[data-pdf]').forEach(canvas => observer.observe(canvas));
