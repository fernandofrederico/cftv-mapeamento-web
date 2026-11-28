const fecharAnexo = document.getElementById('fechar-anexo');
fecharAnexo.addEventListener('click', (evento) => {
  if (evento.ctrlKey || evento.metaKey || evento.shiftKey || evento.altKey) return;
  const origem = document.referrer && new URL(document.referrer);
  if (!origem || origem.origin !== location.origin || origem.pathname !== fecharAnexo.pathname) return;
  evento.preventDefault();
  window.close();
  setTimeout(() => location.replace(fecharAnexo.href), 150);
});
