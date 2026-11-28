// Comportamentos comuns a todas as páginas do site (sem dependências).
(function () {
  // Ano no rodapé
  var ano = document.getElementById('ano');
  if (ano) ano.textContent = new Date().getFullYear();

  // Menu no celular
  var botao = document.querySelector('.menu-btn');
  var menu = document.getElementById('menu');
  if (botao && menu) {
    var fechar = function () {
      menu.classList.remove('aberto');
      botao.setAttribute('aria-expanded', 'false');
    };
    botao.addEventListener('click', function () {
      var aberto = menu.classList.toggle('aberto');
      botao.setAttribute('aria-expanded', aberto ? 'true' : 'false');
    });
    menu.addEventListener('click', function (e) {
      if (e.target.closest('a')) fechar();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') fechar();
    });
  }

  // Player do YouTube: só carrega o vídeo quando a pessoa clica
  document.addEventListener('click', function (e) {
    var play = e.target.closest('.video-play');
    if (!play) return;
    var caixa = play.closest('.video');
    var id = caixa && caixa.getAttribute('data-yt');
    if (!id) return;
    var iframe = document.createElement('iframe');
    iframe.src = 'https://www.youtube-nocookie.com/embed/' + id + '?autoplay=1&rel=0&modestbranding=1';
    iframe.title = play.getAttribute('aria-label') || 'Vídeo';
    iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
    iframe.allowFullscreen = true;
    caixa.replaceChildren(iframe);
  });

  // Filtros da página de conteúdos
  var filtros = document.querySelectorAll('.filtro[data-filtro]');
  if (filtros.length) {
    var cards = document.querySelectorAll('.conteudos-grid .card');
    var aplicar = function (valor) {
      filtros.forEach(function (f) {
        f.setAttribute('aria-pressed', f.getAttribute('data-filtro') === valor ? 'true' : 'false');
      });
      cards.forEach(function (c) {
        c.hidden = !(valor === 'todos' || c.getAttribute('data-tipo') === valor);
      });
    };
    filtros.forEach(function (f) {
      f.addEventListener('click', function () {
        var valor = f.getAttribute('data-filtro');
        aplicar(valor);
        history.replaceState(null, '', valor === 'todos' ? location.pathname : '#' + valor + 's');
      });
    });
    var peloEndereco = function () {
      var hash = location.hash.replace('#', '');
      aplicar(hash === 'artigos' ? 'artigo' : hash === 'videos' ? 'video' : 'todos');
    };
    window.addEventListener('hashchange', peloEndereco);
    if (location.hash) peloEndereco();
  }

  // Cartão do parcelamento: só no computador, depois de rolar metade da página,
  // uma única vez por visitante (fica guardado no navegador).
  var aviso = document.getElementById('aviso-parcela');
  if (aviso && window.matchMedia && window.matchMedia('(min-width: 901px)').matches) {
    var CHAVE = 'aviso-parcela-visto';
    var jaVisto = false;
    try { jaVisto = localStorage.getItem(CHAVE) === '1'; } catch (e) { jaVisto = false; }
    if (!jaVisto) {
      var esconder = function () { aviso.hidden = true; };
      var aoRolar = function () {
        var total = document.documentElement.scrollHeight - window.innerHeight;
        if (total > 0 && window.scrollY / total >= 0.5) {
          window.removeEventListener('scroll', aoRolar);
          aviso.hidden = false;
          aviso.classList.add('entrando');
          try { localStorage.setItem(CHAVE, '1'); } catch (e) { /* navegador sem armazenamento */ }
        }
      };
      window.addEventListener('scroll', aoRolar, { passive: true });
      aviso.querySelector('.aviso-fechar').addEventListener('click', esconder);
      aviso.querySelector('[data-aviso-cta]').addEventListener('click', esconder);
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape') esconder(); });
    }
  }

  // Copiar link do conteúdo
  var copiar = document.querySelector('[data-copiar]');
  if (copiar && navigator.clipboard) {
    copiar.addEventListener('click', function () {
      navigator.clipboard.writeText(copiar.getAttribute('data-copiar')).then(function () {
        var original = copiar.textContent;
        copiar.textContent = 'Link copiado';
        setTimeout(function () { copiar.textContent = original; }, 2000);
      });
    });
  } else if (copiar) {
    copiar.hidden = true;
  }
})();
