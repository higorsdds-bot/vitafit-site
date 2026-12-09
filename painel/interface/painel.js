// Painel Vitafit — interface de edição.
import {
  renderPagina, CORES, slug, normalizarWhatsapp, whatsappValido, formatarWhatsapp, normalizarUrlSite,
} from '/painel/modelo/site.js';

const $ = (s) => document.querySelector(s);

const est = {
  c: null,          // conteúdo sendo editado (rascunho)
  salvo: '',        // JSON do último conteúdo salvo
  secao: 'contato',
  produto: null,    // id do produto aberto no editor
  tela: 'celular',
  salvando: false,
  publicando: false,
};

// ---------- utilidades ----------

function filhosDe(lista) {
  return lista.flat(Infinity).filter((f) => f != null && f !== false)
    .map((f) => (f instanceof Node ? f : document.createTextNode(String(f))));
}

function h(tag, props = {}, ...filhos) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (typeof v !== 'string' && k in el) el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...filhosDe(filhos));
  return el;
}

function trocar(el, ...filhos) {
  el.replaceChildren(...filhosDe(filhos));
  return el;
}

let contador = 0;
const novoCampoId = () => `campo-${++contador}`;
const novoId = () => Math.random().toString(36).slice(2, 8);
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

function aviso(msg, tipo = 'ok') {
  const el = h('div', { class: 'aviso' + (tipo === 'erro' ? ' erro' : '') }, msg);
  $('#avisos').append(el);
  setTimeout(() => el.remove(), tipo === 'erro' ? 9000 : 4500);
}

async function api(metodo, url, corpo, { fluxo = false } = {}) {
  const headers = { 'X-Painel': '1' };
  let body;
  if (corpo instanceof Blob) {
    body = corpo;
    headers['Content-Type'] = corpo.type || 'application/octet-stream';
  } else if (corpo !== undefined) {
    body = JSON.stringify(corpo);
    headers['Content-Type'] = 'application/json';
  }
  let r;
  try {
    r = await fetch(url, { method: metodo, headers, body, credentials: 'same-origin' });
  } catch {
    throw new Error('O painel não está respondendo. Confira se a janela preta do painel ainda está aberta.');
  }
  if (fluxo && r.ok) return r;
  const dados = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(dados.erro || `Algo deu errado (código ${r.status}).`);
  return dados;
}

// ---------- estado ----------

const sujo = () => !!est.c && JSON.stringify(est.c) !== est.salvo;

function atualizarEstado() {
  const s = sujo();
  const el = $('#estado');
  el.textContent = est.salvando ? 'Salvando…' : s ? 'Alterações não salvas' : 'Tudo salvo';
  el.classList.toggle('sujo', s);
  $('#btn-salvar').disabled = !s || est.salvando;
  $('#btn-descartar').hidden = !s || est.salvando;
}

function alterou() {
  atualizarEstado();
  agendarPrevia();
}

// ---------- prévia ----------

const iframe = $('#previa');
let previaPronta = false;
let relogioPrevia = 0;

function agendarPrevia() {
  clearTimeout(relogioPrevia);
  relogioPrevia = setTimeout(atualizarPrevia, 180);
}

function atualizarPrevia() {
  if (!previaPronta || !est.c) return;
  const doc = iframe.contentDocument;
  if (!doc || !doc.body) return;
  const novo = new DOMParser().parseFromString(renderPagina(est.c, { previa: true }), 'text/html');
  const rolagem = doc.scrollingElement ? doc.scrollingElement.scrollTop : 0;
  doc.body.replaceWith(doc.importNode(novo.body, true));
  doc.title = novo.title;
  if (doc.scrollingElement) doc.scrollingElement.scrollTop = rolagem;
  doc.dispatchEvent(new CustomEvent('conteudo-atualizado'));
}

// Rola só a prévia (scrollIntoView rolaria o painel inteiro junto).
function rolarPrevia(id, suave = true) {
  const doc = iframe.contentDocument;
  const alvo = id && doc?.getElementById(id);
  const rolavel = doc?.scrollingElement;
  if (!alvo || !rolavel) return;
  const topo = alvo.getBoundingClientRect().top + rolavel.scrollTop - 72;
  rolavel.scrollTo({ top: Math.max(0, topo), behavior: suave ? 'smooth' : 'auto' });
}

// Ao abrir o painel, a prévia já começa na parte que está sendo editada.
function posicionarPrevia() {
  if (!previaPronta || !est.c) return;
  const s = SECOES.find((x) => x && x.id === est.secao);
  const id = est.produto ? `produto-${est.produto}` : est.secao !== 'contato' ? s?.alvo : null;
  rolarPrevia(id, false);
}

function marcarPreviaPronta() {
  previaPronta = true;
  if (!est.c) return;
  atualizarPrevia();
  posicionarPrevia();
}
iframe.addEventListener('load', marcarPreviaPronta);
try {
  if (iframe.contentWindow?.location.pathname === '/site/previa.html'
    && iframe.contentDocument?.readyState === 'complete') marcarPreviaPronta();
} catch { /* ainda carregando */ }

function ajustarTela() {
  const moldura = $('#moldura');
  moldura.className = 'previa-moldura ' + est.tela;
  if (est.tela === 'computador') {
    const largura = 1280;
    const escala = moldura.clientWidth / largura;
    iframe.style.width = `${largura}px`;
    iframe.style.height = `${Math.ceil(moldura.clientHeight / escala)}px`;
    iframe.style.transform = `scale(${escala})`;
  } else {
    iframe.style.width = '';
    iframe.style.height = '';
    iframe.style.transform = '';
  }
}
new ResizeObserver(ajustarTela).observe($('#moldura'));

