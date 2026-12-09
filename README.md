# Vitafit — site cardápio + painel local

Site de apresentação para uma marca de nutrição e bem-estar (shakes, bebidas funcionais e detox). O site não vende nada: mostra o cardápio, os preços e as promoções, e cada produto tem um botão que abre o WhatsApp da vendedora com a mensagem já escrita.

O conteúdo é editado num **painel que roda só no computador da dona do negócio**. Não existe área administrativa na internet.

**No ar:** https://vitafit-3pg.pages.dev

## Por que essa arquitetura

O pedido era um site fácil de atualizar, mas **sem chance de ser invadido**. A solução foi separar as duas coisas:

| Parte | Onde roda | O que é |
|---|---|---|
| `site/` | Cloudflare Pages | HTML, CSS e imagens. Sem login, banco de dados ou código de servidor. |
| `painel/` | Computador da cliente | Servidor Node local (só `127.0.0.1`) com interface no navegador para editar e publicar. |

Sem painel online, sem senha de admin e sem banco de dados, sobra muito pouco para atacar. O único acesso sensível é a conta do Cloudflare, e o painel usa um token que só tem permissão de publicar no Pages.

## Fluxo

```
  ┌──────────── computador da cliente ────────────┐          ┌──── internet ────┐
  │                                               │          │                  │
  │  navegador ──► painel (127.0.0.1:4590)        │          │                  │
  │   edita        │                              │          │                  │
  │   vê prévia ◄──┤ renderiza com modelo/site.js │          │                  │
  │                │                              │          │                  │
  │   Salvar  ─────► dados/conteudo.json          │          │                  │
  │                  + cópia em dados/versoes/    │          │                  │
  │                  + gera site/index.html       │          │                  │
  │                                               │          │                  │
  │   Publicar ────► wrangler pages deploy site/ ─┼─────────►│ Cloudflare Pages │
  └───────────────────────────────────────────────┘          └──────────────────┘
```

1. **Editar**: o painel carrega `painel/dados/conteudo.json` e mostra um formulário por seção (marca e contato, abertura, promoção, cardápio, como pedir, sobre, rodapé).
2. **Prévia ao vivo**: a cada tecla, o navegador gera o HTML com o **mesmo** módulo usado para gerar o site (`painel/modelo/site.js`) e troca o conteúdo da prévia. O que aparece na prévia é exatamente o que vai para o ar.
3. **Salvar**: o servidor confere e limpa o conteúdo, guarda a versão anterior em `dados/versoes/` (as 60 últimas), move as fotos que deixaram de ser usadas para `dados/lixeira/` e gera `site/index.html`.
4. **Publicar**: o servidor roda `npx wrangler@4 pages deploy site`, autenticado pelo token guardado em `painel/config.local.json`, e mostra o andamento na tela.

O site final é HTML pronto, sem montagem por JavaScript: carrega rápido e o Google lê tudo. O `site/app.js` só cuida da galeria de fotos e de esconder a promoção depois da data de validade.

## Estrutura

```
site/                     ← vai para o ar
  index.html              ← gerado pelo painel (não editar à mão)
  estilo.css              ← visual (cores, cards, fundo animado)
  app.js                  ← galeria de fotos e validade da promoção
  _headers                ← cabeçalhos de segurança do Cloudflare Pages (CSP, HSTS…)
  fontes/                 ← Marcellus e Figtree, servidas pelo próprio site
  imagens/                ← fotos em uso

painel/                   ← fica só no computador
  servidor.js             ← servidor HTTP local, API, gravação e publicação
  modelo/site.js          ← sanitização do conteúdo + geração do HTML (prévia e site)
  interface/              ← tela do painel (HTML, CSS e JS puros)
  dados/conteudo.json     ← todo o conteúdo do site
  config.local.json       ← projeto, conta e token do Cloudflare (fora do git)
```

Não há dependências de npm: o painel usa só módulos nativos do Node.

## Segurança do painel

- Escuta apenas em `127.0.0.1`: outros aparelhos da rede não conseguem acessar.
- A cada abertura gera uma chave aleatória. A chave vai na URL aberta pelo atalho e é trocada por um cookie `HttpOnly; SameSite=Strict`.
- Recusa pedidos com `Host` diferente de `127.0.0.1`/`localhost` (protege contra DNS rebinding), com `Origin` de outro site ou com `Sec-Fetch-Site: cross-site`. A API também exige um cabeçalho próprio (`X-Painel`).
- Todo texto é escapado ao gerar o HTML. Caminhos de imagem são validados por expressão regular, e o upload confere o tipo real do arquivo pelos primeiros bytes.
- As fotos são reduzidas e convertidas no navegador antes do envio, o que também remove metadados como a localização do celular.
- O site publicado tem CSP restritiva: só carrega arquivos do próprio domínio.

## O atalho de Windows (`ABRIR PAINEL.bat`)

O atalho fica fora do repositório, mas a ideia é simples. Para a cliente, ele é o único ponto de entrada: dois cliques e o painel abre. Ele:

1. vai para a pasta onde está;
2. se existir uma pasta `node/` ao lado (Node.js portátil, tirado do zip oficial do nodejs.org), coloca essa pasta na frente do `PATH`. Assim a cliente não precisa instalar nada;
3. confere se o `node` está disponível; se não, explica como resolver;
4. roda `node painel/servidor.js`, que abre o navegador sozinho no endereço com a chave da sessão.

Se o painel já estiver aberto, o servidor percebe pelo arquivo `painel/dados/.sessao.json` (PID, porta e chave, confirmados por uma rota `/saude`) e só reabre o navegador no painel existente, em vez de subir uma segunda cópia.

## Rodando para desenvolvimento

Requer Node.js 18 ou mais recente.

```bash
node painel/servidor.js                 # abre o painel no navegador
node painel/servidor.js --sem-navegador # só mostra o link no terminal
node painel/servidor.js --gerar         # só gera site/index.html e sai
```

Para publicar, crie `painel/config.local.json` pela tela **Publicação** do painel, com o nome do projeto, o Account ID e um API Token com a permissão *Account › Cloudflare Pages › Edit*. Outra opção é rodar `npx wrangler login` uma vez no computador.

## Detalhes do visual

- **Abertura**: um copo desenhado em SVG, com uma camada na cor de cada bebida do cardápio, que enche ao carregar a página. Atrás dele, um fundo animado opcional com ilustrações em traço (shake, garrafa, limão, folhas) e um painel de vidro fosco.
- **Cardápio**: cards com a cor da bebida, preços com pontilhado no estilo de cardápio, e opção de "dois por linha" ou "um por linha".
- Respeita a preferência do sistema por menos animação (`prefers-reduced-motion`).
- As cores das bebidas ficam em `CORES` (`painel/modelo/site.js`) **e** nas classes `.cor-*` de `site/estilo.css`. Ao criar uma cor nova, atualize os dois lugares.
