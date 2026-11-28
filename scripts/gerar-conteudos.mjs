#!/usr/bin/env node
// =============================================================================
// Gerador das páginas de Conteúdos (artigos e vídeos)
// -----------------------------------------------------------------------------
// Lê os conteúdos publicados no Supabase (tabela blog_posts) e gera:
//   • conteudos/index.html ............ lista com filtro Artigos | Vídeos
//   • conteudos/<slug>/index.html ..... uma página estática por conteúdo,
//                                        com título, descrição e prévia
//                                        corretos no WhatsApp/LinkedIn/Google
//   • bloco "Conteúdos recentes" ...... dentro do index.html (entre marcadores)
//   • sitemap.xml
//
// Roda sozinho no GitHub Actions (.github/workflows/conteudos.yml) de hora em
// hora e sempre que for acionado manualmente. Também roda no computador:
//   node scripts/gerar-conteudos.mjs                 (busca no Supabase)
//   node scripts/gerar-conteudos.mjs --dados x.json  (usa um arquivo local)
//
// Segurança: se a busca falhar, o script para sem alterar nenhum arquivo.
// =============================================================================

import { readFile, writeFile, mkdir, rm, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  TIPOS, escapeHtml, slugify, youtubeId, youtubeThumb, videoPlayerHtml, formatarData,
  minutosDeLeitura, renderMarkdown, resumoDe, cardHtml,
} from '../assets/js/conteudo.js';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE_URL = (process.env.SITE_URL || 'https://andrecalazans.com.br/').replace(/\/?$/, '/');
const WHATSAPP = '5521987609110';
const OG_PADRAO = `${SITE_URL}assets/img/og-conteudos.png`;
const AUTOR = {
  '@type': 'Person',
  name: 'André Oliveira Calazans',
  jobTitle: 'Advogado trabalhista — OAB/RJ 171.150',
  url: SITE_URL,
};

// ----------------------------------------------------------------------------- dados

async function lerConfigSupabase() {
  const txt = await readFile(path.join(RAIZ, 'assets/js/supabase-config.js'), 'utf8');
  const url = txt.match(/SUPABASE_URL\s*=\s*["']([^"']+)["']/)?.[1];
  const key = txt.match(/SUPABASE_KEY\s*=\s*["']([^"']+)["']/)?.[1];
  if (!url || !key) throw new Error('Não encontrei SUPABASE_URL/SUPABASE_KEY em assets/js/supabase-config.js');
  return { url, key };
}

async function buscarConteudos() {
  const i = process.argv.indexOf('--dados');
  if (i > -1) {
    return JSON.parse(await readFile(path.resolve(process.argv[i + 1]), 'utf8'));
  }
  const { url, key } = await lerConfigSupabase();
  const campos = 'id,slug,title,excerpt,content,category,tipo,video_url,published_at,updated_at,created_at';
  const endpoint = `${url}/rest/v1/blog_posts?select=${campos}&published=eq.true&order=published_at.desc.nullslast,created_at.desc`;
  let ultimoErro;
  for (let tentativa = 1; tentativa <= 3; tentativa++) {
    try {
      const resp = await fetch(endpoint, { headers: { apikey: key, Accept: 'application/json' } });
      if (!resp.ok) throw new Error(`Supabase respondeu ${resp.status}: ${(await resp.text()).slice(0, 300)}`);
      const dados = await resp.json();
      if (!Array.isArray(dados)) throw new Error('Resposta inesperada do Supabase');
      return dados;
    } catch (e) {
      ultimoErro = e;
      await new Promise((r) => setTimeout(r, 4000 * tentativa));
    }
  }
  throw ultimoErro;
}