for (const botao of document.querySelectorAll('[data-tela]')) {
  botao.addEventListener('click', () => {
    est.tela = botao.dataset.tela;
    for (const b of document.querySelectorAll('[data-tela]')) b.setAttribute('aria-pressed', String(b === botao));
    ajustarTela();
  });
}

// ---------- campos ----------

function cabecalho(titulo, intro) {
  return [h('h1', {}, titulo), intro ? h('p', { class: 'intro' }, intro) : null];
}

function grupo(titulo, ...filhos) {
  return h('section', { class: 'grupo' }, h('h2', {}, titulo), ...filhos);
}

function campo({ rotulo, ajuda, obj, chave, tipo = 'text', linhas = 3, placeholder, max, valor, aoMudar }) {
  const id = novoCampoId();
  const props = { id, placeholder, 'aria-describedby': ajuda ? `${id}-ajuda` : null };
  const entrada = tipo === 'textarea' || tipo === 'lista'
    ? h('textarea', { ...props, rows: linhas })
    : h('input', { ...props, type: tipo, autocomplete: 'off', spellcheck: tipo === 'text' ? 'true' : 'false' });
  if (max) entrada.maxLength = max;
  const atual = obj[chave];
  entrada.value = valor !== undefined ? valor : tipo === 'lista' ? (atual || []).join('\n') : (atual ?? '');
  entrada.addEventListener('input', () => {
    obj[chave] = tipo === 'lista'
      ? entrada.value.split('\n').map((s) => s.trim()).filter(Boolean)
      : entrada.value;
    alterou();
    if (aoMudar) aoMudar(entrada.value);
  });
  return h('div', { class: 'campo' },
    h('label', { for: id }, rotulo),
    ajuda ? h('p', { class: 'ajuda', id: `${id}-ajuda` }, ajuda) : null,
    entrada);
}

function interruptor({ rotulo, obj, chave, aoMudar }) {
  const caixa = h('input', { type: 'checkbox' });
  caixa.checked = !!obj[chave];
  caixa.addEventListener('change', () => {
    obj[chave] = caixa.checked;
    alterou();
    if (aoMudar) aoMudar(caixa.checked);
  });
  return h('label', { class: 'interruptor' }, caixa, rotulo);
}

// ---------- fotos ----------

// Reduz a foto (no máximo 1600 px), remove dados escondidos (como localização do celular)
// e converte para JPG. PNG continua PNG quando a transparência importa (logo).
async function prepararImagem(arquivo, manterPng) {
  if (!/^image\/(jpeg|png|webp)$/.test(arquivo.type)) {
    throw new Error(`“${arquivo.name}” não é uma foto JPG, PNG ou WebP. Fotos de iPhone (HEIC) precisam ser convertidas antes.`);
  }
  let imagem;
  try {
    imagem = await createImageBitmap(arquivo);
  } catch {
    throw new Error(`Não foi possível abrir “${arquivo.name}”. O arquivo pode estar corrompido.`);
  }
  const escala = Math.min(1, 1600 / Math.max(imagem.width, imagem.height));
  const largura = Math.round(imagem.width * escala);
  const altura = Math.round(imagem.height * escala);
  const tela = h('canvas', { width: largura, height: altura });
  const ctx = tela.getContext('2d');
  const png = manterPng && arquivo.type === 'image/png';
  if (!png) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, largura, altura);
  }
  ctx.drawImage(imagem, 0, 0, largura, altura);
  imagem.close?.();
  const blob = await new Promise((ok) => tela.toBlob(ok, png ? 'image/png' : 'image/jpeg', 0.86));
  if (!blob) throw new Error('Não foi possível preparar a foto.');
  return blob;
}

function areaEnvio({ multiplo, nomeBase, manterPng, texto, aoEnviar }) {
  const id = novoCampoId();
  const entrada = h('input', { type: 'file', id, accept: 'image/jpeg,image/png,image/webp', multiple: multiplo });
  const dica = multiplo ? 'ou arraste as fotos para cá' : 'ou arraste a foto para cá';
  const situacao = h('span', {}, dica);
  const caixa = h('div', { class: 'envio' }, entrada, h('label', { for: id, class: 'btn btn-pequeno' }, texto), situacao);

  async function processar(lista) {
    const arquivos = [...lista].slice(0, multiplo ? 8 : 1);
    if (!arquivos.length) return;
    situacao.textContent = arquivos.length > 1 ? `Enviando ${arquivos.length} fotos…` : 'Enviando…';
    const caminhos = [];
    try {
      for (const arquivo of arquivos) {
        const blob = await prepararImagem(arquivo, manterPng);
        const { caminho } = await api('POST', `/api/imagem?nome=${encodeURIComponent(slug(nomeBase()) || 'foto')}`, blob);
        caminhos.push(caminho);
      }
    } catch (e) {
      aviso(e.message, 'erro');
    }
    situacao.textContent = dica;
    if (caminhos.length) aoEnviar(caminhos);
  }

  entrada.addEventListener('change', () => {
    processar(entrada.files);
    entrada.value = '';
  });
  caixa.addEventListener('dragover', (e) => {
    e.preventDefault();
    caixa.classList.add('arrastando');
  });
  caixa.addEventListener('dragleave', () => caixa.classList.remove('arrastando'));
  caixa.addEventListener('drop', (e) => {
    e.preventDefault();
    caixa.classList.remove('arrastando');
    processar(e.dataTransfer.files);
  });
  return caixa;
}

