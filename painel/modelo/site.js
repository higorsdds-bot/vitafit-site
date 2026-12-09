// Modelo do site Vitafit.
// Usado pelo painel (no navegador, para a prévia ao vivo) e pelo servidor local
// (para gerar site/index.html ao salvar). Não depende de nada além de JavaScript puro.
// Todo texto vindo do conteúdo passa por esc() antes de ir para o HTML.

export const CORES = {
  creme:   { nome: 'Creme',            hex: '#E6CF9F' },
  limao:   { nome: 'Verde-limão',      hex: '#A5C93C' },
  ambar:   { nome: 'Âmbar',            hex: '#E0A23A' },
  laranja: { nome: 'Laranja',          hex: '#EE8B35' },
  rosa:    { nome: 'Rosa',             hex: '#EC7393' },
  frutas:  { nome: 'Frutas vermelhas', hex: '#B83A4B' },
  cacau:   { nome: 'Cacau',            hex: '#7A4E35' },
  folha:   { nome: 'Verde-folha',      hex: '#4F8A57' },
};

export const IMAGEM_VALIDA = /^imagens\/[a-z0-9][a-z0-9_-]{0,80}\.(jpg|jpeg|png|webp)$/;
const ID_VALIDO = /^[a-z0-9][a-z0-9-]{0,60}$/;
const DATA_VALIDA = /^\d{4}-\d{2}-\d{2}$/;
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho',
  'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

// ---------- utilidades ----------