function normalizar(lista) {
  const vistos = new Set();
  const itens = [];
  for (const bruto of lista) {
    if (!bruto || !bruto.title) continue;
    let slug = slugify(bruto.slug || bruto.title);
    if (!slug) continue;
    while (vistos.has(slug)) slug += '-2';
    vistos.add(slug);
    let tipo = bruto.tipo === 'video' ? 'video' : 'artigo';
    if (tipo === 'video' && !youtubeId(bruto.video_url)) tipo = 'artigo'; // vídeo sem link válido vira artigo
    itens.push({
      ...bruto,
      slug,
      tipo,
      content: bruto.content || '',
      published_at: bruto.published_at || bruto.created_at || null,
      updated_at: bruto.updated_at || bruto.published_at || bruto.created_at || null,
    });
  }
  itens.sort((a, b) => String(b.published_at).localeCompare(String(a.published_at)));
  return itens;
}

// ----------------------------------------------------------------------------- moldes

const ICONE_WA = '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2 22l5.29-1.39a9.9 9.9 0 0 0 4.75 1.21h.01c5.46 0 9.9-4.45 9.9-9.91C21.96 6.45 17.5 2 12.04 2Zm0 18.02a8.1 8.1 0 0 1-4.14-1.13l-.3-.17-3.14.82.84-3.06-.19-.31a8.14 8.14 0 0 1-1.24-4.34c0-4.5 3.66-8.16 8.17-8.16 4.5 0 8.16 3.66 8.16 8.16 0 4.5-3.66 8.19-8.16 8.19Zm4.48-6.13c-.24-.12-1.44-.71-1.66-.79-.22-.08-.39-.12-.55.12-.16.24-.63.79-.78.95-.14.16-.28.18-.53.06-.24-.12-1.02-.38-1.95-1.21-.72-.64-1.2-1.43-1.35-1.67-.14-.24-.02-.37.11-.49.11-.11.24-.28.36-.42.12-.14.16-.24.24-.4.08-.16.04-.3-.02-.42-.06-.12-.55-1.33-.76-1.82-.2-.48-.4-.42-.55-.42-.14-.01-.3-.01-.47-.01-.16 0-.42.06-.65.3-.22.24-.85.83-.85 2.03 0 1.2.87 2.35.99 2.51.12.16 1.71 2.61 4.14 3.66.58.25 1.03.4 1.38.51.58.18 1.11.16 1.53.1.47-.07 1.44-.59 1.64-1.16.2-.57.2-1.06.14-1.16-.06-.1-.22-.16-.46-.28Z"/></svg>';

const wa = (texto) => `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(texto)}`;
const WA_ORCAMENTO = wa('Olá, André. Vim pelo site e gostaria de um orçamento de cálculo trabalhista no PJe-Calc.');
const WA_PARCELA = wa('Olá, André. Vi no site o parcelamento em até 12x e gostaria de um orçamento de cálculo trabalhista no PJe-Calc.');
const ICONE_CARTAO = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="5" width="19" height="14" rx="2"/><path d="M2.5 10h19M6.5 15h4"/></svg>';

const FAIXA = `<div class="faixa">
  <div class="wrap">
    ${ICONE_CARTAO}
    <span class="longa"><strong>Cálculos trabalhistas em até 12x sem juros</strong> no cartão de crédito, ou à vista no Pix.</span>
    <span class="curta"><strong>Até 12x sem juros</strong> no cartão</span>
    <a href="${WA_PARCELA}" target="_blank" rel="noopener"><span class="longa">Pedir orçamento</span><span class="curta">Orçamento</span> →</a>
  </div>
</div>
`;

const jsonLd = (obj) => `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, '\\u003c')}</script>`;