function campoImagem({ rotulo, ajuda, obj, chave, nomeBase, manterPng }) {
  const caixa = h('div', { class: 'campo' });
  const desenhar = () => trocar(caixa,
    h('span', { class: 'rotulo' }, rotulo),
    ajuda ? h('p', { class: 'ajuda' }, ajuda) : null,
    obj[chave] ? h('div', { class: 'fotos' },
      h('div', { class: 'foto foto-unica' },
        h('img', { src: `/site/${obj[chave]}`, alt: '' }),
        h('button', {
          type: 'button',
          class: 'link-acao perigo',
          onclick: () => { obj[chave] = ''; desenhar(); alterou(); },
        }, 'Remover'))) : null,
    areaEnvio({
      multiplo: false,
      nomeBase: () => nomeBase,
      manterPng,
      texto: obj[chave] ? 'Trocar foto' : 'Escolher foto',
      aoEnviar: ([caminho]) => { obj[chave] = caminho; desenhar(); alterou(); },
    }));
  desenhar();
  return caixa;
}

function gerenciadorFotos(p) {
  const caixa = h('div', {});
  const desenhar = () => trocar(caixa,
    h('p', { class: 'ajuda' }, 'A primeira foto é a capa. No site, o cliente toca na foto para ver em tamanho grande.'),
    p.imagens.length ? h('ul', { class: 'fotos' }, p.imagens.map((src, i) => h('li', { class: 'foto' },
      h('img', { src: `/site/${src}`, alt: `Foto ${i + 1}` }),
      i === 0
        ? h('span', { class: 'foto-capa' }, 'Capa')
        : h('button', {
          type: 'button',
          class: 'link-acao',
          onclick: () => { p.imagens.unshift(...p.imagens.splice(i, 1)); desenhar(); alterou(); },
        }, 'Usar como capa'),
      h('button', {
        type: 'button',
        class: 'link-acao perigo',
        onclick: () => { p.imagens.splice(i, 1); desenhar(); alterou(); },
      }, 'Remover')))) : h('p', { class: 'nota' }, 'Este produto ainda não tem foto.'),
    p.imagens.length < 8 ? areaEnvio({
      multiplo: true,
      nomeBase: () => p.nome,
      texto: 'Adicionar fotos',
      aoEnviar: (caminhos) => { p.imagens.push(...caminhos.slice(0, 8 - p.imagens.length)); desenhar(); alterou(); },
    }) : h('p', { class: 'ajuda' }, 'Limite de 8 fotos por produto.'));
  desenhar();
  return caixa;
}

// ---------- seções ----------

const SECOES = [
  { id: 'contato', nome: 'Marca e contato', alvo: 'inicio', montar: montarContato },
  { id: 'inicio', nome: 'Abertura', alvo: 'inicio', montar: montarInicio },
  { id: 'promocao', nome: 'Promoção', alvo: 'promocao', montar: montarPromocao },
  { id: 'cardapio', nome: 'Cardápio', alvo: 'cardapio', montar: montarCardapio },
  { id: 'passos', nome: 'Como pedir', alvo: 'como-pedir', montar: montarPassos },
  { id: 'sobre', nome: 'Sobre', alvo: 'sobre', montar: montarSobre },
  { id: 'rodape', nome: 'Rodapé', alvo: 'contato', montar: montarRodape },
  null,
  { id: 'versoes', nome: 'Versões salvas', montar: montarVersoes },
  { id: 'publicacao', nome: 'Publicação', montar: montarPublicacao },
];

function montarMenu() {
  const faltaWhats = !whatsappValido(normalizarWhatsapp(est.c.contato.whatsapp));
  trocar($('#menu'), SECOES.map((s) => {
    if (!s) return h('hr');
    const pendente = s.id === 'contato' && faltaWhats;
    return h('button', {
      type: 'button',
      class: 'menu-item',
      'aria-current': s.id === est.secao ? 'page' : null,
      'aria-label': pendente ? `${s.nome} (falta o número do WhatsApp)` : null,
      onclick: () => abrirSecao(s.id),
    }, s.nome, pendente ? h('span', { class: 'pendente', title: 'Falta o número do WhatsApp', 'aria-hidden': 'true' }, '!') : null);
  }));
}

function montarEditor() {
  const s = SECOES.find((x) => x && x.id === est.secao);
  trocar($('#editor'), s.montar());
}

function abrirSecao(id, { produto = null } = {}) {
  est.secao = id;
  est.produto = produto;
  history.replaceState(null, '', `#${id}${produto ? `/${produto}` : ''}`);
  montarMenu();
  montarEditor();
  const editor = $('#editor');
  editor.scrollTop = 0;
  window.scrollTo({ top: 0 });
  editor.focus({ preventScroll: true });
  const s = SECOES.find((x) => x && x.id === id);
  rolarPrevia(produto ? `produto-${produto}` : s.alvo);
}

