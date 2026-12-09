// Painel da Vitafit — servidor local.
//
// Roda somente neste computador (endereço 127.0.0.1, inacessível pela rede).
// Cada vez que abre, gera uma chave nova; só o navegador aberto pelo atalho
// recebe essa chave. O site publicado continua 100% estático.
//
// Uso:
//   node painel/servidor.js              abre o painel no navegador
//   node painel/servidor.js --gerar      só gera site/index.html e sai

import http from 'node:http';
import { promises as fs, createReadStream, existsSync, readFileSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { renderPagina, sanitizar, imagensUsadas, whatsappValido, slug } from './modelo/site.js';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, '..');
const SITE = path.join(RAIZ, 'site');
const IMAGENS = path.join(SITE, 'imagens');
const INTERFACE = path.join(AQUI, 'interface');
const MODELO = path.join(AQUI, 'modelo');
const DADOS = path.join(AQUI, 'dados');
const ARQ_CONTEUDO = path.join(DADOS, 'conteudo.json');
const VERSOES = path.join(DADOS, 'versoes');
const LIXEIRA = path.join(DADOS, 'lixeira');
const ARQ_CONFIG = path.join(AQUI, 'config.local.json');
const ARQ_SESSAO = path.join(DADOS, '.sessao.json'); // painel já aberto (porta e chave)

const PORTAS = [4590, 4591, 4592, 4593, 4594, 4595, 4596, 4597, 4598, 4599];
const MAX_VERSOES = 60;
const MAX_JSON = 2 * 1024 * 1024;
const MAX_IMAGEM = 8 * 1024 * 1024;

const CHAVE = crypto.randomBytes(24).toString('base64url');
let PORTA = 0;

const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
};

const CSP_PAINEL = "default-src 'self'; img-src 'self' data: blob:; style-src 'self'; font-src 'self'; script-src 'self'; connect-src 'self'; frame-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'";
const CSP_SITE = "default-src 'self'; img-src 'self' data: blob:; style-src 'self'; font-src 'self'; script-src 'self'; connect-src 'none'; frame-ancestors 'self'; base-uri 'self'; form-action 'none'; object-src 'none'";

function cabecalhosBase(csp) {
  return {
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Content-Security-Policy': csp,
  };
}

// ---------- respostas ----------