function cabecalhoHtml({ titulo, descricao, url, imagem, tipoOg = 'website', extraHead = '', prefixo, menuAtual = true }) {
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${escapeHtml(titulo)}</title>
<meta name="description" content="${escapeHtml(descricao)}">
<link rel="canonical" href="${url}">
<meta name="theme-color" content="#1F5C46">

<meta property="og:type" content="${tipoOg}">
<meta property="og:locale" content="pt_BR">
<meta property="og:site_name" content="André Calazans — Cálculos trabalhistas no PJe-Calc">
<meta property="og:title" content="${escapeHtml(titulo)}">
<meta property="og:description" content="${escapeHtml(descricao)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${imagem}">
<meta name="twitter:card" content="summary_large_image">

<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Archivo:ital,wdth,wght@0,62..125,100..900;1,62..125,100..900&family=IBM+Plex+Mono:wght@400;500;600&display=swap" rel="stylesheet">
<link rel="stylesheet" href="${prefixo}assets/css/site.css">
${extraHead}
</head>
<body>

<a class="pular" href="#conteudo">Pular para o conteúdo</a>

${FAIXA}
<header class="topo">
  <div class="wrap">
    <a class="marca" href="${prefixo}">
      <strong>André Calazans</strong>
      <span>Cálculos trabalhistas no PJe-Calc</span>
    </a>
    <button class="menu-btn" type="button" aria-expanded="false" aria-controls="menu">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>
      <span>Menu</span>
    </button>
    <nav class="menu" id="menu" aria-label="Menu principal">
      <a href="${prefixo}#importancia">Por que importa</a>
      <a href="${prefixo}#servicos">Serviços</a>
      <a href="${prefixo}#sobre">Quem faz</a>
      <a href="${prefixo}#como-funciona">Como funciona</a>
      <a href="${prefixo}#duvidas">Dúvidas</a>
      <a href="${prefixo}conteudos/"${menuAtual ? ' aria-current="page"' : ''}>Conteúdos</a>
    </nav>
    <a class="btn btn-primary btn-sm" href="${WA_ORCAMENTO}" target="_blank" rel="noopener">Pedir orçamento</a>
  </div>
</header>
`;
}

function rodapeHtml(prefixo) {
  return `
<footer class="rodape">
  <div class="wrap">
    <div>
      <p>© <span id="ano">2026</span> André Calazans. OAB/RJ 171.150.</p>
      <p><a href="${prefixo}">Cálculos trabalhistas no PJe-Calc</a> · <a href="${prefixo}conteudos/">Artigos e vídeos</a></p>
    </div>
    <div>
      <p>Conteúdo de caráter informativo, em conformidade com o Código de Ética e Disciplina da OAB e o Provimento CFOAB 205/2021. Não há promessa de resultado em qualquer serviço.</p>
      <p>Pagamento por Pix ou cartão de crédito em até 12x sem juros.</p>
    </div>
  </div>
</footer>

<a class="wa-flutuante" href="${WA_ORCAMENTO}" target="_blank" rel="noopener" aria-label="Pedir orçamento pelo WhatsApp">
  ${ICONE_WA}
</a>

<a class="barra-celular" href="${WA_ORCAMENTO}" target="_blank" rel="noopener">
  ${ICONE_WA}
  <span><strong>Pedir orçamento pelo WhatsApp</strong><small>Pix ou até 12x sem juros no cartão</small></span>
</a>

<aside class="aviso-parcela" id="aviso-parcela" aria-label="Parcelamento" hidden>
  <button type="button" class="aviso-fechar" aria-label="Fechar aviso">×</button>
  <p class="rotulo-aviso">Pagamento facilitado</p>
  <p class="titulo-aviso">Parcele seu cálculo em até 12x sem juros</p>
  <p>Inicial, liquidação, impugnação e assistência técnica. Orçamento por escrito antes de começar; pagamento no Pix ou no cartão.</p>
  <a class="btn btn-primary btn-sm" href="${WA_PARCELA}" target="_blank" rel="noopener" data-aviso-cta>${ICONE_WA} Pedir orçamento</a>
</aside>

<script src="${prefixo}assets/js/site.js" defer></script>
</body>
</html>
`;
}

function trilhaLd(itens) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: itens.map(([nome, url], i) => ({ '@type': 'ListItem', position: i + 1, name: nome, item: url })),
  };
}

// ----------------------------------------------------------------------------- páginas

function paginaLista(itens) {
  const prefixo = '../';
  const url = `${SITE_URL}conteudos/`;
  const qtd = { artigo: itens.filter((i) => i.tipo === 'artigo').length, video: itens.filter((i) => i.tipo === 'video').length };
  const descricao = 'Artigos e vídeos sobre cálculos trabalhistas no PJe-Calc: petição inicial, liquidação de sentença, impugnação de cálculos, correção monetária e juros.';

  const filtros = qtd.artigo && qtd.video ? `
      <div class="filtros" role="group" aria-label="Filtrar conteúdos">
        <button class="filtro" type="button" data-filtro="todos" aria-pressed="true">Todos<span class="qtd">${itens.length}</span></button>
        <button class="filtro" type="button" data-filtro="artigo" aria-pressed="false">Artigos<span class="qtd">${qtd.artigo}</span></button>
        <button class="filtro" type="button" data-filtro="video" aria-pressed="false">Vídeos<span class="qtd">${qtd.video}</span></button>
      </div>` : '';

  const corpo = itens.length ? `${filtros}
      <div class="conteudos-grid">
${itens.map((i) => cardHtml(i, prefixo)).join('\n')}
      </div>` : `
      <div class="vazio">
        <h2>Os primeiros conteúdos estão a caminho.</h2>
        <p>Em breve, artigos e vídeos sobre liquidação, impugnação de cálculos e o uso do PJe-Calc no dia a dia da advocacia trabalhista. Enquanto isso, se você tem um cálculo para fazer ou conferir, fale comigo.</p>
        <a class="btn btn-primary" href="${WA_ORCAMENTO}" target="_blank" rel="noopener">${ICONE_WA} Pedir orçamento pelo WhatsApp</a>
      </div>`;

  const ld = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage', name: 'Conteúdos — cálculos trabalhistas no PJe-Calc', description: descricao, url, inLanguage: 'pt-BR',
        mainEntity: { '@type': 'ItemList', itemListElement: itens.map((i, n) => ({ '@type': 'ListItem', position: n + 1, url: `${SITE_URL}conteudos/${i.slug}/` })) },
      },
      trilhaLd([['Início', SITE_URL], ['Conteúdos', url]]),
    ],
  };

  return cabecalhoHtml({
    titulo: 'Artigos e vídeos sobre cálculos trabalhistas | André Calazans',
    descricao, url, imagem: OG_PADRAO, prefixo, extraHead: jsonLd(ld),
  }) + `
<main id="conteudo">
  <div class="pagina-topo">
    <div class="wrap">
      <p class="trilha"><a href="${prefixo}">Início</a> › Conteúdos</p>
      <h1>Artigos e vídeos sobre cálculos trabalhistas.</h1>
      <p class="lede">Material prático para advogados trabalhistas: como liquidar os pedidos da inicial, conferir e impugnar contas, aplicar correção monetária e juros e tirar o melhor do PJe-Calc.</p>
    </div>
  </div>
  <div class="pagina-corpo">
    <div class="wrap">${corpo}
    </div>
  </div>
</main>
` + rodapeHtml(prefixo);
}

function paginaItem(item, todos) {
  const prefixo = '../../';
  const url = `${SITE_URL}conteudos/${item.slug}/`;
  const ehVideo = item.tipo === 'video';
  const id = ehVideo ? youtubeId(item.video_url) : null;
  const descricao = resumoDe(item, 158);
  const imagem = id ? youtubeThumb(id) : OG_PADRAO;
  const tema = item.category || '';
  const data = formatarData(item.published_at);
  const minutos = minutosDeLeitura(item.content);

  const relacionados = todos
    .filter((o) => o.slug !== item.slug)
    .sort((a, b) => (b.category === tema) - (a.category === tema) || String(b.published_at).localeCompare(String(a.published_at)))
    .slice(0, 3);

  const principal = ehVideo ? {
    '@type': 'VideoObject',
    name: item.title, description: descricao, thumbnailUrl: [youtubeThumb(id)],
    uploadDate: item.published_at, embedUrl: `https://www.youtube.com/embed/${id}`, url, inLanguage: 'pt-BR', author: AUTOR,
  } : {
    '@type': 'Article',
    headline: item.title.slice(0, 110), description: descricao, image: [imagem],
    datePublished: item.published_at, dateModified: item.updated_at, author: AUTOR,
    mainEntityOfPage: url, inLanguage: 'pt-BR', ...(tema ? { articleSection: tema } : {}),
  };
  const ld = {
    '@context': 'https://schema.org',
    '@graph': [principal, trilhaLd([['Início', SITE_URL], ['Conteúdos', `${SITE_URL}conteudos/`], [item.title, url]])],
  };

  const meta = [
    `<span>Por <strong>André Calazans</strong>, OAB/RJ 171.150</span>`,
    data ? `<span><time datetime="${escapeHtml(item.published_at)}">${data}</time></span>` : '',
    !ehVideo ? `<span>${minutos} min de leitura</span>` : '',
  ].filter(Boolean).join('\n          ');

  const textoHtml = renderMarkdown(item.content);
  const ctaTexto = `Olá, André. Vi o conteúdo "${item.title}" no seu site e gostaria de um orçamento de cálculo trabalhista.`;
  const compartilharTexto = `${item.title} — ${url}`;

  return cabecalhoHtml({
    titulo: `${item.title} | André Calazans`,
    descricao, url, imagem, tipoOg: ehVideo ? 'video.other' : 'article', prefixo,
    extraHead: [
      !ehVideo ? `<meta property="article:published_time" content="${escapeHtml(item.published_at || '')}">` : '',
      !ehVideo && tema ? `<meta property="article:section" content="${escapeHtml(tema)}">` : '',
      jsonLd(ld),
    ].filter(Boolean).join('\n'),
  }) + `
<main id="conteudo">
  <div class="pagina-corpo">
    <div class="wrap">
      <div class="leitura-grid">
      <article class="leitura">
        <header class="leitura-cab">
          <p class="trilha"><a href="${prefixo}">Início</a> › <a href="${prefixo}conteudos/">Conteúdos</a>${tema ? ` › ${escapeHtml(tema)}` : ''}</p>
          <p class="card-rotulo">${TIPOS[item.tipo].rotulo}${tema ? ` · ${escapeHtml(tema)}` : ''}</p>
          <h1>${escapeHtml(item.title)}</h1>
          ${item.excerpt ? `<p class="lede">${escapeHtml(item.excerpt)}</p>` : ''}
          <p class="autoria">
          ${meta}
          </p>
        </header>
        <hr class="divisor">
        ${ehVideo ? videoPlayerHtml(item.video_url, item.title) : ''}
        <div class="texto-artigo">
${textoHtml}
        </div>

        <aside class="cta-conteudo" aria-label="Pedir orçamento">
          <h2>Precisa deste cálculo no seu processo?</h2>
          <p>Inicial, liquidação de sentença, impugnação de cálculos e assistência técnica, no PJe-Calc, com entrega em PDF e arquivo .PJC. Pagamento por Pix ou em até 12x sem juros no cartão.</p>
          <a class="btn btn-claro" href="${wa(ctaTexto)}" target="_blank" rel="noopener">${ICONE_WA} Pedir orçamento pelo WhatsApp</a>
        </aside>

        <div class="compartilhar">
          <span>Compartilhe com um colega:</span>
          <a href="https://wa.me/?text=${encodeURIComponent(compartilharTexto)}" target="_blank" rel="noopener">WhatsApp</a>
          <a href="https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}" target="_blank" rel="noopener">LinkedIn</a>
          <button type="button" data-copiar="${url}">Copiar link</button>
        </div>
      </article>

      <aside class="lateral" aria-label="Sobre o autor">
        <div class="lateral-caixa">
          <img src="${prefixo}assets/img/andre.jpg" alt="André Calazans" width="72" height="72" loading="lazy">
          <p class="lateral-nome">André Oliveira Calazans</p>
          <p class="lateral-cargo">Advogado trabalhista · OAB/RJ 171.150</p>
          <p>Há 16 anos no Direito do Trabalho. Faço cálculos no PJe-Calc para colegas de todo o Brasil: inicial, liquidação de sentença, impugnação e assistência técnica.</p>
          <a class="btn btn-primary btn-sm" href="${wa(ctaTexto)}" target="_blank" rel="noopener">${ICONE_WA} Pedir orçamento</a>
          <p class="lateral-nota">Pix ou até 12x sem juros no cartão.</p>
        </div>
      </aside>
      </div>
${relacionados.length ? `
      <section class="relacionados" aria-labelledby="t-relacionados">
        <h2 id="t-relacionados">Continue lendo</h2>
        <div class="conteudos-grid">