function montarContato() {
  const { marca, contato, site } = est.c;
  const nota = h('p', { class: 'nota' });
  const atualizarNota = (valor) => {
    const d = normalizarWhatsapp(valor);
    if (whatsappValido(d)) {
      nota.className = 'nota';
      nota.textContent = `Os botões vão abrir uma conversa com ${formatarWhatsapp(d)}.`;
    } else {
      nota.className = 'nota erro';
      nota.textContent = d
        ? 'Número incompleto. Digite com DDD, por exemplo (93) 99123-4567.'
        : 'Sem o número, os botões de pedido não funcionam e o site não pode ser publicado.';
    }
    montarMenu();
  };
  const numero = normalizarWhatsapp(contato.whatsapp);
  const whats = campo({
    rotulo: 'Número do WhatsApp',
    ajuda: 'Com DDD. Pode digitar do jeito que preferir, com ou sem traços.',
    obj: contato,
    chave: 'whatsapp',
    tipo: 'tel',
    valor: whatsappValido(numero) ? formatarWhatsapp(numero) : contato.whatsapp,
    aoMudar: atualizarNota,
  });
  whats.append(nota);
  atualizarNota(contato.whatsapp);

  return [
    ...cabecalho('Marca e contato', 'Aparece no topo do site, nos botões de pedido e no rodapé.'),
    grupo('WhatsApp',
      whats,
      campo({
        rotulo: 'Mensagem que já vai escrita',
        ajuda: 'Usada pelos botões gerais. Cada produto pode ter a própria mensagem.',
        obj: contato, chave: 'mensagem', tipo: 'textarea', linhas: 2, max: 300,
      }),
      campo({
        rotulo: 'Nome de quem atende',
        ajuda: 'Aparece em “a mensagem já vai pronta para o WhatsApp da …”. Deixe vazio para não mostrar.',
        obj: contato, chave: 'atendente', max: 40,
      })),
    grupo('Marca',
      campo({ rotulo: 'Nome da marca', obj: marca, chave: 'nome', max: 40 }),
      campo({ rotulo: 'Slogan', obj: marca, chave: 'slogan', max: 80, placeholder: 'Nutrição e bem-estar' }),
      campoImagem({
        rotulo: 'Logo (opcional)',
        ajuda: 'Se enviar um logo, ele aparece no topo no lugar do nome escrito. Prefira PNG com fundo transparente.',
        obj: marca, chave: 'logo', nomeBase: 'logo', manterPng: true,
      })),
    grupo('Onde e quando',
      campo({ rotulo: 'Cidade', obj: contato, chave: 'cidade', max: 80, placeholder: 'Ex.: Itaituba – PA' }),
      campo({ rotulo: 'Endereço ou ponto de retirada (opcional)', obj: contato, chave: 'endereco', max: 160 }),
      campo({ rotulo: 'Horário de atendimento', obj: contato, chave: 'horario', max: 120, placeholder: 'Ex.: Segunda a sábado, das 7h às 19h' }),
      campo({ rotulo: 'Instagram (opcional)', ajuda: 'Só o nome de usuário, com ou sem @.', obj: contato, chave: 'instagram', max: 80 })),
    grupo('Compartilhamento',
      campo({
        rotulo: 'Endereço do site',
        ajuda: 'Ex.: https://vitafit.com.br. Faz a foto aparecer quando o link do site é enviado no WhatsApp.',
        obj: site, chave: 'url', tipo: 'url', max: 200,
      }),
      campo({
        rotulo: 'Resumo do site',
        ajuda: 'Texto que aparece no Google e na prévia do link no WhatsApp.',
        obj: site, chave: 'descricao', tipo: 'textarea', linhas: 2, max: 200,
      })),
  ];
}

function montarInicio() {
  const i = est.c.inicio;
  return [
    ...cabecalho('Abertura', 'A primeira coisa que o cliente vê ao abrir o site.'),
    interruptor({ rotulo: 'Fundo animado (ilustrações de shake, detox, frutas e folhas flutuando)', obj: i, chave: 'fundoAnimado' }),
    grupo('Textos',
      campo({ rotulo: 'Título', obj: i, chave: 'titulo', max: 80 }),
      campo({ rotulo: 'Texto de apresentação', obj: i, chave: 'texto', tipo: 'textarea', linhas: 4, max: 400 }),
      campo({ rotulo: 'Texto do botão', obj: i, chave: 'botao', max: 40, placeholder: 'Pedir pelo WhatsApp' }),
      campo({
        rotulo: 'Frase embaixo do copo',
        ajuda: 'Aparece no computador, embaixo do desenho do copo. O copo tem uma camada para cada bebida do cardápio, na cor escolhida para ela.',
        obj: i, chave: 'legenda', max: 100,
      })),
  ];
}

function montarPromocao() {
  const p = est.c.promocao;
  return [
    ...cabecalho('Promoção', 'Uma faixa verde em destaque logo abaixo da abertura.'),
    interruptor({ rotulo: 'Mostrar promoção no site', obj: p, chave: 'ativa' }),
    grupo('Oferta',
      campo({ rotulo: 'Título', obj: p, chave: 'titulo', max: 80, placeholder: 'Ex.: Kit Detox 5 Dias' }),
      campo({ rotulo: 'Texto', obj: p, chave: 'texto', tipo: 'textarea', linhas: 2, max: 300 }),
      campo({ rotulo: 'Preço em destaque', obj: p, chave: 'preco', max: 30, placeholder: 'Ex.: R$ 50' }),
      campo({
        rotulo: 'Válida até (opcional)',
        ajuda: 'Depois desse dia a promoção some sozinha do site, mesmo sem publicar de novo.',
        obj: p, chave: 'validade', tipo: 'date',
      })),
    grupo('Botão',
      campo({ rotulo: 'Texto do botão', obj: p, chave: 'botao', max: 40, placeholder: 'Quero aproveitar' }),
      campo({ rotulo: 'Mensagem que vai para o WhatsApp', obj: p, chave: 'mensagem', tipo: 'textarea', linhas: 2, max: 300 })),
  ];
}

