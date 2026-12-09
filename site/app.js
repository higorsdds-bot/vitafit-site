// Vitafit — comportamento do site (galeria de fotos e promoção com data de validade).
// O conteúdo já vem pronto no HTML; este arquivo só cuida dos detalhes.
(function () {
  'use strict';
  var doc = document;
  var grupo = [];
  var indice = 0;

  function hoje() {
    var d = new Date();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var dia = String(d.getDate()).padStart(2, '0');
    return d.getFullYear() + '-' + m + '-' + dia;
  }

  // Esconde a promoção depois da data de validade, mesmo que o site não seja publicado de novo.
  function verificarPromocao() {
    var promo = doc.querySelector('.promo[data-validade]');
    if (promo && promo.getAttribute('data-validade') < hoje()) promo.hidden = true;
  }

  function galeria() {
    return doc.getElementById('galeria');
  }

  function mostrar() {
    var g = galeria();
    var botao = grupo[indice];
    if (!g || !botao) return;
    var img = g.querySelector('.galeria-img');
    img.src = botao.getAttribute('data-src');
    img.alt = botao.getAttribute('data-alt') || '';
    g.classList.toggle('varias', grupo.length > 1);
  }

  function passar(delta) {
    if (grupo.length < 2) return;
    indice = (indice + delta + grupo.length) % grupo.length;
    mostrar();
  }

  doc.addEventListener('click', function (e) {
    var alvo = e.target.closest('[data-galeria]');
    var g = galeria();
    if (alvo && g && typeof g.showModal === 'function') {
      var nome = alvo.getAttribute('data-galeria');
      grupo = Array.prototype.filter.call(doc.querySelectorAll('[data-galeria]'), function (b) {
        return b.getAttribute('data-galeria') === nome;
      });
      indice = Math.max(0, grupo.indexOf(alvo));
      mostrar();
      g.showModal();
      return;
    }
    if (!g || !g.open) return;
    if (e.target.closest('.galeria-fechar') || e.target === g) g.close();
    else if (e.target.closest('.galeria-anterior')) passar(-1);
    else if (e.target.closest('.galeria-proxima')) passar(1);
  });

  doc.addEventListener('keydown', function (e) {
    var g = galeria();
    if (!g || !g.open) return;
    if (e.key === 'ArrowLeft') passar(-1);
    if (e.key === 'ArrowRight') passar(1);
  });

  // O painel avisa quando troca o conteúdo da prévia.
  doc.addEventListener('conteudo-atualizado', verificarPromocao);

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', verificarPromocao);
  else verificarPromocao();
})();