${relacionados.map((r) => cardHtml(r, prefixo)).join('\n')}
        </div>
      </section>` : ''}
    </div>
  </div>
</main>
` + rodapeHtml(prefixo);
}

function blocoHome(itens) {
  if (!itens.length) return '';
  return `
  <section id="conteudos" aria-labelledby="t-conteudos">
    <div class="wrap">
      <div class="sec-head sec-head-linha">
        <div class="sec-head-texto">
          <h2 id="t-conteudos">Conteúdos para quem calcula, confere e impugna.</h2>
          <p class="lede">Artigos e vídeos sobre PJe-Calc, liquidação de sentença e impugnação de cálculos.</p>
        </div>
        <a class="btn btn-outline btn-sm" href="conteudos/">Ver todos os conteúdos</a>
      </div>
      <div class="conteudos-grid">
${itens.slice(0, 3).map((i) => cardHtml(i, '')).join('\n')}
      </div>
    </div>
  </section>
`;
}

function pagina404(itens) {
  // Servida pelo GitHub Pages em qualquer endereço inexistente: por isso usa links absolutos.
  const prefixo = SITE_URL;
  return cabecalhoHtml({
    titulo: 'Página não encontrada | André Calazans',
    descricao: 'O endereço acessado não existe ou mudou.',
    url: SITE_URL, imagem: OG_PADRAO, prefixo, menuAtual: false,
    extraHead: '<meta name="robots" content="noindex">',
  }) + `
<main id="conteudo">
  <div class="pagina-topo">
    <div class="wrap">
      <p class="trilha"><a href="${prefixo}">Início</a> › Página não encontrada</p>
      <h1>Esta página não existe ou mudou de endereço.</h1>
      <p class="lede">O conteúdo pode ter sido atualizado ou retirado do ar. Veja os conteúdos publicados ou volte para a página inicial.</p>
      <div class="acoes" style="display:flex;flex-wrap:wrap;gap:.85rem;margin-top:1.75rem">
        <a class="btn btn-primary" href="${prefixo}conteudos/">Ver artigos e vídeos</a>
        <a class="btn btn-outline" href="${prefixo}">Ir para a página inicial</a>
      </div>
    </div>
  </div>
${itens.length ? `  <div class="pagina-corpo">
    <div class="wrap">
      <h2 style="font-size:1.5rem;margin-bottom:1.5rem">Conteúdos recentes</h2>
      <div class="conteudos-grid">
${itens.slice(0, 3).map((i) => cardHtml(i, prefixo)).join('\n')}
      </div>
    </div>
  </div>
` : ''}</main>
` + rodapeHtml(prefixo);
}