function montarCardapio() {
  if (est.produto) {
    const p = est.c.produtos.find((x) => x.id === est.produto);
    if (p) return montarProduto(p);
    est.produto = null;
  }
  const ps = est.c.produtos;

  const mover = (i, d) => {
    const j = i + d;
    if (j < 0 || j >= ps.length) return;
    [ps[i], ps[j]] = [ps[j], ps[i]];
    montarEditor();
    alterou();
    document.querySelectorAll('.produto-linha')[j]?.querySelector(d < 0 ? '[data-mover="-1"]' : '[data-mover="1"]')?.focus();
  };

  const linhas = ps.map((p, i) => {
    const mini = p.imagens[0]
      ? h('img', { class: 'produto-mini', src: `/site/${p.imagens[0]}`, alt: '' })
      : h('span', { class: 'produto-mini' });
    mini.style.setProperty('--cor', CORES[p.cor]?.hex || '');
    const resumo = !p.visivel ? 'Escondido do site'
      : !p.nome ? 'Sem nome (não aparece no site)'
        : [p.opcoes.length ? plural(p.opcoes.length, 'preço', 'preços') : 'sem preço',
          p.sabores.length ? plural(p.sabores.length, 'sabor', 'sabores') : '',
          plural(p.imagens.length, 'foto', 'fotos')].filter(Boolean).join(', ');
    return h('li', { class: 'produto-linha' + (p.visivel ? '' : ' escondido') },
      mini,
      h('div', { class: 'produto-info' }, h('strong', {}, p.nome || 'Produto sem nome'), h('span', {}, resumo)),
      h('div', { class: 'produto-acoes' },
        h('button', { type: 'button', class: 'btn-icone', 'data-mover': '-1', title: 'Subir', 'aria-label': `Subir ${p.nome}`, disabled: i === 0, onclick: () => mover(i, -1) }, '↑'),
        h('button', { type: 'button', class: 'btn-icone', 'data-mover': '1', title: 'Descer', 'aria-label': `Descer ${p.nome}`, disabled: i === ps.length - 1, onclick: () => mover(i, 1) }, '↓'),
        h('button', { type: 'button', class: 'btn btn-pequeno', onclick: () => abrirSecao('cardapio', { produto: p.id }) }, 'Editar')));
  });

  return [
    ...cabecalho('Cardápio', 'A ordem aqui é a ordem do site. Produtos escondidos ficam guardados, mas não aparecem para os clientes.'),
    seletorLayout(),
    ps.length ? h('ol', { class: 'lista-produtos' }, linhas) : h('p', { class: 'nota' }, 'O cardápio está vazio. Adicione o primeiro produto.'),
    h('button', { type: 'button', class: 'btn btn-principal', onclick: novoProduto }, 'Adicionar produto'),
  ];
}

function seletorLayout() {
  est.c.cardapio = est.c.cardapio || { layout: 'grade' };
  const nome = `layout-${novoId()}`;
  const opcoes = [
    ['grade', 'Dois por linha', 'Cartões lado a lado, foto pequena ao lado do nome.'],
    ['lista', 'Um por linha', 'Cada produto ocupa a largura toda, com foto grande.'],
  ];
  return h('section', { class: 'grupo' },
    h('h2', {}, 'Como mostrar os produtos no computador'),
    h('div', { class: 'layouts' }, opcoes.map(([valor, titulo, descricao]) => {
      const radio = h('input', { type: 'radio', name: nome, value: valor });
      radio.checked = (est.c.cardapio.layout || 'grade') === valor;
      radio.addEventListener('change', () => {
        est.c.cardapio.layout = valor;
        alterou();
        setTimeout(() => rolarPrevia('cardapio'), 250);
      });
      return h('label', { class: 'layout-opcao' }, radio, h('span', {}, h('strong', {}, titulo), h('small', {}, descricao)));
    })),
    h('p', { class: 'ajuda' }, 'No celular os produtos sempre aparecem um embaixo do outro.'));
}

function novoProduto() {
  const p = {
    id: `produto-${novoId()}`, visivel: true, nome: '', selo: '', descricao: '', cor: 'folha',
    imagens: [], opcoes: [], sabores: [], beneficios: [], mensagem: '',
  };
  est.c.produtos.push(p);
  alterou();
  abrirSecao('cardapio', { produto: p.id });
  $('#editor input[type="text"]')?.focus();
}

function removerProduto(p) {
  const nome = p.nome || 'este produto';
  if (!confirm(`Remover “${nome}” do cardápio?\n\nSe ainda não salvou, dá para desfazer em “Descartar alterações”. Depois de salvo, dá para recuperar em “Versões salvas”.`)) return;
  est.c.produtos = est.c.produtos.filter((x) => x !== p);
  alterou();
  abrirSecao('cardapio');
  aviso(`“${nome}” foi removido. Clique em Salvar para confirmar.`);
}

function seletorCor(p) {
  const nome = `cor-${novoId()}`;
  return h('div', { class: 'campo' },
    h('fieldset', { class: 'cores' },
      h('legend', {}, 'Cor da bebida'),
      Object.entries(CORES).map(([chave, cor]) => {
        const radio = h('input', { type: 'radio', name: nome, value: chave });
        radio.checked = p.cor === chave;
        radio.addEventListener('change', () => { p.cor = chave; alterou(); });
        return h('label', { class: 'cor-opcao' }, radio, h('span', {}, h('i', { style: { background: cor.hex } }), cor.nome));
      })),
    h('p', { class: 'ajuda' }, 'Aparece na gota ao lado do nome, nos detalhes do produto e na camada dele no copo do topo do site.'));
}

