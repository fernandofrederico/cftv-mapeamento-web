const fecharAnexo = document.getElementById('fechar-anexo');
fecharAnexo.addEventListener('click', (evento) => {
  if (evento.ctrlKey || evento.metaKey || evento.shiftKey || evento.altKey) return;
  if (window.history.length > 1) return;
  evento.preventDefault();
  window.close();
  setTimeout(() => location.replace(fecharAnexo.href), 150);
});