function sitemap(itens) {
  const urls = [
    [SITE_URL, null],
    [`${SITE_URL}conteudos/`, itens[0]?.updated_at || null],
    ...itens.map((i) => [`${SITE_URL}conteudos/${i.slug}/`, i.updated_at]),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(([loc, mod]) => `  <url><loc>${escapeHtml(loc)}</loc>${mod ? `<lastmod>${String(mod).slice(0, 10)}</lastmod>` : ''}</url>`).join('\n')}
</urlset>
`;
}

// ----------------------------------------------------------------------------- versão dos arquivos
// Os navegadores guardam o CSS e o JS por alguns minutos. Para que ninguém veja
// uma página nova com o estilo antigo, cada página pede site.css?v=<versão>,
// e a versão muda sozinha sempre que o conteúdo desses arquivos muda.

const ARQUIVOS_VERSIONADOS = ['assets/css/site.css', 'assets/js/site.js', 'assets/js/conteudo.js'];

async function versaoDosArquivos() {
  const h = createHash('sha1');
  for (const f of ARQUIVOS_VERSIONADOS) h.update(await readFile(path.join(RAIZ, f)));
  return h.digest('hex').slice(0, 10);
}

function carimbar(html, versao) {
  return html.replace(/(assets\/css\/site\.css|assets\/js\/site\.js|assets\/js\/conteudo\.js)(\?v=[0-9a-f]+)?/g, `$1?v=${versao}`);
}

// ----------------------------------------------------------------------------- gravação

async function gravarSeMudou(arquivo, conteudo) {
  const atual = existsSync(arquivo) ? await readFile(arquivo, 'utf8') : null;
  if (atual === conteudo) return false;
  await mkdir(path.dirname(arquivo), { recursive: true });
  await writeFile(arquivo, conteudo, 'utf8');
  return true;
}

async function main() {
  const itens = normalizar(await buscarConteudos());
  const versao = await versaoDosArquivos();
  const gravar = (arquivo, conteudo) => gravarSeMudou(arquivo, carimbar(conteudo, versao));
  const pasta = path.join(RAIZ, 'conteudos');
  const mudancas = [];

  if (await gravar(path.join(pasta, 'index.html'), paginaLista(itens))) mudancas.push('conteudos/index.html');

  const slugs = new Set(itens.map((i) => i.slug));
  for (const item of itens) {
    const arq = path.join(pasta, item.slug, 'index.html');
    if (await gravar(arq, paginaItem(item, itens))) mudancas.push(`conteudos/${item.slug}/`);
  }
  // remove páginas de conteúdos despublicados ou excluídos
  for (const ent of await readdir(pasta, { withFileTypes: true })) {
    if (ent.isDirectory() && !slugs.has(ent.name)) {
      await rm(path.join(pasta, ent.name), { recursive: true, force: true });
      mudancas.push(`removido: conteudos/${ent.name}/`);
    }
  }

  // bloco na página inicial
  const home = path.join(RAIZ, 'index.html');
  const html = await readFile(home, 'utf8');
  const ini = '<!-- CONTEUDOS:INICIO -->';
  const fim = '<!-- CONTEUDOS:FIM -->';
  const a = html.indexOf(ini);
  const b = html.indexOf(fim);
  if (a === -1 || b === -1 || b < a) throw new Error('Marcadores CONTEUDOS não encontrados no index.html');
  const novoHome = html.slice(0, a + ini.length) + blocoHome(itens) + (itens.length ? '  ' : '\n  ') + html.slice(b);
  if (await gravar(home, novoHome)) mudancas.push('index.html');

  if (await gravarSeMudou(path.join(RAIZ, 'sitemap.xml'), sitemap(itens))) mudancas.push('sitemap.xml');
  const admin = path.join(RAIZ, 'admin', 'index.html');
  if (await gravar(admin, await readFile(admin, 'utf8'))) mudancas.push('admin/index.html');
  if (await gravar(path.join(RAIZ, '404.html'), pagina404(itens))) mudancas.push('404.html');

  console.log(`${itens.length} conteúdo(s) publicado(s): ${itens.filter((i) => i.tipo === 'artigo').length} artigo(s), ${itens.filter((i) => i.tipo === 'video').length} vídeo(s).`);
  console.log(mudancas.length ? `Arquivos alterados:\n  ${mudancas.join('\n  ')}` : 'Nada mudou.');
}

main().catch((e) => {
  console.error('Falha ao gerar os conteúdos (nada foi publicado):\n', e);
  process.exit(1);
});