function editorOpcoes(p) {
  const caixa = h('div', {});
  const desenhar = (focarUltima) => {
    const linhas = p.opcoes.map((o, i) => {
      const nome = h('input', { type: 'text', 'aria-label': `Opção ${i + 1}`, placeholder: 'Ex.: Tradicional, sem sabor' });
      const preco = h('input', { type: 'text', 'aria-label': `Preço da opção ${i + 1}`, placeholder: 'R$ 0,00' });
      nome.value = o.nome || '';
      preco.value = o.preco || '';
      nome.maxLength = 80;
      preco.maxLength = 30;
      nome.addEventListener('input', () => { o.nome = nome.value; alterou(); });
      preco.addEventListener('input', () => { o.preco = preco.value; alterou(); });
      return h('div', { class: 'opcao-linha' }, nome, preco,
        h('button', {
          type: 'button', class: 'btn-icone', title: 'Remover', 'aria-label': `Remover opção ${i + 1}`,
          onclick: () => { p.opcoes.splice(i, 1); desenhar(); alterou(); },
        }, '×'));
    });
    trocar(caixa,
      h('p', { class: 'ajuda' }, 'Cada linha vira um item com preço no cardápio. Sem nenhuma linha, o produto aparece sem preço.'),
      linhas.length ? h('div', { class: 'opcoes-lista' }, linhas) : null,
      h('button', {
        type: 'button', class: 'btn btn-pequeno',
        onclick: () => { p.opcoes.push({ nome: '', preco: '' }); desenhar(true); alterou(); },
      }, 'Adicionar preço'));
    if (focarUltima) caixa.querySelector('.opcao-linha:last-child input')?.focus();
  };
  desenhar();
  return caixa;
}

function montarProduto(p) {
  const titulo = h('h1', {}, p.nome || 'Novo produto');
  return [
    h('button', { type: 'button', class: 'voltar', onclick: () => abrirSecao('cardapio') }, '‹ Voltar para o cardápio'),
    titulo,
    h('p', { class: 'intro' }, 'As mudanças aparecem na prévia ao lado enquanto você digita.'),
    interruptor({ rotulo: 'Mostrar este produto no site', obj: p, chave: 'visivel' }),
    grupo('Informações',
      campo({ rotulo: 'Nome', obj: p, chave: 'nome', max: 80, aoMudar: (v) => { titulo.textContent = v || 'Novo produto'; } }),
      campo({ rotulo: 'Etiqueta (opcional)', ajuda: 'Um destaque curto, como “Mais pedido” ou “Novidade”.', obj: p, chave: 'selo', max: 30 }),
      campo({ rotulo: 'Descrição', obj: p, chave: 'descricao', tipo: 'textarea', linhas: 4, max: 700 }),
      seletorCor(p)),
    grupo('Fotos', gerenciadorFotos(p)),
    grupo('Preços', editorOpcoes(p)),
    grupo('Sabores e benefícios',
      campo({ rotulo: 'Sabores', ajuda: 'Um sabor por linha. Deixe vazio se não tiver.', obj: p, chave: 'sabores', tipo: 'lista', linhas: 5 }),
      campo({ rotulo: 'Benefícios', ajuda: 'Um benefício por linha.', obj: p, chave: 'beneficios', tipo: 'lista', linhas: 5 })),
    grupo('WhatsApp',
      campo({
        rotulo: 'Mensagem do botão “Pedir”',
        ajuda: 'Texto que já aparece escrito no WhatsApp quando o cliente toca em pedir.',
        obj: p, chave: 'mensagem', tipo: 'textarea', linhas: 2, max: 300,
        placeholder: `Olá! Quero pedir: ${p.nome || 'este produto'}`,
      })),
    h('div', { class: 'zona-remover' },
      h('button', { type: 'button', class: 'btn btn-perigo', onclick: () => removerProduto(p) }, 'Remover produto')),
  ];
}

function montarPassos() {
  const ps = est.c.passos;
  return [
    ...cabecalho('Como pedir', 'Os passos aparecem numerados no site, nesta ordem. Sem nenhum passo, a seção não aparece.'),
    ps.map((s, i) => h('section', { class: 'grupo passo' },
      h('div', { class: 'passo-topo' },
        h('h2', {}, `Passo ${i + 1}`),
        h('button', {
          type: 'button', class: 'link-acao perigo',
          onclick: () => { ps.splice(i, 1); montarEditor(); alterou(); },
        }, 'Remover passo')),
      campo({ rotulo: 'Título', obj: s, chave: 'titulo', max: 60 }),
      campo({ rotulo: 'Texto', obj: s, chave: 'texto', tipo: 'textarea', linhas: 2, max: 240 }))),
    ps.length < 5 ? h('button', {
      type: 'button', class: 'btn',
      onclick: () => { ps.push({ titulo: '', texto: '' }); montarEditor(); alterou(); },
    }, 'Adicionar passo') : null,
  ];
}

function montarSobre() {
  const s = est.c.sobre;
  return [
    ...cabecalho('Sobre', 'Um espaço para contar quem está por trás da marca.'),
    interruptor({ rotulo: 'Mostrar esta seção no site', obj: s, chave: 'ativa' }),
    grupo('Conteúdo',
      campo({ rotulo: 'Título', obj: s, chave: 'titulo', max: 80 }),
      campo({ rotulo: 'Texto', ajuda: 'Deixe uma linha em branco para começar um novo parágrafo.', obj: s, chave: 'texto', tipo: 'textarea', linhas: 8, max: 2000 }),
      campoImagem({ rotulo: 'Foto (opcional)', ajuda: 'Uma foto sua ou do espaço deixa o site mais próximo. Formato em pé fica melhor.', obj: s, chave: 'foto', nomeBase: 'sobre' })),
  ];
}

function montarRodape() {
  const r = est.c.rodape;
  return [
    ...cabecalho('Rodapé', 'A faixa verde no fim da página. O contato é preenchido automaticamente com os dados de “Marca e contato”.'),
    grupo('Textos',
      campo({ rotulo: 'Frase', obj: r, chave: 'frase', max: 120 }),
      campo({
        rotulo: 'Aviso sobre saúde',
        ajuda: 'Recomendado para produtos de nutrição: deixa claro que o site não substitui orientação profissional.',
        obj: r, chave: 'aviso', tipo: 'textarea', linhas: 5, max: 600,
      })),
  ];
}

