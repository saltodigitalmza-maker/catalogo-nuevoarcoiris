
(function () {
  var WHATSAPP = '5492617233108'; // 261 723-3108
  function wire(root) {
    (root || document).querySelectorAll('[data-wa]').forEach(function (a) {
      a.href = 'https://wa.me/' + WHATSAPP + '?text=' + encodeURIComponent(a.getAttribute('data-wa'));
      a.target = '_blank'; a.rel = 'noopener';
    });
  }
  window.saltoWire = wire;
  wire();
  var header = document.querySelector('header.site'), btn = document.getElementById('menuBtn');
  if (btn) btn.addEventListener('click', function () {
    var open = header.classList.toggle('open');
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  });
  // Submenú: también se abre con toque y con teclado
  document.querySelectorAll('.dd > button').forEach(function (b) {
    b.addEventListener('click', function (e) { e.stopPropagation(); var dd = b.parentElement; var o = dd.classList.toggle('open'); b.setAttribute('aria-expanded', o ? 'true' : 'false'); });
  });
  document.addEventListener('click', function () { document.querySelectorAll('.dd.open').forEach(function (d) { d.classList.remove('open'); }); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') document.querySelectorAll('.dd.open').forEach(function (d) { d.classList.remove('open'); }); });
  // Animación de la portada (una sola vez)
  window.saltoPlay = function () {
    var scene = document.getElementById('scene'), count = document.getElementById('phCount');
    if (!scene) return;
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce || !('IntersectionObserver' in window)) return;
    var io = new IntersectionObserver(function (es) {
      if (es[0].isIntersecting) { scene.classList.add('play'); setTimeout(function () { if (count) count.textContent = '1.249'; }, 1600); io.disconnect(); }
    }, { threshold: .4 });
    io.observe(scene);
  };
  window.saltoBars = function () {
    var bars = document.getElementById('bars'); if (!bars) return; var html = '';
    [8,10,12,22,48,52,30,14,12,20,34,56,70,58,26].forEach(function (v) { var q = Math.round(v * .68); html += '<div><span style="height:' + (v - q) + '%;background:var(--sky)"></span><span style="height:' + q + '%;background:var(--steel)"></span></div>'; });
    bars.innerHTML = html;
  };
  saltoPlay(); saltoBars();
  var y = document.getElementById('year'); if (y) y.textContent = new Date().getFullYear();
})();

// Selector Apple Wallet / Google Wallet de las maquetas
document.addEventListener('click', function (e) {
  var b = e.target.closest && e.target.closest('[data-wtab]'); if (!b) return;
  var box = b.closest('.wallet-show'); if (!box) return;
  box.querySelectorAll('[data-wtab]').forEach(function (x) { x.classList.toggle('on', x === b); });
  box.querySelector('.trio').classList.toggle('g-front', b.getAttribute('data-wtab') === 'google');
});
// Rubros en movimiento: tocar para pausar o seguir (el mouse lo pausa con CSS)
document.addEventListener('click', function (e) {
  var m = e.target.closest && e.target.closest('.marquee'); if (m) m.classList.toggle('paused');
});