export function esc(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export function slug(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
}

export function normalizarWhatsapp(s) {
  let d = String(s || '').replace(/\D/g, '');
  if (d.length === 10 || d.length === 11) d = '55' + d;
  return d.slice(0, 15);
}

export function whatsappValido(d) {
  return /^55\d{10,11}$/.test(String(d || ''));
}

export function formatarWhatsapp(d) {
  const m = /^55(\d{2})(\d{4,5})(\d{4})$/.exec(String(d || ''));
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : String(d || '');
}

export function normalizarInstagram(s) {
  return texto(s, 80)
    .replace(/^https?:\/\/(www\.)?instagram\.com\//i, '')
    .replace(/^@/, '').replace(/[/?#].*$/, '')
    .replace(/[^A-Za-z0-9._]/g, '').slice(0, 30);
}

export function normalizarUrlSite(s) {
  const t = texto(s, 200);
  if (!t) return '';
  try {
    const u = new URL(/^https?:\/\//i.test(t) ? t : 'https://' + t);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.origin : '';
  } catch {
    return '';
  }
}

export function linkWhatsapp(numero, mensagem) {
  if (!whatsappValido(numero)) return '#contato';
  const m = String(mensagem || '').trim();
  return `https://wa.me/${numero}` + (m ? `?text=${encodeURIComponent(m)}` : '');
}

export function dataLonga(iso) {
  if (!DATA_VALIDA.test(iso || '')) return '';
  const [, mes, dia] = iso.split('-').map(Number);
  return `${dia} de ${MESES[mes - 1] || ''}`;
}

export function hojeISO(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function texto(v, max = 400) {
  const s = typeof v === 'string' ? v : v == null ? '' : String(v);
  return s.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, max);
}
function lista(v, maxItens, max) {
  return (Array.isArray(v) ? v : []).map((x) => texto(x, max)).filter(Boolean).slice(0, maxItens);
}
function sn(v, padrao) {
  return typeof v === 'boolean' ? v : padrao;
}
function imagem(v) {
  return typeof v === 'string' && IMAGEM_VALIDA.test(v) ? v : '';
}

// ---------- conteúdo ----------

// Garante que o conteúdo tem o formato esperado, com limites de tamanho.
// Roda no servidor antes de salvar e antes de gerar o HTML.
export function sanitizar(c = {}) {
  c = c && typeof c === 'object' ? c : {};
  const marca = c.marca || {}, contato = c.contato || {}, site = c.site || {};
  const inicio = c.inicio || {}, promo = c.promocao || {}, sobre = c.sobre || {}, rodape = c.rodape || {};

  const usados = new Set();
  const produtos = (Array.isArray(c.produtos) ? c.produtos : []).slice(0, 40).map((p, i) => {
    p = p && typeof p === 'object' ? p : {};
    let id = typeof p.id === 'string' && ID_VALIDO.test(p.id) ? p.id : `${slug(p.nome) || 'produto'}-${i + 1}`;
    while (usados.has(id)) id += '-b';
    usados.add(id);
    return {
      id,
      visivel: sn(p.visivel, true),
      nome: texto(p.nome, 80),
      selo: texto(p.selo, 30),
      descricao: texto(p.descricao, 700),
      cor: Object.hasOwn(CORES, p.cor) ? p.cor : 'folha',
      imagens: (Array.isArray(p.imagens) ? p.imagens : []).map(imagem).filter(Boolean).slice(0, 8),
      opcoes: (Array.isArray(p.opcoes) ? p.opcoes : [])
        .map((o) => ({ nome: texto(o && o.nome, 80), preco: texto(o && o.preco, 30) }))
        .filter((o) => o.nome || o.preco).slice(0, 12),
      sabores: lista(p.sabores, 30, 40),
      beneficios: lista(p.beneficios, 14, 120),
      mensagem: texto(p.mensagem, 300),
    };
  });

  return {
    versao: 1,
    marca: {
      nome: texto(marca.nome, 40) || 'Vitafit',
      slogan: texto(marca.slogan, 80),
      logo: imagem(marca.logo),
    },
    contato: {
      atendente: texto(contato.atendente, 40),
      whatsapp: normalizarWhatsapp(contato.whatsapp),
      mensagem: texto(contato.mensagem, 300),
      instagram: normalizarInstagram(contato.instagram),
      cidade: texto(contato.cidade, 80),
      endereco: texto(contato.endereco, 160),
      horario: texto(contato.horario, 120),
    },
    site: {
      url: normalizarUrlSite(site.url),
      descricao: texto(site.descricao, 200),
    },
    inicio: {
      titulo: texto(inicio.titulo, 80),
      texto: texto(inicio.texto, 400),
      botao: texto(inicio.botao, 40),
      legenda: texto(inicio.legenda, 100),
      fundoAnimado: sn(inicio.fundoAnimado, true),
    },
    cardapio: {
      layout: c.cardapio && c.cardapio.layout === 'lista' ? 'lista' : 'grade',
    },
    promocao: {
      ativa: sn(promo.ativa, false),
      titulo: texto(promo.titulo, 80),
      texto: texto(promo.texto, 300),
      preco: texto(promo.preco, 30),
      validade: DATA_VALIDA.test(promo.validade || '') ? promo.validade : '',
      botao: texto(promo.botao, 40),
      mensagem: texto(promo.mensagem, 300),
    },
    produtos,
    passos: (Array.isArray(c.passos) ? c.passos : [])
      .map((s) => ({ titulo: texto(s && s.titulo, 60), texto: texto(s && s.texto, 240) }))
      .filter((s) => s.titulo || s.texto).slice(0, 5),
    sobre: {
      ativa: sn(sobre.ativa, true),
      titulo: texto(sobre.titulo, 80),
      texto: texto(sobre.texto, 2000),
      foto: imagem(sobre.foto),
    },
    rodape: {
      frase: texto(rodape.frase, 120),
      aviso: texto(rodape.aviso, 600),
    },
  };
}

// Lista de todas as imagens que o conteúdo usa (para limpeza e restauração).
export function imagensUsadas(bruto) {
  const c = sanitizar(bruto);
  return [c.marca.logo, c.sobre.foto, ...c.produtos.flatMap((p) => p.imagens)].filter(Boolean);
}

// ---------- HTML ----------

const ICONE_WHATS = '<svg class="icone" viewBox="0 0 24 24" aria-hidden="true" focusable="false">'
  + '<path d="M12 3.2a8.8 8.8 0 0 0-7.6 13.2L3.2 20.8l4.5-1.2A8.8 8.8 0 1 0 12 3.2z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>'
  + '<path d="M9.1 7.9c.3 0 .5 0 .6.4l.8 1.8c.1.2 0 .4-.1.5l-.6.7c-.1.1-.1.3 0 .4.6 1.1 1.5 2 2.6 2.6.1.1.3.1.4 0l.7-.8c.1-.2.3-.2.5-.1l1.8.8c.2.1.3.3.3.5 0 1.2-1 2-2.1 2-2.9-.2-6.3-3.5-6.4-6.4 0-1.1.6-2.4 1.5-2.4z" fill="currentColor"/>'
  + '</svg>';

function paragrafos(t, classe = '') {
  if (!t) return '';
  const attr = classe ? ` class="${classe}"` : '';
  return t.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean)
    .map((p) => `<p${attr}>${esc(p).replace(/\n/g, '<br>')}</p>`).join('\n');
}

// O copo da abertura: uma camada para cada bebida do cardápio, na cor dela.
function copo(produtos) {
  const camadas = produtos.slice(0, 6).map((p) => CORES[p.cor].hex);
  if (!camadas.length) camadas.push(CORES.folha.hex);
  const topo = 78, fundo = 322, altura = (fundo - topo) / camadas.length;
  const faixas = camadas.map((hex, i) =>
    `<rect x="0" y="${(topo + i * altura).toFixed(1)}" width="260" height="${(altura + 1).toFixed(1)}" fill="${hex}"/>`).join('');
  const forma = 'M38 40 H222 L197 304 Q195 322 177 322 H83 Q65 322 63 304 Z';
  return `<svg class="copo-desenho" viewBox="0 0 260 340" aria-hidden="true" focusable="false">
<defs><clipPath id="copo-forma" clipPathUnits="userSpaceOnUse"><path d="${forma}"/></clipPath></defs>
<path d="M163 300 L205 8" stroke="#1F4A2E" stroke-width="11" stroke-linecap="round"/>
<g clip-path="url(#copo-forma)"><g class="copo-liquido">${faixas}<rect x="0" y="${topo}" width="260" height="5" fill="#fff" opacity=".35"/></g>
<path d="M60 52 L78 300" stroke="#fff" stroke-width="9" stroke-linecap="round" opacity=".32"/></g>
<path d="${forma}" fill="none" stroke="#1F4A2E" stroke-width="4" stroke-linejoin="round"/>
<path d="M30 40 H230" stroke="#1F4A2E" stroke-width="5" stroke-linecap="round"/>
</svg>`;
}

function itemCardapio(p, wa, primeiro) {
  const nome = esc(p.nome);
  const [capa, ...outras] = p.imagens;
  const fotos = capa ? `
      <div class="item-fotos">
        <button type="button" class="item-capa" data-galeria="${p.id}" data-src="${esc(capa)}" data-alt="${nome}" aria-label="Ver foto de ${nome} em tamanho maior">
          <img src="${esc(capa)}" alt="${nome}"${primeiro ? '' : ' loading="lazy"'} decoding="async">
        </button>${outras.length ? `
        <ul class="item-miniaturas">${outras.map((src, k) => `
          <li><button type="button" data-galeria="${p.id}" data-src="${esc(src)}" data-alt="${nome}" aria-label="Ver foto ${k + 2} de ${nome}"><img src="${esc(src)}" alt="" loading="lazy" decoding="async"></button></li>`).join('')}
        </ul>` : ''}
      </div>` : '';

  const precos = p.opcoes.length ? `
        <ul class="item-precos">${p.opcoes.map((o) => `
          <li><span class="opcao">${esc(o.nome)}</span><span class="pontos" aria-hidden="true"></span><span class="preco">${esc(o.preco)}</span></li>`).join('')}
        </ul>` : '';

  const sabores = p.sabores.length ? `
        <div class="item-bloco"><h4>Sabores</h4><ul class="sabores">${p.sabores.map((s) => `<li>${esc(s)}</li>`).join('')}</ul></div>` : '';

  const beneficios = p.beneficios.length ? `
        <div class="item-bloco"><h4>Benefícios</h4><ul class="beneficios">${p.beneficios.map((b) => `<li>${esc(b)}</li>`).join('')}</ul></div>` : '';

  return `
    <article class="item cor-${p.cor}${capa ? '' : ' sem-foto'}" id="produto-${p.id}">${fotos}
      <div class="item-corpo">
        <div class="item-cabeca">${p.selo ? `
          <p class="item-selo">${esc(p.selo)}</p>` : ''}
          <h3 class="item-nome">${nome}</h3>
          ${paragrafos(p.descricao, 'item-descricao')}
        </div>
        <div class="item-detalhes">${precos}${sabores}${beneficios}
          <a class="botao" href="${esc(wa(p.mensagem || `Olá! Quero pedir: ${p.nome}`))}" target="_blank" rel="noopener">${ICONE_WHATS}<span>Pedir ${nome}</span></a>
        </div>
      </div>
    </article>`;
}

// Fundo animado da abertura: ilustrações em traço dos produtos e do universo fit.
const ICONES = {
  folha: '<path d="M6 32C6 15 17 5 34 5c0 17-11 27-28 27"/><path d="M6 32L23 15"/>',
  shake: '<path d="M10 13h20l-3 23H13z"/><path d="M8 13c0-4 5-6 12-6s12 2 12 6"/><path d="M23 7l4-6"/><path d="M12 22h16"/>',
  garrafa: '<path d="M16 3h8v6l3 4v21a3 3 0 0 1-3 3h-8a3 3 0 0 1-3-3V13l3-4z"/><path d="M13 19h14v9H13z"/>',
  limao: '<circle cx="20" cy="20" r="15"/><circle cx="20" cy="20" r="11"/><path d="M20 9v22M9 20h22M12.2 12.2l15.6 15.6M27.8 12.2L12.2 27.8"/>',
  gota: '<path d="M20 5C14 13 10 19 10 25a10 10 0 0 0 20 0c0-6-4-12-10-20z"/><path d="M15 26a5 5 0 0 0 4 4"/>',
  hortela: '<path d="M20 37V13"/><path d="M20 24c-8 0-12-5-12-12 8 0 12 5 12 12z"/><path d="M20 18c0-7 4-12 12-12 0 7-4 12-12 12z"/>',
  morango: '<path d="M20 13c-8 0-12 5-11 11 1 7 6 13 11 13s10-6 11-13c1-6-3-11-11-11z"/><path d="M14 9l6 4 6-4M20 13V5"/><path d="M16 21h.01M24 21h.01M20 26h.01M15 29h.01M25 29h.01"/>',
  haltere: '<path d="M7 14v12M12 10v20M28 10v20M33 14v12M12 20h16"/>',
};
const FLUTUANTES = ['folha', 'shake', 'garrafa', 'limao', 'gota', 'hortela', 'morango', 'haltere', 'folha', 'garrafa', 'limao', 'shake'];

function fundoAbertura() {
  const simbolos = Object.entries(ICONES)
    .map(([nome, desenho]) => `<symbol id="ic-${nome}" viewBox="0 0 40 40">${desenho}</symbol>`).join('');
  const itens = FLUTUANTES
    .map((nome, i) => `<svg class="flutua f${i + 1}" focusable="false"><use href="#ic-${nome}"/></svg>`).join('');
  return `
  <div class="abertura-fundo" aria-hidden="true">
    <svg class="fundo-simbolos" width="0" height="0" focusable="false"><defs>${simbolos}</defs></svg>
    <span class="bolha b1"></span><span class="bolha b2"></span><span class="bolha b3"></span>
    ${itens}
  </div>`;
}

// Gera a página completa. Opções:
//   previa: true  → desliga a animação (usado no painel)
//   base: '/site/' → adiciona <base> para a prévia achar os arquivos
//   hoje: 'AAAA-MM-DD' → data usada para esconder promoção vencida
export function renderPagina(bruto, { previa = false, base = '', hoje = hojeISO() } = {}) {
  const c = sanitizar(bruto);
  const { marca, contato, site, inicio, promocao, sobre, rodape } = c;
  const produtos = c.produtos.filter((p) => p.visivel && p.nome);
  const wa = (msg) => linkWhatsapp(contato.whatsapp, msg || contato.mensagem);
  const nomeMarca = esc(marca.nome);
  const titulo = marca.slogan ? `${marca.nome} – ${marca.slogan}` : marca.nome;
  const descricao = site.descricao || inicio.texto || marca.slogan;
  const imagemCompartilhar = produtos.find((p) => p.imagens[0])?.imagens[0] || marca.logo;
  const promoVisivel = promocao.ativa && promocao.titulo && !(promocao.validade && promocao.validade < hoje);
  const sobreVisivel = sobre.ativa && (sobre.titulo || sobre.texto);
  const ano = Number(hoje.slice(0, 4)) || new Date().getFullYear();

  const marcaHtml = marca.logo
    ? `<img class="marca-logo" src="${esc(marca.logo)}" alt="${nomeMarca}">`
    : `<span class="marca-nome">${nomeMarca}</span>`;

  const info = [contato.cidade, contato.horario].filter(Boolean);

  const contatos = [
    whatsappValido(contato.whatsapp) && `<li><a href="${esc(wa())}" target="_blank" rel="noopener">WhatsApp ${esc(formatarWhatsapp(contato.whatsapp))}</a></li>`,
    contato.instagram && `<li><a href="https://www.instagram.com/${esc(contato.instagram)}/" target="_blank" rel="noopener">Instagram @${esc(contato.instagram)}</a></li>`,
    contato.endereco && `<li>${esc(contato.endereco)}</li>`,
    contato.cidade && `<li>${esc(contato.cidade)}</li>`,
    contato.horario && `<li>${esc(contato.horario)}</li>`,
  ].filter(Boolean);

  return `<!DOCTYPE html>
<html lang="pt-BR"${previa ? ' class="previa"' : ''}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">${base ? `
<base href="${esc(base)}">` : ''}
<title>${esc(titulo)}</title>
<meta name="description" content="${esc(descricao)}">
<meta name="theme-color" content="#1F4A2E">
<meta property="og:type" content="website">
<meta property="og:locale" content="pt_BR">
<meta property="og:site_name" content="${nomeMarca}">
<meta property="og:title" content="${esc(titulo)}">
<meta property="og:description" content="${esc(descricao)}">${site.url ? `
<meta property="og:url" content="${esc(site.url)}/">
<link rel="canonical" href="${esc(site.url)}/">` : ''}${site.url && imagemCompartilhar ? `
<meta property="og:image" content="${esc(site.url)}/${esc(imagemCompartilhar)}">` : ''}
<link rel="icon" href="favicon.svg" type="image/svg+xml">
<link rel="preload" href="fontes/marcellus.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="estilo.css">
<script src="app.js" defer></script>
</head>
<body>
<a class="pular" href="#cardapio">Pular para o cardápio</a>

<header class="topo">
  <div class="topo-dentro">
    <a class="marca" href="#inicio">${marcaHtml}${marca.slogan ? `<span class="marca-slogan">${esc(marca.slogan)}</span>` : ''}</a>
    <nav class="topo-nav" aria-label="Seções do site">
      <a href="#cardapio">Cardápio</a>${c.passos.length ? `
      <a href="#como-pedir">Como pedir</a>` : ''}${sobreVisivel ? `
      <a href="#sobre">Sobre</a>` : ''}
    </nav>
    <a class="botao botao-pequeno" href="${esc(wa())}" target="_blank" rel="noopener">${ICONE_WHATS}<span>WhatsApp</span></a>
  </div>
</header>

<main>
<section class="abertura${inicio.fundoAnimado ? ' com-fundo' : ''}" id="inicio">${inicio.fundoAnimado ? fundoAbertura() : ''}
  <div class="abertura-dentro">
    <figure class="copo">
      ${copo(produtos)}${inicio.legenda ? `
      <figcaption>${esc(inicio.legenda)}</figcaption>` : ''}
    </figure>
    <div class="abertura-texto">
      <h1>${esc(inicio.titulo || marca.nome)}</h1>
      ${paragrafos(inicio.texto, 'abertura-lead')}
      <div class="abertura-acoes">
        <a class="botao" href="${esc(wa())}" target="_blank" rel="noopener">${ICONE_WHATS}<span>${esc(inicio.botao || 'Pedir pelo WhatsApp')}</span></a>
        <a class="link-secundario" href="#cardapio">Ver o cardápio</a>
      </div>${info.length ? `
      <p class="abertura-info">${info.map((t) => `<span>${esc(t)}</span>`).join('')}</p>` : ''}
    </div>
  </div>
</section>
${promoVisivel ? `
<section class="promo" id="promocao" aria-labelledby="promo-titulo"${promocao.validade ? ` data-validade="${promocao.validade}"` : ''}>
  <div class="promo-dentro">
    <div class="promo-texto">
      <h2 id="promo-titulo">${esc(promocao.titulo)}</h2>
      ${paragrafos(promocao.texto)}${promocao.validade ? `
      <p class="promo-validade">Válida até ${dataLonga(promocao.validade)}.</p>` : ''}
    </div>${promocao.preco ? `
    <p class="promo-preco">${esc(promocao.preco)}</p>` : ''}
    <a class="botao botao-ouro" href="${esc(wa(promocao.mensagem || `Olá! Quero aproveitar a promoção: ${promocao.titulo}`))}" target="_blank" rel="noopener">${ICONE_WHATS}<span>${esc(promocao.botao || 'Quero aproveitar')}</span></a>
  </div>
</section>
` : ''}
<section class="cardapio" id="cardapio" aria-labelledby="cardapio-titulo">
  <div class="secao-dentro">
    <div class="secao-cabeca">
      <h2 id="cardapio-titulo">Cardápio</h2>
      <p>Toque em pedir e a mensagem já vai pronta para o WhatsApp${contato.atendente ? ` da ${esc(contato.atendente)}` : ''}.</p>
    </div>
    <div class="cardapio-itens cardapio-${c.cardapio.layout}">${produtos.length ? produtos.map((p, i) => itemCardapio(p, wa, i === 0)).join('') : `
      <p class="cardapio-vazio">O cardápio está sendo atualizado. Chame no WhatsApp para saber o que temos hoje.</p>`}
    </div>
  </div>
</section>
${c.passos.length ? `
<section class="passos" id="como-pedir" aria-labelledby="passos-titulo">
  <div class="secao-dentro">
    <h2 id="passos-titulo">Como pedir</h2>
    <ol class="passos-lista">${c.passos.map((s) => `
      <li>${s.titulo ? `<h3>${esc(s.titulo)}</h3>` : ''}${paragrafos(s.texto)}</li>`).join('')}
    </ol>
  </div>
</section>
` : ''}${sobreVisivel ? `
<section class="sobre" id="sobre" aria-labelledby="sobre-titulo">
  <div class="secao-dentro sobre-dentro${sobre.foto ? ' com-foto' : ''}">
    <div class="sobre-texto">
      <h2 id="sobre-titulo">${esc(sobre.titulo || `Sobre a ${marca.nome}`)}</h2>
      ${paragrafos(sobre.texto)}
    </div>${sobre.foto ? `
    <img class="sobre-foto" src="${esc(sobre.foto)}" alt="${esc(contato.atendente ? `${contato.atendente}, da ${marca.nome}` : marca.nome)}" loading="lazy" decoding="async">` : ''}
  </div>
</section>
` : ''}
</main>

<footer class="rodape" id="contato">
  <div class="secao-dentro rodape-dentro">
    <div class="rodape-marca">
      <p class="marca-nome">${nomeMarca}</p>${rodape.frase ? `
      <p class="rodape-frase">${esc(rodape.frase)}</p>` : ''}
    </div>${contatos.length ? `
    <div class="rodape-contato">
      <h2>Contato</h2>
      <ul>
        ${contatos.join('\n        ')}
      </ul>
    </div>` : ''}${rodape.aviso ? `
    <p class="rodape-aviso">${esc(rodape.aviso)}</p>` : ''}
    <p class="rodape-copy">© ${ano} ${nomeMarca}</p>
  </div>
</footer>

<dialog class="galeria" id="galeria" aria-label="Foto ampliada">
  <img class="galeria-img" src="data:," alt="">
  <div class="galeria-controles">
    <button type="button" class="galeria-anterior" aria-label="Foto anterior">‹</button>
    <button type="button" class="galeria-fechar">Fechar</button>
    <button type="button" class="galeria-proxima" aria-label="Próxima foto">›</button>
  </div>
</dialog>
</body>
</html>
`;
}