function dataDaVersao(nome) {
  const m = /conteudo_(\d{4})-(\d{2})-(\d{2})_(\d{2})-(\d{2})/.exec(nome);
  return m ? `Como estava até ${m[3]}/${m[2]}/${m[1]}, ${m[4]}h${m[5]}` : nome;
}

async function abrirVersao(nome) {
  if (sujo() && !confirm('Você tem alterações não salvas. Abrir esta versão vai substituí-las. Continuar?')) return;
  try {
    const { conteudo } = await api('GET', `/api/versoes/${encodeURIComponent(nome)}`);
    est.c = conteudo;
    montarMenu();
    alterou();
    aviso('Versão aberta na prévia. Clique em Salvar para voltar a usá-la.');
  } catch (e) {
    aviso(e.message, 'erro');
  }
}

function montarVersoes() {
  const caixa = h('div', {}, h('p', { class: 'nota' }, 'Carregando…'));
  api('GET', '/api/versoes').then(({ versoes }) => {
    if (!versoes.length) {
      trocar(caixa, h('p', { class: 'nota' }, 'Ainda não há versões anteriores. Cada vez que você salva, a versão anterior fica guardada aqui.'));
      return;
    }
    trocar(caixa, h('ul', { class: 'versoes' }, versoes.map((nome) => h('li', {},
      h('span', {}, dataDaVersao(nome)),
      h('button', { type: 'button', class: 'btn btn-pequeno', onclick: () => abrirVersao(nome) }, 'Abrir')))));
  }).catch((e) => trocar(caixa, h('p', { class: 'nota erro' }, e.message)));
  return [
    ...cabecalho('Versões salvas', 'Toda vez que você salva, a versão anterior fica guardada aqui (as 60 mais recentes). Abrir uma versão não apaga nada: ela aparece na prévia e só passa a valer quando você clicar em Salvar.'),
    caixa,
  ];
}

function montarPublicacao() {
  const caixa = h('div', {}, h('p', { class: 'nota' }, 'Carregando…'));
  api('GET', '/api/config').then((cfg) => {
    const dados = { projeto: cfg.projeto, contaId: cfg.contaId, token: '' };
    const salvarConfig = async (extra = {}) => {
      try {
        await api('PUT', '/api/config', { ...dados, ...extra });
        aviso('Configuração de publicação salva.');
        montarEditor();
      } catch (e) {
        aviso(e.message, 'erro');
      }
    };
    trocar(caixa,
      grupo('Cloudflare Pages',
        campo({
          rotulo: 'Nome do projeto',
          ajuda: 'Só letras minúsculas, números e hífen. Vira o endereço gratuito do site: nome.pages.dev',
          obj: dados, chave: 'projeto', placeholder: 'vitafit', max: 57,
        }),
        campo({
          rotulo: 'ID da conta (Account ID)',
          ajuda: 'No Cloudflare, aparece em “Workers & Pages”, na coluna da direita. São 32 letras e números.',
          obj: dados, chave: 'contaId', max: 32,
        }),
        campo({
          rotulo: 'Token de acesso (API Token)',
          ajuda: cfg.temToken
            ? 'Já existe um token guardado neste computador. Preencha só se quiser trocar.'
            : 'Crie em Cloudflare › My Profile › API Tokens, com a permissão “Account › Cloudflare Pages › Edit”.',
          obj: dados, chave: 'token', tipo: 'password', max: 200,
        }),
        h('div', { class: 'campo' },
          h('button', { type: 'button', class: 'btn btn-principal', onclick: () => salvarConfig() }, 'Salvar configuração'),
          cfg.temToken ? ' ' : null,
          cfg.temToken ? h('button', {
            type: 'button', class: 'link-acao perigo',
            onclick: () => confirm('Apagar o token guardado neste computador?') && salvarConfig({ apagarToken: true }),
          }, 'Apagar token guardado') : null)),
      grupo('Sem token: entrar pelo navegador',
        h('p', { class: 'ajuda' }, 'Alternativa ao token. Abre a página do Cloudflare para entrar na conta e autorizar este computador. Só precisa fazer uma vez.'),
        h('div', { class: 'campo' },
          h('button', { type: 'button', class: 'btn', onclick: entrarCloudflare }, 'Entrar no Cloudflare pelo navegador'))),
      cfg.endereco ? h('p', { class: 'nota' }, 'Endereço gratuito do site: ',
        h('a', { href: cfg.endereco, target: '_blank', rel: 'noopener' }, cfg.endereco)) : null);
  }).catch((e) => trocar(caixa, h('p', { class: 'nota erro' }, e.message)));
  return [
    ...cabecalho('Publicação', 'Configuração feita uma vez só, normalmente por quem montou o site. Esses dados ficam guardados apenas neste computador e nunca vão para o site.'),
    caixa,
  ];
}

// ---------- ações ----------

async function salvar() {
  if (est.salvando || !est.c) return false;
  est.salvando = true;
  atualizarEstado();
  try {
    const { conteudo } = await api('PUT', '/api/conteudo', { conteudo: est.c });
    est.c = conteudo;
    est.salvo = JSON.stringify(conteudo);
    const editor = $('#editor');
    const rolagem = editor.scrollTop;
    montarMenu();
    montarEditor();
    editor.scrollTop = rolagem;
    atualizarPrevia();
    aviso('Alterações salvas. Para aparecerem no site, clique em “Publicar no site”.');
    return true;
  } catch (e) {
    aviso(e.message, 'erro');
    return false;
  } finally {
    est.salvando = false;
    atualizarEstado();
  }
}

