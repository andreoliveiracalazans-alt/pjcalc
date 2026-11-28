// =============================================================================
// Funções compartilhadas da área de Conteúdos.
// Usadas em dois lugares, com o mesmo resultado:
//   • no navegador, pelo painel (/admin), para a pré-visualização ao vivo;
//   • no Node, pelo gerador das páginas estáticas (scripts/gerar-conteudos.mjs).
// Não usa nada específico do navegador (DOM) nem do Node.
// =============================================================================

export const TEMAS = [
  'Cálculo da inicial',
  'Liquidação de sentença',
  'Impugnação de cálculos',
  'Correção monetária e juros',
  'Descontos e reflexos',
  'PJe-Calc na prática',
  'Perícia e assistência técnica',
];

export const TIPOS = {
  artigo: { rotulo: 'Artigo', plural: 'Artigos', acao: 'Ler artigo' },
  video: { rotulo: 'Vídeo', plural: 'Vídeos', acao: 'Assistir' },
};

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function slugify(str) {
  return String(str ?? '')
    .toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .trim()
    .replace(/[\s-]+/g, '-')
    .slice(0, 90)
    .replace(/-+$/g, '');
}

/** Extrai o ID de 11 caracteres de qualquer formato de link do YouTube. */
export function youtubeId(url) {
  const s = String(url ?? '').trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  const m = s.match(
    /(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/|v\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/
  );
  return m ? m[1] : null;
}

/** Vídeos do tipo Shorts são verticais. */
export function youtubeVertical(url) {
  return /youtube\.com\/shorts\//.test(String(url ?? ''));
}

export function youtubeThumb(id) {
  return `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
}

/** Player leve: mostra a miniatura e só carrega o YouTube quando a pessoa clica. */
export function videoPlayerHtml(url, titulo = 'vídeo') {
  const id = youtubeId(url);
  if (!id) return '';
  const vertical = youtubeVertical(url) ? ' video-vertical' : '';
  return `<div class="video${vertical}" data-yt="${id}">` +
    `<button type="button" class="video-play" aria-label="Reproduzir o vídeo: ${escapeHtml(titulo)}">` +
    `<img src="${youtubeThumb(id)}" alt="" loading="lazy" width="480" height="360">` +
    `<span class="video-icone" aria-hidden="true"></span>` +
    `</button></div>`;
}

export function formatarData(iso) {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat('pt-BR', {
      day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Sao_Paulo',
    }).format(new Date(iso));
  } catch {
    return '';
  }
}

export function minutosDeLeitura(texto) {
  const palavras = String(texto ?? '').trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(palavras / 200));
}

/** Texto puro (sem marcação), para resumos automáticos e meta description. */
export function textoPuro(md) {
  return String(md ?? '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^>\s?/gm, '')
    .replace(/^\s*(?:[-*]|\d+[.)])\s+/gm, '')
    .replace(/\|/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[*_`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function resumoDe(item, limite = 160) {
  const base = (item.excerpt && item.excerpt.trim()) || textoPuro(item.content);
  if (base.length <= limite) return base;
  const corte = base.slice(0, limite);
  return corte.slice(0, corte.lastIndexOf(' ')).replace(/[,.;:]$/, '') + '…';
}

// -----------------------------------------------------------------------------
// Formatação do texto (Markdown simplificado e seguro)
//   ## Subtítulo · ### Subtítulo menor · **negrito** · *itálico*
//   - lista · 1. lista numerada · > citação · [texto](https://link)
//   | tabela | simples |  · --- (linha divisória)
//   Um link do YouTube sozinho em uma linha vira um player de vídeo.
// Todo o texto é escapado antes da formatação: não é possível injetar HTML.
// -----------------------------------------------------------------------------

function linkSeguro(href) {
  const h = href.trim();
  if (/^https?:\/\//i.test(h) || /^mailto:/i.test(h) || /^#/.test(h) || /^\.{0,2}\//.test(h)) return h;
  return null;
}

function inline(texto) {
  let s = escapeHtml(texto);
  // links [texto](url)
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, rotulo, href) => {
    const seguro = linkSeguro(href.replace(/&amp;/g, '&'));
    if (!seguro) return rotulo;
    const externo = /^https?:\/\//i.test(seguro);
    return `<a href="${escapeHtml(seguro)}"${externo ? ' target="_blank" rel="noopener"' : ''}>${rotulo}</a>`;
  });
  s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^*])\*([^*\s][^*]*?)\*(?!\*)/g, '$1<em>$2</em>');
  return s;
}

