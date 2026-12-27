# Linha de base: contexto, velocidade e instalação

Ticket: [#4](https://github.com/rod-moraes/mcp-auvp/issues/4). Medido em 27/12/2026 no commit `7a15d92` (`main`), versão 0.1.0.

## Resumo

| O que | Hoje |
| --- | --- |
| `tools/list` com os 5 módulos | 118 tools, 45.284 bytes, cerca de 11,2 mil tokens |
| Maior resposta medida | `auvp_analitica_get_page_route`: 7,1 milhões de caracteres, cerca de 2,9 milhões de tokens |
| Primeira execução via `npx github:` | 21,0 a 43,6 s (4 execuções) |
| Execuções seguintes via `npx github:` | 3,1 s (mediana) |
| Servidor já instalado, sem `npx` | 0,2 s (mediana) |
| Disco após a primeira execução | cerca de 157 MB, sem navegador |
| Navegador do Playwright, se instalado (macOS arm64) | mais 262 MiB de download |

**Maiores ofensores, em ordem:**

1. **Respostas sem teto.** Uma única chamada pode custar 15 vezes o catálogo inteiro (`get_ranking` com indicadores) ou não caber em contexto nenhum (`get_page_route`).
2. **Instalação pelo GitHub.** A primeira execução fica perto do limite padrão de 30 s do Claude Code, e uma das quatro passou dele. Depois disso, cada início ainda consulta e clona o repositório.
3. **Schemas do Analítica e do Finanças.** Os dois módulos somam 67% dos tokens do catálogo.

O código do servidor não é gargalo de inicialização.

## Como foi medido

- **Máquina:** Apple M2 Max, 32 GB, macOS, Node 24.6.0, npm 11.21.1.
- **A máquina estava carregada** por outros processos (load average entre 25 e 56). Os tempos servem para comparar alternativas e dar ordem de grandeza; numa máquina ociosa devem ser menores.
- **Tokens são estimativa.** Usei o tokenizer `o200k_base` (`gpt-tokenizer` 3.4.0) sobre o JSON compacto. Ele não é o do Claude. A contagem oficial exige a API de [token counting](https://platform.claude.com/docs/en/build-with-claude/token-counting), que não usei para não gastar credencial do dono. A mesma página avisa que modelos a partir do Claude 4.7 geram cerca de 30% mais tokens que os Claude anteriores, então o número real pode ser maior. As proporções entre módulos são mais confiáveis que os totais.
- **Inicialização:** um cliente stdio envia `initialize` e `tools/list` e marca o tempo desde a criação do processo. `HOME` temporário e `AUVP_FINANCAS_AUTO_LOGIN_ON_START=0`: nenhum navegador foi aberto e nenhuma sessão salva foi lida.
- **Instalação:** cache npm novo e vazio em cada execução fria.
- **Respostas:** handlers compilados, sem conta e sem cookie, contra endpoints que respondem publicamente (Dicionário, CSV do mapa de ratings e páginas do Analítica).

## Contexto: `tools/list`

| Módulo | Tools | Bytes | Tokens | % |
| --- | ---: | ---: | ---: | ---: |
| Analítica | 45 | 16.943 | 4.400 | 39% |
| Finanças | 36 | 13.288 | 3.161 | 28% |
| Carteira | 22 | 7.915 | 1.951 | 17% |
| Comunidade | 8 | 3.904 | 983 | 9% |
| Auth | 4 | 2.190 | 468 | 4% |
| Dicionário | 3 | 1.039 | 247 | 2% |
| **Total** | **118** | **45.284** | **11.202** | |

A soma dos módulos difere do total em poucos tokens por causa do empacotamento do JSON.

Por parte da definição: schemas 7.090 tokens, descrições 2.213, nomes 939. O restante é estrutura do JSON.

Tools mais caras:

| Tool | Tokens |
| --- | ---: |
| `auvp_analitica_get_ranking` | 510 |
| `auvp_financas_create_manual_transaction` | 353 |
| `auvp_comunidade_search` | 331 |
| `auvp_financas_create_manual_account` | 292 |
| `auvp_carteira_update_asset` | 266 |
| `auvp_analitica_get_page_route` | 250 |
| `auvp_carteira_create_asset` | 235 |
| `auvp_financas_export_transactions` | 201 |
| `auvp_analitica_get_balance` | 183 |
| `auvp_financas_list_transactions` | 181 |

- As 10 maiores somam 25% do total, e as 20 maiores, 38%. A mediana é 76 tokens por tool. O custo vem da **quantidade**, não de poucas tools gigantes.
- 44 das 118 tools não recebem parâmetro algum. São as candidatas mais simples para junção.
- Remover `additionalProperties` e `minLength` dos schemas economizaria só cerca de 10% (11,2 para 10,1 mil).
- Nenhuma tool declara `annotations`.

### O que isso custa depende do cliente

- **Claude Code, configuração padrão:** a [busca de tools](https://code.claude.com/docs/en/mcp#scale-with-mcp-tool-search) carrega no início só os nomes e as instruções do servidor. Os 118 nomes com o prefixo `mcp__mcp-auvp__` dão cerca de 2,0 mil tokens (calculado, não observado numa sessão).
- **Clientes sem carregamento sob demanda:** pagam os 11,2 mil inteiros.
- A Anthropic informa que a escolha da tool certa [piora acima de 30 a 50 tools disponíveis](https://platform.claude.com/docs/en/agents-and-tools/tool-use/tool-search-tool) e recomenda a busca acima de 10 mil tokens de definições. Hoje o projeto passa dos dois limites.

## Contexto: respostas

### Medidas em endpoints reais, sem conta

| Chamada | Caracteres | Tokens | Sem indentação |
| --- | ---: | ---: | ---: |
| `analitica_get_page_route` `/acoes/PETR4` | 7.119.404 | 2.862.325 | não medido |
| `analitica_get_page_route` `/acoes/ITUB4` | 5.027.300 | não contado | não medido |
| `analitica_get_ranking`, `includeIndicators: true`, 50 linhas | 605.098 | 167.004 | 110.769 |
| `carteira_search_country_ratings`, sem argumentos | 53.920 | 14.591 | 8.483 |
| `analitica_get_ranking`, padrão, 50 linhas | 28.406 | 9.485 | 6.617 |
| `dicionario_search_terms`, busca "ação", 10 termos | 16.812 | 4.121 | 3.876 |
| `dicionario_search_terms`, padrão, 10 termos | 14.699 | 3.664 | 3.419 |
| `dicionario_get_term` (5 termos) | 329 a 4.383 | 125 a 1.045 | 104 a 1.024 |
| `*_list_observed_routes` (5 tools) | 523 a 3.076 | 145 a 819 | 98 a 684 |

Para comparar, o Claude Code [avisa acima de 10 mil tokens](https://code.claude.com/docs/en/mcp#mcp-output-limits-and-warnings) e grava a resposta em arquivo acima de 25 mil tokens ou de 50 mil caracteres. As três maiores da tabela, com os padrões atuais, já caem nesse caso.

### De onde vem o desperdício

- **Indentação.** `jsonResult` (`src/mcp/tool-utils.ts`) usa `JSON.stringify(value, null, 2)` em todas as respostas. Compactar economiza de 30% a 42% em listas de objetos (ranking e mapa) e só 6% a 7% nas buscas do Dicionário acima, que são texto corrido.
- **Chaves repetidas.** Numa simulação com 50 linhas sintéticas de ranking, trocar objetos por colunas mais linhas levou de 9.411 para 3.017 tokens (menos 68%). A simulação também omite rótulos repetidos e a viabilidade, então não é uma comparação campo a campo.
- **HTML cru.** `get_page_route` devolve a página inteira, sem extração nem limite.
- **Sem padrão de limite.** `carteira_search_country_ratings` devolve até 50 países com todas as empresas. `financas_list_transactions` aceita até 1.000 itens e não define um padrão no MCP.

### Não medido

As respostas que dependem de login: Finanças, Carteira, Comunidade e parte do Analítica. O único fixture do repositório é um tópico reduzido de 2 posts (337 tokens), pequeno demais para representar um tópico real. Pelo código, os candidatos a resposta grande são `financas_list_transactions`, `financas_export_transactions` e `comunidade_get_topic`, que não tem parâmetro de limite.

## Velocidade: inicialização

Tempo até a resposta do `tools/list`:

| Cenário | n | Mín. | Mediana | Máx. |
| --- | ---: | ---: | ---: | ---: |
| Piso: processo Node mínimo | 15 | 48 ms | 66 ms | 130 ms |
| `node dist/index.js` | 15 | 127 ms | 153 ms | 319 ms |
| `bin/run.mjs` (como o `npx` executa) | 15 | 168 ms | 209 ms | 279 ms |
| `bin/run.mjs --modules dicionario` | 15 | 169 ms | 211 ms | 312 ms |
| Código-fonte via `tsx` | 8 | 296 ms | 407 ms | 694 ms |

- Escolher menos módulos **não acelera** a inicialização: todos são importados de qualquer forma. A opção só reduz contexto.
- `bin/run.mjs` abre um segundo processo Node: cerca de 55 ms e 45 MB de memória a mais (45 + 79 MB no total).
- O Playwright só é importado quando há login (`import()` dentro de `loadPlaywright`), então não pesa aqui. Importá-lo levou de 1,1 a 2,5 s nesta máquina carregada.
- O login automático estava desligado. Por padrão ele roda em segundo plano depois da conexão, então não atrasa o `tools/list`, mas faz uma chamada em sequência para cada módulo com login.

Chamadas ao Dicionário, já com o processo aberto: cerca de 160 a 180 ms na maioria, 722 ms na primeira. O mapa de ratings baixa o mesmo CSV de 38 KB a cada chamada, mesmo para um só país. Não existe cache de respostas.

## Instalação

| Cenário | n | Tempo até o `tools/list` | Disco (cache + instalação) |
| --- | ---: | ---: | ---: |
| **Hoje**, `npx github:`, cache vazio | 4 | 21,0 / 24,3 / 24,7 / 43,6 s | cerca de 157 MB |
| Pacote pronto, cache vazio | 3 | 8,5 / 9,8 / 9,9 s | cerca de 135 MB |
| Pacote pronto sem Playwright e `tsx`, cache vazio | 3 | 4,9 / 5,3 / 5,4 s | cerca de 51 MB |
| **Hoje**, `npx github:`, já em cache | 7 | mediana 3,1 s | |
| Pacote pronto, já em cache | 5 | mediana 1,1 s | |

"Pacote pronto" é o `.tgz` do `npm pack` com o `dist` já compilado, instalado por `npx` a partir de um arquivo local. Aproxima uma publicação no npm, mas não inclui o download do próprio pacote (189 KB) nem a consulta de versão ao registro.

- **Por que o frio é lento:** o `npx` clona o repositório, instala também as dependências de desenvolvimento e compila com o TypeScript pelo script `prepare`.
- **Por que o quente ainda leva 3 s:** registrei as chamadas ao `git`. Mesmo com tudo em cache, o `npx` faz `git ls-remote` e `git clone` a cada início. `--prefer-offline` não ajudou (3,6 s).
- **Risco de falha no primeiro uso:** o limite padrão de inicialização do Claude Code é de [30 s (`MCP_TIMEOUT`)](https://code.claude.com/docs/en/env-vars). Uma das quatro execuções passou disso. Não testei a falha dentro do Claude Code.

### Peso das dependências

Instalação do `npx`, cerca de 55 MB em `node_modules`:

| Pacote | MB | Uso em execução |
| --- | ---: | --- |
| `playwright` + `playwright-core` | 18,8 | Só no login |
| `esbuild` (via `tsx`) | 10,6 | Nenhum quando `dist` existe |
| `@modelcontextprotocol/sdk` | 6,1 | Sempre |
| `zod` | 5,0 | Sempre |
| `mcp-auvp` | 1,4 | Sempre |

`playwright` e `tsx` respondem por mais da metade do espaço. O `npm ci` de desenvolvimento ocupa cerca de 101 MB, com o TypeScript (24 MB) em primeiro.

### Navegador do Playwright

- **O `npm install` não baixa navegador.** No lockfile, o Playwright 1.60.0 não tem script de instalação.
- **Tamanho do download**, pelo cabeçalho `Content-Length` do CDN oficial, sem baixar (Chrome for Testing 148.0.7778.96, macOS arm64): [Chrome](https://cdn.playwright.dev/builds/cft/148.0.7778.96/mac-arm64/chrome-mac-arm64.zip) 169 MiB e [headless shell](https://cdn.playwright.dev/builds/cft/148.0.7778.96/mac-arm64/chrome-headless-shell-mac-arm64.zip) 92 MiB, total de 262 MiB compactados. O Chrome completo tem 175 MiB no Linux e 182 MiB no Windows. O espaço após extrair não foi medido.
- **Lendo `src/auth/browser-login.ts`:** o login visível tenta primeiro o Chrome do sistema (`channel: "chrome"`), mas a renovação silenciosa usa `chromium.launch({ headless: true })`, que depende do navegador do Playwright. Quem só tem o Chrome provavelmente loga, mas não renova em silêncio. Isso é inferência; não foi testado.

## O que isso implica para as decisões

**Desenho das tools ([#13](https://github.com/rod-moraes/mcp-auvp/issues/13))**

1. Tratar o tamanho das respostas antes do catálogo: é onde estão os maiores custos.
2. Remover ou refazer `get_page_route`, e tirar ou filtrar `includeIndicators`.
3. Adotar JSON compacto como padrão. É uma mudança em um só lugar, com ganho em todas as tools.
4. Definir um teto comum, com paginação e aviso de corte. Sugestão: ficar abaixo de 10 mil tokens, o ponto em que o Claude Code avisa.
5. Reduzir a quantidade de tools, não só o texto delas. Para ficar abaixo de 50 é preciso juntar ou esconder mais da metade.
6. Medir as propostas nos dois tipos de cliente: com busca de tools, nomes e instruções importam mais; sem ela, pesa o total de schemas.

**Distribuição ([#15](https://github.com/rod-moraes/mcp-auvp/issues/15))**

1. Entregar o `dist` já compilado traz o maior ganho: de 21 a 44 s para cerca de 10 s na primeira vez, e de 3,1 para cerca de 1,1 s nas seguintes.
2. Tirar Playwright e `tsx` da instalação obrigatória reduz a primeira vez para cerca de 5 s e o disco em cerca de 84 MB. O login precisaria instalar ou localizar o navegador sob demanda.
3. `tsx` pode virar dependência de desenvolvimento se o pacote sempre levar o `dist`.

**Cache:** o CSV do mapa de ratings é o primeiro candidato claro. Os demais dependem de medir chamadas com login.

## Achado à parte

`auvp_analitica_get_ranking` com `limit: 100` devolveu 10 linhas, o mesmo resultado de `limit: 10`, sem avisar. O schema anuncia até 100. Testado uma vez e sem login; com login pode ser diferente.