function descartar() {
  if (!confirm('Descartar as alterações que ainda não foram salvas?')) return;
  est.c = JSON.parse(est.salvo);
  if (est.produto && !est.c.produtos.some((p) => p.id === est.produto)) est.produto = null;
  montarMenu();
  montarEditor();
  alterou();
}

const dlg = $('#dlg-publicar');
dlg.addEventListener('cancel', (e) => {
  if ($('#pub-fechar').disabled) e.preventDefault();
});
$('#pub-fechar').addEventListener('click', () => dlg.close());

async function executarFluxo(url, { titulo, aguarde, sucesso, falha }) {
  const status = $('#pub-status');
  const log = $('#pub-log');
  const fechar = $('#pub-fechar');
  $('#pub-titulo').textContent = titulo;
  status.className = 'pub-status';
  status.textContent = aguarde;
  log.textContent = '';
  $('#pub-detalhes').open = false;
  fechar.disabled = true;
  dlg.showModal();
  let fim = { ok: false };
  try {
    const r = await api('POST', url, {}, { fluxo: true });
    const leitor = r.body.getReader();
    const decodificador = new TextDecoder();
    let tudo = '';
    for (;;) {
      const { value, done } = await leitor.read();
      if (done) break;
      tudo += decodificador.decode(value, { stream: true });
      log.textContent = tudo.split('@@FIM@@')[0];
      log.scrollTop = log.scrollHeight;
    }
    const final = tudo.split('@@FIM@@')[1];
    if (final) fim = JSON.parse(final.trim());
    status.classList.add(fim.ok ? 'ok' : 'erro');
    trocar(status, fim.ok ? sucesso(fim) : falha(fim));
    if (!fim.ok) $('#pub-detalhes').open = true;
  } catch (e) {
    status.classList.add('erro');
    status.textContent = e.message;
  } finally {
    fechar.disabled = false;
    fechar.focus();
  }
  return fim;
}

async function publicar() {
  if (est.publicando || !est.c) return;
  if (!whatsappValido(normalizarWhatsapp(est.c.contato.whatsapp))) {
    aviso('Preencha o número do WhatsApp antes de publicar.', 'erro');
    abrirSecao('contato');
    return;
  }
  if (sujo() && !(await salvar())) return;
  est.publicando = true;
  $('#btn-publicar').disabled = true;
  try {
    await executarFluxo('/api/publicar', {
      titulo: 'Publicando o site',
      aguarde: 'Enviando o site para o Cloudflare. Costuma levar menos de um minuto.',
      sucesso: (f) => {
        const endereco = normalizarUrlSite(est.c.site.url) || f.endereco;
        return ['Site publicado. Em até um minuto as mudanças aparecem em ',
          h('a', { href: endereco, target: '_blank', rel: 'noopener' }, endereco), '.'];
      },
      falha: (f) => (f.dica === 'login'
        ? 'O Cloudflare não reconheceu o acesso. Confira o token em “Publicação” ou use “Entrar no Cloudflare pelo navegador”.'
        : 'A publicação não terminou e o site no ar continua como estava. Os detalhes abaixo ajudam a entender o motivo.'),
    });
  } finally {
    est.publicando = false;
    $('#btn-publicar').disabled = false;
  }
}

async function entrarCloudflare() {
  await executarFluxo('/api/cloudflare/entrar', {
    titulo: 'Entrar no Cloudflare',
    aguarde: 'Uma página do Cloudflare vai abrir no navegador. Entre na conta e clique em “Allow”. Depois volte para cá.',
    sucesso: () => 'Pronto. Este computador já pode publicar o site.',
    falha: () => 'O login não foi concluído. Tente de novo ou use um token.',
  });
}

async function fecharPainel() {
  if (sujo() && !confirm('Há alterações não salvas. Fechar o painel mesmo assim?')) return;
  try {
    await api('POST', '/api/encerrar', {});
  } catch { /* já fechado */ }
  est.c = null;
  trocar(document.body, h('main', { class: 'fechado' },
    h('h1', {}, 'Painel fechado'),
    h('p', {}, 'Pode fechar esta aba. Para abrir de novo, use o atalho “ABRIR PAINEL” na pasta do site.')));
}

// ---------- início ----------

$('#btn-salvar').addEventListener('click', salvar);
$('#btn-publicar').addEventListener('click', publicar);
$('#btn-fechar').addEventListener('click', fecharPainel);
$('#btn-descartar').addEventListener('click', descartar);

document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
    e.preventDefault();
    if (sujo()) salvar();
  }
});

// Evita que uma foto solta fora da área de envio abra no lugar do painel.
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => e.preventDefault());

window.addEventListener('beforeunload', (e) => {
  if (sujo()) {
    e.preventDefault();
    e.returnValue = '';
  }
});

async function iniciar() {
  try {
    const { conteudo } = await api('GET', '/api/conteudo');
    est.c = conteudo;
    est.salvo = JSON.stringify(conteudo);
  } catch (e) {
    trocar($('#editor'), h('p', { class: 'nota erro' }, e.message));
    return;
  }
  const [secao, produto] = location.hash.slice(1).split('/');
  if (SECOES.some((s) => s && s.id === secao)) {
    est.secao = secao;
    est.produto = secao === 'cardapio' && produto ? produto : null;
  }
  montarMenu();
  montarEditor();
  atualizarEstado();
  atualizarPrevia();
  posicionarPrevia();
  ajustarTela();
}

iniciar();