function json(res, status, dados) {
  res.writeHead(status, { ...cabecalhosBase(CSP_PAINEL), 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(dados));
}

function paginaSimples(res, status, titulo, texto) {
  res.writeHead(status, { ...cabecalhosBase(CSP_PAINEL), 'Content-Type': 'text/html; charset=utf-8' });
  res.end(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>${titulo}</title></head>
<body style="font-family:system-ui,sans-serif;max-width:36rem;margin:4rem auto;padding:0 1.5rem;color:#22302A;line-height:1.6">
<h1 style="color:#1F4A2E;font-weight:600">${titulo}</h1><p>${texto}</p></body></html>`);
}

function redirecionar(res, destino, extra = {}) {
  res.writeHead(303, { ...cabecalhosBase(CSP_PAINEL), Location: destino, ...extra });
  res.end();
}

async function servirArquivo(res, base, relativo, csp) {
  let rel;
  try {
    rel = decodeURIComponent(relativo);
  } catch {
    return paginaSimples(res, 400, 'Endereço inválido', 'Endereço inválido.');
  }
  const alvo = path.resolve(base, '.' + path.sep + rel);
  const dentro = path.relative(base, alvo);
  if (!dentro || dentro.startsWith('..') || path.isAbsolute(dentro) || rel.includes('\0')) {
    return paginaSimples(res, 404, 'Não encontrado', 'Arquivo não encontrado.');
  }
  const info = await fs.stat(alvo).catch(() => null);
  if (!info || !info.isFile()) return paginaSimples(res, 404, 'Não encontrado', 'Arquivo não encontrado.');
  const tipo = TIPOS[path.extname(alvo).toLowerCase()] || 'application/octet-stream';
  res.writeHead(200, { ...cabecalhosBase(csp), 'Content-Type': tipo, 'Content-Length': info.size });
  createReadStream(alvo).pipe(res);
}

// ---------- segurança ----------

function iguaisSeguro(a, b) {
  const x = Buffer.from(String(a || ''));
  const y = Buffer.from(String(b || ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function hostPermitido(req) {
  const h = req.headers.host;
  return h === `127.0.0.1:${PORTA}` || h === `localhost:${PORTA}`;
}

function origemPermitida(req) {
  const o = req.headers.origin;
  return !o || o === `http://127.0.0.1:${PORTA}` || o === `http://localhost:${PORTA}`;
}

function sessaoValida(req) {
  const partes = (req.headers.cookie || '').split(/;\s*/);
  const sessao = partes.find((p) => p.startsWith('painel='));
  return !!sessao && iguaisSeguro(sessao.slice(7), CHAVE);
}

function lerCorpo(req, limite) {
  return new Promise((resolve, reject) => {
    const pedacos = [];
    let total = 0;
    req.on('data', (p) => {
      total += p.length;
      if (total > limite) {
        reject(Object.assign(new Error('Arquivo grande demais.'), { status: 413 }));
        req.destroy();
      } else pedacos.push(p);
    });
    req.on('end', () => resolve(Buffer.concat(pedacos)));
    req.on('error', reject);
  });
}

async function lerJson(req) {
  const corpo = await lerCorpo(req, MAX_JSON);
  try {
    return JSON.parse(corpo.toString('utf8') || '{}');
  } catch {
    throw Object.assign(new Error('Dados inválidos.'), { status: 400 });
  }
}

// ---------- conteúdo ----------

async function lerConteudo() {
  return sanitizar(JSON.parse(await fs.readFile(ARQ_CONTEUDO, 'utf8')));
}

function carimbo() {
  const d = new Date();
  const p = (n, t = 2) => String(n).padStart(t, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}-${p(d.getMilliseconds(), 3)}`;
}

async function gerarSite(c) {
  await fs.writeFile(path.join(SITE, 'index.html'), renderPagina(c), 'utf8');
}

// Fotos que não são mais usadas vão para painel/dados/lixeira (não saem do ar
// por engano e voltam sozinhas se uma versão antiga for aberta).
async function restaurarDaLixeira(c) {
  for (const caminho of imagensUsadas(c)) {
    const nome = path.basename(caminho);
    const noSite = path.join(IMAGENS, nome);
    const naLixeira = path.join(LIXEIRA, nome);
    if (!existsSync(noSite) && existsSync(naLixeira)) await fs.rename(naLixeira, noSite);
  }
}

async function sincronizarImagens(c) {
  await fs.mkdir(IMAGENS, { recursive: true });
  await fs.mkdir(LIXEIRA, { recursive: true });
  await restaurarDaLixeira(c);
  const usadas = new Set(imagensUsadas(c).map((p) => path.basename(p)));
  for (const nome of await fs.readdir(IMAGENS)) {
    if (!usadas.has(nome) && /\.(jpe?g|png|webp)$/i.test(nome)) {
      await fs.rename(path.join(IMAGENS, nome), path.join(LIXEIRA, nome)).catch(() => {});
    }
  }
}

async function salvarConteudo(bruto) {
  const c = sanitizar(bruto);
  const novo = JSON.stringify(c, null, 2) + '\n';
  await fs.mkdir(VERSOES, { recursive: true });
  const atual = await fs.readFile(ARQ_CONTEUDO, 'utf8').catch(() => '');
  if (atual && atual !== novo) {
    await fs.writeFile(path.join(VERSOES, `conteudo_${carimbo()}.json`), atual, 'utf8');
    const lista = (await fs.readdir(VERSOES)).filter((n) => n.endsWith('.json')).sort();
    for (const velho of lista.slice(0, Math.max(0, lista.length - MAX_VERSOES))) {
      await fs.unlink(path.join(VERSOES, velho)).catch(() => {});
    }
  }
  await fs.writeFile(ARQ_CONTEUDO, novo, 'utf8');
  await sincronizarImagens(c);
  await gerarSite(c);
  return c;
}

// ---------- imagens ----------

function tipoDaImagem(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return null;
}

async function receberImagem(req, url) {
  const buf = await lerCorpo(req, MAX_IMAGEM);
  const ext = tipoDaImagem(buf);
  if (!ext) throw Object.assign(new Error('O arquivo enviado não é uma foto JPG, PNG ou WebP.'), { status: 415 });
  const base = slug(url.searchParams.get('nome')) || 'foto';
  const nome = `${base}-${crypto.randomBytes(3).toString('hex')}.${ext}`;
  await fs.mkdir(IMAGENS, { recursive: true });
  await fs.writeFile(path.join(IMAGENS, nome), buf);
  return `imagens/${nome}`;
}

// ---------- configuração de publicação ----------

const PROJETO_VALIDO = /^[a-z0-9][a-z0-9-]{0,56}$/;
const CONTA_VALIDA = /^[a-f0-9]{32}$/;
const TOKEN_VALIDO = /^[A-Za-z0-9_-]{20,200}$/;

async function lerConfig() {
  try {
    const c = JSON.parse(await fs.readFile(ARQ_CONFIG, 'utf8'));
    return { projeto: '', contaId: '', token: '', endereco: '', ...(c.cloudflare || {}) };
  } catch {
    return { projeto: '', contaId: '', token: '', endereco: '' };
  }
}

function configPublica(cfg) {
  return {
    projeto: cfg.projeto,
    contaId: cfg.contaId,
    temToken: !!cfg.token,
    endereco: cfg.endereco || (cfg.projeto ? `https://${cfg.projeto}.pages.dev` : ''),
  };
}

async function salvarConfig(dados) {
  const atual = await lerConfig();
  const projeto = String(dados.projeto ?? atual.projeto).trim().toLowerCase();
  const contaId = String(dados.contaId ?? atual.contaId).trim().toLowerCase();
  let token = atual.token;
  if (dados.apagarToken) token = '';
  else if (typeof dados.token === 'string' && dados.token.trim()) token = dados.token.trim();

  if (projeto && !PROJETO_VALIDO.test(projeto)) {
    throw Object.assign(new Error('Nome do projeto inválido. Use só letras minúsculas, números e hífen (ex.: vitafit).'), { status: 400 });
  }
  if (contaId && !CONTA_VALIDA.test(contaId)) {
    throw Object.assign(new Error('O ID da conta do Cloudflare tem 32 letras e números. Confira se copiou inteiro.'), { status: 400 });
  }
  if (token && !TOKEN_VALIDO.test(token)) {
    throw Object.assign(new Error('O token não parece válido. Copie de novo no Cloudflare.'), { status: 400 });
  }
  const cfg = { projeto, contaId, token, endereco: projeto === atual.projeto ? atual.endereco : '' };
  await fs.writeFile(ARQ_CONFIG, JSON.stringify({ cloudflare: cfg }, null, 2) + '\n', 'utf8');
  return cfg;
}

// ---------- publicação (Cloudflare Pages via Wrangler) ----------

let ocupado = false;

function limparAnsi(t) {
  return t.replace(/\u001b\[[0-9;?]*[A-Za-z]/g, '').replace(/\u001b\][^\u0007]*\u0007/g, '');
}

// Roda "npx wrangler@4 ...". Os argumentos já foram validados (sem caracteres especiais).
function wrangler(args, env, escrever, limiteMs = 10 * 60 * 1000) {
  return new Promise((resolve) => {
    const comando = ['npx', '--yes', 'wrangler@4', ...args].join(' ');
    let saida = '';
    let filho;
    try {
      filho = spawn(comando, { cwd: RAIZ, env, shell: true, windowsHide: true });
    } catch (e) {
      escrever(`Não foi possível iniciar a publicação: ${e.message}\n`);
      return resolve({ ok: false, saida: e.message });
    }
    const receber = (d) => {
      const t = limparAnsi(d.toString('utf8'));
      saida += t;
      escrever(t);
    };
    filho.stdout.on('data', receber);
    filho.stderr.on('data', receber);
    const relogio = setTimeout(() => {
      escrever('\nDemorou demais e foi interrompido.\n');
      filho.kill();
    }, limiteMs);
    filho.on('error', (e) => {
      clearTimeout(relogio);
      resolve({ ok: false, saida: saida + e.message });
    });
    filho.on('close', (codigo) => {
      clearTimeout(relogio);
      resolve({ ok: codigo === 0, saida });
    });
  });
}

function ambienteWrangler(cfg, { interativo = false } = {}) {
  const env = { ...process.env, WRANGLER_SEND_METRICS: 'false', NO_COLOR: '1', FORCE_COLOR: '0' };
  if (!interativo) env.CI = '1';
  if (cfg.token) env.CLOUDFLARE_API_TOKEN = cfg.token;
  if (cfg.contaId) env.CLOUDFLARE_ACCOUNT_ID = cfg.contaId;
  return env;
}

function iniciarFluxo(res) {
  res.writeHead(200, {
    ...cabecalhosBase(CSP_PAINEL),
    'Content-Type': 'text/plain; charset=utf-8',
    'X-Accel-Buffering': 'no',
  });
  return (t) => res.write(t);
}

async function publicar(res) {
  if (ocupado) return json(res, 409, { erro: 'Já existe uma publicação em andamento.' });
  const cfg = await lerConfig();
  const c = await lerConteudo();
  if (!cfg.projeto) {
    return json(res, 400, { erro: 'Falta configurar a publicação. Abra “Publicação” no menu e preencha o nome do projeto no Cloudflare.' });
  }
  if (!whatsappValido(c.contato.whatsapp)) {
    return json(res, 400, { erro: 'Preencha o número do WhatsApp em “Marca e contato” antes de publicar. Sem ele, os botões de pedido não funcionam.' });
  }

  ocupado = true;
  const escrever = iniciarFluxo(res);
  try {
    await sincronizarImagens(c);
    await gerarSite(c);
    const env = ambienteWrangler(cfg);
    const deploy = ['pages', 'deploy', 'site', '--project-name', cfg.projeto, '--branch', 'main', '--commit-dirty=true'];
    escrever('Preparando o envio. Na primeira vez a ferramenta é baixada e pode levar alguns minutos.\n\n');
    let r = await wrangler(deploy, env, escrever);
    if (!r.ok && /project not found|8000007|does not exist/i.test(r.saida)) {
      escrever(`\nO projeto "${cfg.projeto}" ainda não existe no Cloudflare. Criando agora.\n\n`);
      const criado = await wrangler(['pages', 'project', 'create', cfg.projeto, '--production-branch', 'main'], env, escrever);
      if (criado.ok) r = await wrangler(deploy, env, escrever);
    }
    // O Cloudflare pode acrescentar um sufixo ao nome (ex.: vitafit-3pg.pages.dev): lê o endereço real.
    const real = /https:\/\/[a-z0-9]+\.([a-z0-9-]+\.pages\.dev)/.exec(r.saida);
    if (r.ok && real && `https://${real[1]}` !== cfg.endereco) {
      cfg.endereco = `https://${real[1]}`;
      await fs.writeFile(ARQ_CONFIG, JSON.stringify({ cloudflare: cfg }, null, 2) + '\n', 'utf8');
    }
    const fim = { ok: r.ok, endereco: cfg.endereco || `https://${cfg.projeto}.pages.dev` };
    if (!r.ok && /not logged in|authentication|auth|10000|9106|9109/i.test(r.saida)) fim.dica = 'login';
    escrever(`\n@@FIM@@${JSON.stringify(fim)}\n`);
  } catch (e) {
    escrever(`\n${e.message}\n@@FIM@@${JSON.stringify({ ok: false })}\n`);
  } finally {
    ocupado = false;
    res.end();
  }
}

async function entrarCloudflare(res) {
  if (ocupado) return json(res, 409, { erro: 'Espere a publicação em andamento terminar.' });
  ocupado = true;
  const escrever = iniciarFluxo(res);
  try {
    escrever('Abrindo a página de login do Cloudflare no navegador. Entre na conta e clique em “Allow”.\n\n');
    const r = await wrangler(['login'], ambienteWrangler({}, { interativo: true }), escrever, 5 * 60 * 1000);
    escrever(`\n@@FIM@@${JSON.stringify({ ok: r.ok })}\n`);
  } finally {
    ocupado = false;
    res.end();
  }
}

// ---------- rotas ----------

async function api(req, res, url) {
  const rota = `${req.method} ${url.pathname}`;

  if (rota === 'GET /api/conteudo') return json(res, 200, { conteudo: await lerConteudo() });

  if (rota === 'PUT /api/conteudo') {
    const dados = await lerJson(req);
    return json(res, 200, { conteudo: await salvarConteudo(dados.conteudo) });
  }

  if (rota === 'POST /api/imagem') return json(res, 200, { caminho: await receberImagem(req, url) });

  if (rota === 'GET /api/versoes') {
    await fs.mkdir(VERSOES, { recursive: true });
    const nomes = (await fs.readdir(VERSOES)).filter((n) => /^conteudo_[\d_-]+\.json$/.test(n)).sort().reverse();
    return json(res, 200, { versoes: nomes });
  }

  const versao = /^GET \/api\/versoes\/(conteudo_[\d_-]+\.json)$/.exec(rota);
  if (versao) {
    const arquivo = path.join(VERSOES, versao[1]);
    if (!existsSync(arquivo)) return json(res, 404, { erro: 'Versão não encontrada.' });
    const c = sanitizar(JSON.parse(await fs.readFile(arquivo, 'utf8')));
    await restaurarDaLixeira(c);
    return json(res, 200, { conteudo: c });
  }

  if (rota === 'GET /api/config') return json(res, 200, configPublica(await lerConfig()));

  if (rota === 'PUT /api/config') return json(res, 200, configPublica(await salvarConfig(await lerJson(req))));

  if (rota === 'POST /api/publicar') return publicar(res);

  if (rota === 'POST /api/cloudflare/entrar') return entrarCloudflare(res);

  if (rota === 'POST /api/encerrar') {
    json(res, 200, { ok: true });
    console.log('\nPainel fechado pelo navegador. Até a próxima!');
    setTimeout(() => process.exit(0), 300);
    return;
  }

  return json(res, 404, { erro: 'Rota não encontrada.' });
}

async function tratar(req, res) {
  const url = new URL(req.url, 'http://local');

  if (!hostPermitido(req)) return paginaSimples(res, 421, 'Acesso recusado', 'Endereço não permitido.');
  if (req.headers['sec-fetch-site'] === 'cross-site') {
    return paginaSimples(res, 403, 'Acesso recusado', 'Pedidos vindos de outros sites não são aceitos.');
  }

  // Usado por um segundo clique no atalho para saber se este painel ainda responde.
  if (url.pathname === '/saude') {
    const ok = iguaisSeguro(req.headers['x-painel-chave'], CHAVE);
    res.writeHead(ok ? 200 : 403, { ...cabecalhosBase(CSP_PAINEL), 'Content-Type': 'text/plain' });
    return res.end(ok ? 'ok' : 'não');
  }

  // Entrada pelo atalho: troca a chave da URL por um cookie e limpa o endereço.
  if (url.pathname === '/' && url.searchParams.has('t')) {
    if (!iguaisSeguro(url.searchParams.get('t'), CHAVE)) {
      return paginaSimples(res, 403, 'Link antigo', 'Este link é de uma sessão anterior. Feche esta aba e dê dois cliques em “ABRIR PAINEL” de novo: o painel certo abre sozinho.');
    }
    return redirecionar(res, '/painel/', { 'Set-Cookie': `painel=${CHAVE}; HttpOnly; SameSite=Strict; Path=/` });
  }

  if (!sessaoValida(req)) {
    return paginaSimples(res, 403, 'Abra pelo atalho', 'Para usar o painel, dê dois cliques no arquivo “ABRIR PAINEL” na pasta do site.');
  }

  if (url.pathname.startsWith('/api/')) {
    if (req.headers['x-painel'] !== '1' || !origemPermitida(req)) return json(res, 403, { erro: 'Pedido recusado.' });
    return api(req, res, url);
  }

  if (url.pathname === '/' || url.pathname === '/painel') return redirecionar(res, '/painel/');
  if (url.pathname === '/painel/') return servirArquivo(res, INTERFACE, 'index.html', CSP_PAINEL);
  if (url.pathname.startsWith('/painel/modelo/')) {
    return servirArquivo(res, MODELO, url.pathname.slice('/painel/modelo/'.length), CSP_PAINEL);
  }
  if (url.pathname.startsWith('/painel/')) {
    return servirArquivo(res, INTERFACE, url.pathname.slice('/painel/'.length), CSP_PAINEL);
  }

  // Prévia: mesmo HTML do site, sem animação, servido dentro de /site/ para os caminhos baterem.
  if (url.pathname === '/site/previa.html') {
    const html = renderPagina(await lerConteudo(), { previa: true });
    res.writeHead(200, { ...cabecalhosBase(CSP_SITE), 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(html);
  }
  if (url.pathname.startsWith('/site/')) {
    return servirArquivo(res, SITE, url.pathname.slice('/site/'.length) || 'index.html', CSP_SITE);
  }

  return paginaSimples(res, 404, 'Não encontrado', 'Página não encontrada.');
}

// ---------- início ----------

function escutar(servidor) {
  return new Promise((resolve, reject) => {
    let i = 0;
    const tentar = () => {
      if (i >= PORTAS.length) return reject(new Error('Nenhuma porta livre entre 4590 e 4599.'));
      const porta = PORTAS[i++];
      // Cada tentativa remove os ouvintes da anterior; senão a porta anotada sai errada.
      const aoErrar = (e) => {
        servidor.off('listening', aoAbrir);
        if (e.code === 'EADDRINUSE') tentar();
        else reject(e);
      };
      const aoAbrir = () => {
        servidor.off('error', aoErrar);
        resolve(servidor.address().port);
      };
      servidor.once('error', aoErrar);
      servidor.once('listening', aoAbrir);
      servidor.listen(porta, '127.0.0.1');
    };
    tentar();
  });
}

function abrirNavegador(link) {
  const opcoes = { detached: true, stdio: 'ignore' };
  try {
    if (process.platform === 'win32') spawn('rundll32', ['url.dll,FileProtocolHandler', link], opcoes).unref();
    else if (process.platform === 'darwin') spawn('open', [link], opcoes).unref();
    else spawn('xdg-open', [link], opcoes).unref();
  } catch {
    /* o link também aparece na janela */
  }
}

async function sessaoAberta() {
  try {
    const s = JSON.parse(await fs.readFile(ARQ_SESSAO, 'utf8'));
    process.kill(s.pid, 0); // falha se o processo não existe mais
    const r = await fetch(`http://127.0.0.1:${s.porta}/saude`, {
      headers: { 'X-Painel-Chave': s.chave },
      signal: AbortSignal.timeout(1500),
    });
    if (r.ok && (await r.text()) === 'ok') return s;
  } catch { /* não há painel aberto */ }
  return null;
}

async function iniciar() {
  if (process.argv.includes('--gerar')) {
    const c = await lerConteudo();
    await sincronizarImagens(c);
    await gerarSite(c);
    console.log('Pronto: site/index.html gerado.');
    return;
  }

  // Se o painel já está aberto, só abre o navegador nele (evita várias cópias com chaves diferentes).
  const aberta = await sessaoAberta();
  if (aberta) {
    const link = `http://127.0.0.1:${aberta.porta}/?t=${aberta.chave}`;
    console.log('\n  O painel já estava aberto. Abrindo no navegador de novo...\n');
    if (!process.argv.includes('--sem-navegador')) abrirNavegador(link);
    else console.log(`  ${link}\n`);
    setTimeout(() => process.exit(0), 1500);
    return;
  }

  const servidor = http.createServer((req, res) => {
    tratar(req, res).catch((e) => {
      const status = e.status || 500;
      if (status === 500) console.error(e);
      if (!res.headersSent) json(res, status, { erro: status === 500 ? `Algo deu errado: ${e.message}` : e.message });
      else res.end();
    });
  });
  PORTA = await escutar(servidor);
  const link = `http://127.0.0.1:${PORTA}/?t=${CHAVE}`;
  await fs.mkdir(DADOS, { recursive: true });
  await fs.writeFile(ARQ_SESSAO, JSON.stringify({ pid: process.pid, porta: PORTA, chave: CHAVE }), 'utf8');
  const apagarSessao = () => {
    try {
      const s = JSON.parse(readFileSync(ARQ_SESSAO, 'utf8'));
      if (s.pid === process.pid) unlinkSync(ARQ_SESSAO);
    } catch { /* já apagado */ }
  };
  process.on('exit', apagarSessao);
  for (const sinal of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) process.on(sinal, () => process.exit(0));

  console.log('');
  console.log('  Painel Vitafit aberto.');
  console.log('');
  console.log('  Se o navegador não abriu sozinho, copie este endereço:');
  console.log(`  ${link}`);
  console.log('');
  console.log('  Deixe esta janela aberta enquanto usa o painel.');
  console.log('  Para fechar, use o botão “Fechar painel” ou feche esta janela.');
  console.log('');

  if (!process.argv.includes('--sem-navegador')) abrirNavegador(link);
}

iniciar().catch((e) => {
  console.error('\nNão foi possível abrir o painel:', e.message);
  process.exitCode = 1;
});
