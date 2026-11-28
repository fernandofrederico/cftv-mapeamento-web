const canvas = document.querySelector('#documento');
const status = document.querySelector('#pagina');
const anterior = document.querySelector('#anterior');
const proxima = document.querySelector('#proxima');
let pdf;
let numero = 1;

async function mostrar(n) {
  anterior.disabled = proxima.disabled = true;
  try {
    const pagina = await pdf.getPage(n);
    const base = pagina.getViewport({scale:1});
    const largura = Math.min(document.documentElement.clientWidth - 24, 1100);
    const scale = Math.min(largura / base.width * Math.min(devicePixelRatio, 2), 3000 / Math.max(base.width, base.height));
    const viewport = pagina.getViewport({scale});
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    canvas.style.width = largura + 'px';
    await pagina.render({canvasContext:canvas.getContext('2d'), viewport}).promise;
    numero = n;
    status.textContent = 'Página ' + n + ' de ' + pdf.numPages;
    anterior.disabled = n === 1;
    proxima.disabled = n === pdf.numPages;
  } catch {
    status.textContent = 'Falha ao abrir a página. Você pode baixar o arquivo acima.';
  }
}
anterior.addEventListener('click', () => mostrar(numero - 1));
proxima.addEventListener('click', () => mostrar(numero + 1));
try {
  const lib = await import('/vendor/pdfjs/pdf.min.mjs');
  lib.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.min.mjs';
  pdf = await lib.getDocument({url:canvas.dataset.url, isEvalSupported:false, useSystemFonts:true}).promise;
  await mostrar(1);
} catch {
  status.textContent = 'Falha ao abrir o PDF. Você pode baixar o arquivo acima.';
}