function tabela(linhas) {
  const celulas = (l) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
  const [cab, , ...corpo] = linhas;
  const th = celulas(cab).map((c) => `<th>${inline(c)}</th>`).join('');
  const tr = corpo.map((l) => `<tr>${celulas(l).map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('');
  return `<div class="tabela"><table><thead><tr>${th}</tr></thead><tbody>${tr}</tbody></table></div>`;
}

export function renderMarkdown(md) {
  const linhas = String(md ?? '').replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  let i = 0;

  const ehTabelaSep = (l) => /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(l);

  while (i < linhas.length) {
    const linha = linhas[i];
    const t = linha.trim();

    if (!t) { i++; continue; }

    // vídeo do YouTube sozinho na linha
    if (/^https?:\/\/\S+$/.test(t) && youtubeId(t)) {
      out.push(videoPlayerHtml(t));
      i++; continue;
    }

    // subtítulos
    let m;
    if ((m = t.match(/^(#{2,3})\s+(.+)$/))) {
      const nivel = m[1].length;
      out.push(`<h${nivel} id="${slugify(m[2])}">${inline(m[2])}</h${nivel}>`);
      i++; continue;
    }
    if ((m = t.match(/^#\s+(.+)$/))) { // "# " também vira subtítulo (o título da página já é o h1)
      out.push(`<h2 id="${slugify(m[1])}">${inline(m[1])}</h2>`);
      i++; continue;
    }

    // linha divisória
    if (/^(-{3,}|\*{3,})$/.test(t)) { out.push('<hr>'); i++; continue; }

    // tabela
    if (t.includes('|') && i + 1 < linhas.length && ehTabelaSep(linhas[i + 1])) {
      const bloco = [];
      while (i < linhas.length && linhas[i].trim().includes('|')) { bloco.push(linhas[i]); i++; }
      out.push(tabela(bloco));
      continue;
    }

    // citação
    if (t.startsWith('>')) {
      const bloco = [];
      while (i < linhas.length && linhas[i].trim().startsWith('>')) {
        bloco.push(linhas[i].trim().replace(/^>\s?/, '')); i++;
      }
      const paragrafos = bloco.join('\n').split(/\n{2,}|\n(?=\S)/).filter(Boolean)
        .map((p) => `<p>${inline(p)}</p>`).join('');
      out.push(`<blockquote>${paragrafos}</blockquote>`);
      continue;
    }

    // listas
    if (/^(?:[-*]|\d+[.)])\s+/.test(t)) {
      const numerada = /^\d+[.)]\s+/.test(t);
      const itens = [];
      while (i < linhas.length && /^\s*(?:[-*]|\d+[.)])\s+/.test(linhas[i])) {
        itens.push(linhas[i].trim().replace(/^(?:[-*]|\d+[.)])\s+/, '')); i++;
      }
      const tag = numerada ? 'ol' : 'ul';
      out.push(`<${tag}>${itens.map((it) => `<li>${inline(it)}</li>`).join('')}</${tag}>`);
      continue;
    }

    // parágrafo: junta linhas até uma linha em branco ou outro bloco
    const par = [];
    while (i < linhas.length) {
      const l = linhas[i].trim();
      if (!l || /^(#{1,3}\s|>|(?:[-*]|\d+[.)])\s|-{3,}$)/.test(l) || (/^https?:\/\/\S+$/.test(l) && youtubeId(l))) break;
      if (l.includes('|') && i + 1 < linhas.length && ehTabelaSep(linhas[i + 1])) break;
      par.push(inline(l)); i++;
    }
    if (par.length) out.push(`<p>${par.join('<br>')}</p>`);
  }
  return out.join('\n');
}

/** Card usado na lista de conteúdos e na página inicial. `prefixo` leva até a raiz do site. */
export function cardHtml(item, prefixo = '') {
  const tipo = TIPOS[item.tipo] ? item.tipo : 'artigo';
  const href = `${prefixo}conteudos/${encodeURIComponent(item.slug)}/`;
  const id = tipo === 'video' ? youtubeId(item.video_url) : null;
  const tema = item.category ? escapeHtml(item.category) : '';
  const capa = id
    ? `<div class="card-capa card-capa-video"><img src="${youtubeThumb(id)}" alt="" loading="lazy" width="480" height="360"><span class="video-icone" aria-hidden="true"></span></div>`
    : `<div class="card-capa card-capa-artigo" aria-hidden="true"><span>${tema || 'Artigo'}</span><span>${minutosDeLeitura(item.content)} min de leitura</span></div>`;
  return `<article class="card" data-tipo="${tipo}" data-tema="${tema}">
  <a href="${href}">
    ${capa}
    <div class="card-corpo">
      <p class="card-rotulo">${TIPOS[tipo].rotulo}${tema ? ` · ${tema}` : ''}</p>
      <h3>${escapeHtml(item.title)}</h3>
      <p class="card-resumo">${escapeHtml(resumoDe(item, 150))}</p>
      <p class="card-rodape"><span>${formatarData(item.published_at)}</span><span class="card-acao">${TIPOS[tipo].acao} →</span></p>
    </div>
  </a>
</article>`;
}
