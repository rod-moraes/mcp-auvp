# APIs atuais da Analítica

Pesquisa do ticket [#9](https://github.com/rod-moraes/mcp-auvp/issues/9), feita em 27/12/2026 contra `https://analitica.auvp.com.br`. Somente leitura. Traz apenas rotas, parâmetros e formatos.

## Resumo

- **A sessão salva estava vencida.** `/api/auth/me` devolve 401 e os tokens do cookie já expiraram. Tudo abaixo foi medido **sem login**. `GET /api/session` responde 200 mesmo assim e por isso não serve para testar login.
- Das 45 tools: **29 respondem** (algumas com ressalvas), **1 falha por erro nosso** (`get_codes_dres`), **14 exigem login** e ficaram pendentes, e **1 parece morta** (`get_subscription_status`).
- **Cookie vencido quebra páginas públicas.** Com ele, `/rankings/*` e as demais páginas devolvem a tela "Login AUVP" com HTTP 200. `get_ranking` acusa erro de leitura e `get_page_route` devolve a tela de login como sucesso. Sem cookie, as duas funcionam.
- **`/api/dividends` não está vazio.** O período precisa ser `5Y`; com `5` a API devolve listas vazias e só o `lastDividend`.
- **Há 18 rotas de leitura úteis que respondem sem login e não têm tool.** As principais: busca, tabela de ativos com filtros, histórico de indicador, média do setor e comparação.

## Como foi medido

- **Tools:** os 45 handlers de [`tools.ts`](../../src/analitica/tools.ts) foram chamados direto, com até 3 requisições simultâneas. Exemplos: PETR4, BBAS3, WEGE3, HGLG11 e AAPL.
- **Scripts não executados:** `scan:analitica` e `audit:analitica` passam por `callAuvpTool`, que em um 401 tenta renovar o login com o perfil salvo do navegador ([`registry.ts`](../../src/mcp/registry.ts)). As mesmas chamadas foram refeitas sem esse caminho. `discover_endpoints.py` também não rodou; foi trocado pela leitura dos bundles.
- **Rotas do site:** lidas do [`robots.txt`](https://analitica.auvp.com.br/robots.txt), dos 4 sitemaps que ele lista (1.675 URLs), do HTML de cerca de 60 páginas e de cerca de 1.800 arquivos em `/_next/static/chunks/`.
- **Tamanho:** bytes do JSON compacto. A resposta do MCP sai indentada e fica cerca de 20% a 80% maior.

Legenda da situação:

| Situação | Significado |
|---|---|
| OK | Respondeu com dados no formato esperado |
| Parâmetro | A rota funciona, mas nossa chamada, padrão ou exemplo está errado |
| Login | 401 sem login; não dá para saber se também exige plano |
| Plano | A própria API diz que é só para assinantes |
| Morta | 404 na API e sem uso no site atual |

## Tabela por tool

Os nomes omitem o prefixo `auvp_analitica_`.

### Dados de ativos e mercado

| Tool | Rota | Parâmetros | Situação | Tamanho | Recomendação |
|---|---|---|---|---|---|
| `get_code` | `GET /api/codes` | `code` | OK | 0,2 KB | Juntar à busca |
| `get_quotes` | `GET /api/quotes/:ticker` | `period` | OK | 1m 6 KB; 1y 16 KB; 5y 82 KB; 10y 164 KB; max 440 KB | Limitar a `1m`, `6m`, `1y`, `5y`, `10y`, `max` (minúsculas); outros valores testados voltam `[]`. Reduzir a data e fechamento |
| `get_balance` | `GET /api/balance` | `codes`, `indicators`, `dres`, `period`, `from`, `to`, `frequency`, `formatted`, `max` | Parâmetro | 0,1 a 0,4 KB | `period` só com número; incluir `max=true` e `exchanges` |
| `get_dres` | `GET /api/dres` | `asset`, `dre`, `period`, `aggregate`, `is_fund` | Parâmetro | 35 KB sem `aggregate`; 0,3 KB com `5Y` + `ANUAL` | Padrão `period=5Y`, `aggregate=ANUAL` |
| `get_dividends` | `GET /api/dividends` | `code`, `period`, `aggregate` (os três obrigatórios) | Parâmetro | 0,4 KB com `5`; 33 KB com `5Y` | Padrão `5Y` + `ANUAL`; devolver `data` e `lastDividend`, e a lista completa só sob pedido |
| `get_share_holders` | `GET /api/share-holders` | `ticker` | OK | 1 a 7 KB | Remover itens `null` (1 de 8 em PETR4, 27 de 69 em WEGE3), como faz o fork |
| `get_documents` | `GET /api/documents` | `code`, `from`, `to`, `page`, `type` | Parâmetro | 5 KB (10 itens) | Preencher `from`/`to`: sem eles vem `[]` em vez de `{data,total}` |
| `get_credit_portfolio` | `GET /api/credit-portfolio` | `companyId`, `report`, `period`, `aggregate` | Parâmetro | 0,6 a 4 KB | Só há dados para bancos. O scan usa o id da Petrobras (340) e recebe vazio. Aceitar ticker |
| `get_codes_dres` | `GET /api/codes/dres` | `from`, `to`, `key`, **`codes`** | Parâmetro (falha sempre) | 0,5 KB com `codes` | A tool não envia `codes` e recebe HTTP 200 com `body.message = "Bad request"`. Incluir `codes` |
| `get_rentability` | `GET /api/rentability/:ticker` | `period` | Parâmetro | 1y 76 KB; 2 anos 153 KB; 5 anos 378 KB; 10 anos 734 KB | Aceita `1y` ou número de anos; `6m` e `max` dão 400. Expor `monthly_investment`, `reinvest_dividends`, `from`, `to`; devolver resumo |
| `get_rentability_config` | `GET /api/rentability/config/:ticker` | nenhum | OK | < 0,1 KB | Juntar a `get_rentability` |
| `get_fii_summary` | `GET /api/fii-summary/:ticker` | nenhum | Login | pendente | Retestar com login |
| `get_asset_tooltip` | `POST /api/bff?key=asset-image-tooltip` | `code` | OK, com ressalva | 0,3 KB | `rating` vem `null` sem login; incluir `exchange` |
| `get_currency_quote` | `GET /api/currency-quote` | `currency` | Parâmetro | < 0,1 KB | Das moedas testadas, só USD tem valor; EUR, GBP, JPY, CAD e BRL voltam `quote: null`. Avisar |
| `list_indices_quotes` | `GET /api/index/list-with-last-quote` | nenhum | OK | 6 KB | Manter |
| `list_rates` | `GET /api/rate/list-with-last-value` | nenhum | OK | < 0,1 KB | Juntar aos índices |

### Rankings e descoberta

| Tool | Rota | Parâmetros | Situação | Tamanho | Recomendação |
|---|---|---|---|---|---|
| `get_ranking` | `GET /rankings/:segment/:type` (HTML) | `page`, `limit` | Parâmetro; falha com cookie vencido | 19 KB para 50 itens; 355 KB com `includeIndicators`; HTML de origem perto de 590 KB | Trocar por `/api/assets-list/query`. Enquanto existir: detectar a tela de login, limitar `limit` a 50 (60, 80 e 100 viram 10 itens) e aceitar `fiis` |
| `get_home_ranking` | `POST /api/bff?key=home-rankings` | `companyType`, `country`, `rankingType` | OK | 0,3 KB (3 itens) | Remover: coberta pelo ranking |
| `rank_codes_by_rating` | `GET /api/codes/ranked-by-rating` | `rating_type`, `limit`, `page`, `type` | Login | pendente | Devolve HTTP 200 com `body.message = "Unauthorized"`: tratar como erro. A [página equivalente](https://analitica.auvp.com.br/rankings/viabilidade?classification=blue) diz ser exclusiva para assinantes |
| `list_most_viewed` | `GET /api/views/most-viewed` | `companyType`, `limit` | OK | 5 KB para 20 itens | Opcional |
| `list_views` | `GET /api/views` | `limit` | Login | pendente | Baixo valor |
| `get_page_route` | páginas do site | `path`, `rsc` | OK só sem cookie vencido | PETR4: 6 MB | Remover, ou devolver só dados extraídos |
| `list_observed_routes` | catálogo local | nenhum | OK | 2 KB | Remover das tools; é informação de desenvolvimento |

### Notícias e vídeos

| Tool | Rota | Parâmetros | Situação | Tamanho | Recomendação |
|---|---|---|---|---|---|
| `list_news` | `GET /api/news` | `asset`, `page` | OK | 11 KB para 20 itens | `asset` é opcional na API; incluir `search` e `limit` |
| `list_news_categories` | `GET /api/news/categories` | nenhum | OK | 2 KB | Remover: não achamos filtro por categoria na API usada pelo site |
| `list_videos` | `GET /api/videos` | `asset`, `page` | OK | 4 KB por ativo; 19 KB sem ativo | `asset` é opcional na API |
| `get_live_video_status` | `GET /api/videos/in-live` | nenhum | OK | < 0,1 KB | Remover ou juntar a vídeos |

### Conta e personalização

| Tool | Rota | Parâmetros | Situação | Tamanho | Recomendação |
|---|---|---|---|---|---|
| `get_me` | `GET /api/auth/me` | nenhum | Login | pendente | Usar esta rota como teste de sessão |
| `get_session` | `GET /api/session` | nenhum | OK | < 0,1 KB | Remover: responde mesmo sem login |
| `is_premium` | `GET /api/auth/is-premium` | nenhum | OK | < 0,1 KB | Juntar a `get_me`. Sem login devolve `false`, o que parece "sem plano" |
| `get_credits` | `GET /api/credits` | nenhum | OK | 0,1 KB | Juntar a `get_me`; o consumo é um `POST` separado |
| `get_pay_wall` | `GET /api/pay-wall` | nenhum | OK | < 0,1 KB | Remover |
| `get_feature_flags` | `GET /api/feature-flags/user` | nenhum | OK (vazio sem login) | < 0,1 KB | Remover |
| `get_onboard_start` | `GET /api/onboard/start` | nenhum | Login | pendente | Remover |
| `get_onboard` | `GET /api/onboard` | `scope` | Login | pendente | Remover |
| `list_subscriptions` | `GET /api/subscriptions` | nenhum | Login | pendente | Não achada nos bundles atuais; confirmar com login |
| `get_subscription_status` | `GET /api/subscriptions/status` | nenhum | Morta (provável) | página 404 | Remover. Dá 404 com e sem cookie, não 401, e não aparece nos bundles |
| `list_notifications` | `GET /api/notifications` | nenhum | OK (`[]` sem login) | pendente | Retestar com login; o site lê `notRead` da resposta |
| `get_user` | `GET /api/users/:userId` | `userId` | Login | pendente | Remover: `get_me` cobre |
| `get_last_answer_feedback` | `GET /api/users/:userId/meta/last-answer-feedback` | `userId` | Login | pendente | Remover |
| `list_favorites` | `GET /api/favorites/list` | nenhum | Login | pendente | Manter; o site também usa `GET /api/favorites` |
| `get_alerts` | `GET /api/alerts` | `asset` | Login | pendente | Manter |
| `get_reviews` | `GET /api/reviews` | `code` | Login | pendente | O site espera contagens (`positive`, `total`, `userReview`), não textos |
| `get_assets_config` | `GET /api/assets-config` | `companyType`, `countryType` | Login | pendente | Provável tela administrativa; candidata a remoção |
| `get_column_templates` | `GET /api/column-templates` | `type` | Login | pendente | Remover: configuração visual |

Na contagem, "Parâmetro" conta como resposta, exceto `get_codes_dres`, que falha sempre.

## Achados do fork lzzhenrique

| Achado | Commit | Resultado |
|---|---|---|
| `/api/balance` quer `period=5`, não `5Y` | [8563ec21](https://github.com/lzzhenrique/mcp-auvp/commit/8563ec21) | **Confirmado.** `5Y` e `MAX` dão 500; `1`, `5` e `10` respondem. O site também manda número |
| `frequency=annual` falha ou traz só o ano atual | [8563ec21](https://github.com/lzzhenrique/mcp-auvp/commit/8563ec21) | **Causa diferente.** O que reduz a um ano é a falta de `period`. Com `period=5`, `frequency=annual` devolve a série normal |
| `/api/dividends` volta vazio, só `lastDividend` | [0dc796cd](https://github.com/lzzhenrique/mcp-auvp/commit/0dc796cd), [8563ec21](https://github.com/lzzhenrique/mcp-auvp/commit/8563ec21) | **Erro de parâmetro, não de login.** `5` devolve vazio; `5Y`, `10Y`, `12M` e `MAX` trazem dados, mesmo sem login |
| `/api/dres` precisa ser compactado no cliente | [0ddf37e6](https://github.com/lzzhenrique/mcp-auvp/commit/0ddf37e6) | **Quase desnecessário.** `period=5Y&aggregate=ANUAL` já devolve `[{date,value,currency}]`. O código do fork ainda serve se quisermos o acumulado do ano corrente, que não veio nessa chamada |
| `share-holders` traz itens nulos | [0dc796cd](https://github.com/lzzhenrique/mcp-auvp/commit/0dc796cd) | **Confirmado** |
| `rating`: yellow e blue | [4ccc4195](https://github.com/lzzhenrique/mcp-auvp/commit/4ccc4195) | **Confirmado e completado** abaixo |

O formato do período muda de rota para rota:

| Rota | `period` | `aggregate` |
|---|---|---|
| `/api/balance` | `5`, `10`, ou `max=true` | não usa |
| `/api/dividends` | `12M`, `5Y`, `10Y`, `MAX` | `ANUAL`, `TRIMESTRAL`; `true` e `MENSAL` se comportam como trimestral |
| `/api/dres` | `5Y`, `10Y` | `ANUAL`, `TRIMESTRAL`; `true` se comporta como trimestral |
| `/api/quotes/:ticker` | `1m`, `6m`, `1y`, `5y`, `10y`, `max` | não usa |
| `/api/rentability/:ticker` | `1y`, `2`, `5`, `10` | não usa |

A tool deveria receber um período único e traduzir para cada rota.

**Limite sem login:** `balance`, `dividends` e `dres` agregado param em cerca de 5 anos, mesmo pedindo 10. Não sabemos se isso vem da falta de login ou de plano.

### Cores do Selo de Viabilidade

Nomes, legendas e números estão no bundle do site (chunk [81074](https://analitica.auvp.com.br/_next/static/chunks/81074-b9cdf83e9e7434be.js) e chunks da página de ativo).

| `rating` | Número | Nome no site | Legenda no site |
|---|---|---|---|
| `blue` | 4 | Azulim | Empresa considerada confiável |
| `green` | 3 | Viável | É viável para estudo |
| `yellow` | 2 | Requer atenção | Pode ser viável para estudo, com ressalvas |
| `red` | 1 | Bomba | Não é considerada viável para estudo |
| `gray` | 0 | Sem dados | Sem dados |
| `your_criteria` | 5 | A seu critério | A AUVP não considera Fundos de Papel viáveis, mas mostra os dados |

**Cuidado:** sem login, `/api/search` devolve `gray` para todos os ativos testados e as outras rotas devolvem `null`. Nesse caso, `gray` não prova que faltam dados. A tool deve dizer "selo indisponível sem login".

## Rotas novas

### Leitura que responde sem login

| Rota | Parâmetros | Formato | Tamanho | Prioridade |
|---|---|---|---|---|
| `GET /api/search/unified` | `q`, `limit`, `types`, `countries` | `{items[], total, page, limit}` com código, nome, setor, país e cotação | 4 KB para 10 | **Alta** |
| `GET /api/assets-list/query` | `assetType` (ex. `stock`, `fii`, `etf`), `country`, `page`, `limit`, `total`, `sortKey`, `order`, `kpis` (repetível), `sector`, `sub_sector`, `segment`, `valueMarket`, `states`, `national`, `ratings`, `onlyFavorites`, `onlyOneTicker` | `{data[], pagination, sorting}` | 8 a 10 KB para 20 | **Alta:** ranking e filtro em JSON |
| `GET /api/assets-list` | `codes` e `kpis` (repetíveis) | lista com cotação e indicadores | 0,4 KB por ativo | **Alta** |
| `GET /api/indicators` | `indicator`, `asset`, `aggregate`, `period`, `company_type`, `exchange` | `[{date,value,currency}]` | 0,3 KB | **Alta** |
| `GET /api/indicators/:ticker/average` | `indicator`, `exchange` | média do ativo, média do setor e valor atual | 0,6 KB | **Alta** |
| `GET /api/indicators/compare` | `codes` (repetível), `indicator`, `from`, `to` | `{indicator, codes, series[], segment_keys}` | 0,6 KB | **Alta** |
| `GET /api/indicators/types` | nenhum | 90 indicadores com chave, nome, descrição e fórmula | 54 KB | Média: guardar só as chaves |
| `GET /api/etfs/portfolio` | `issuer_id`, `page`, `limit`, `search` | `{data[], total}` com a carteira do ETF | 4 KB para 10 | Média |
| `GET /api/etfs/portfolio/sectors` | `issuer_id` | percentual por setor | 0,2 KB | Média |
| `GET /api/etfs/portfolio/countries` | `issuer_id` | percentual por país | 0,4 KB | Média |
| `GET /api/index/:code/companies` | nenhum | composição do índice | 20 a 34 KB | Média |
| `GET /api/index/:code/compare-rentabilities` | `from`, `to` | rentabilidade do índice, CDI e IBOV | 14 KB em 5 anos | Média |
| `GET /api/index/:code/indicator-history` | `from`, `to`, `sector`, `indicator` | série diária | 139 KB em 6 anos | Média, com amostragem |
| `GET /api/index/:code/sectors` | nenhum | setores do índice | 1 KB | Baixa |
| `GET /api/sectors` | `type`, `country` | setores com nota em número | 2 a 3 KB | Média |
| `GET /api/issuers` | `search` | nomes de emissores de renda fixa | < 0,1 KB | Baixa |
| `GET /api/community-votes` | `asset`, `dataType`, `dataKey`, `referenceDate` | contagens e percentuais | 0,1 KB | Baixa |
| `GET /api/videos/tags` | nenhum | etiquetas de vídeo | 1 KB | Baixa |

Também respondem `/api/search/unified/options` (valores dos filtros, 8 KB) e `/api/search?query=&type=&national=` (busca antiga). `/api/segments?sub_sector=` respondeu `[]` em todos os ids tentados; falta descobrir um id válido.

`/api/assets-list/query` é irregular: levou de 0,5 s a 26 s e devolveu 20 itens com `limit=5`. Precisa de timeout maior e de cache antes de substituir `get_ranking`.

O catálogo atual registra `q` em `/api/search`, mas o nome certo é `query`.

### Leitura que exige login ou plano

| Rota | Resposta | Observação |
|---|---|---|
| `GET /api/etfs/by-asset?code=` | 403: "apenas para assinantes" | ETFs que contêm um ativo. Único bloqueio de **plano** confirmado pela API |
| `GET /api/summaries/:ticker` | 401 | Resumo do ativo. Alta prioridade para retestar |
| `GET /api/summaries/pending/:ticker` | não testada | Estado de geração do resumo |
| `GET /api/advanced-search` | 401 | Filtros salvos |
| `GET /api/favorites`, `?symbol=` | 401 | Favoritos |
| `GET /api/favorites/list/:id/get-link` | não testada | Link de compartilhamento |
| `GET /api/user-tags/check?tag=` | 401 | Etiqueta do usuário |

### Páginas sem API JSON encontrada

O conteúdo destas páginas vem montado do servidor, em HTML ou RSC (170 a 420 KB):

- `/acoes/agenda-de-dividendos`, `/fiis/agenda-de-dividendos`, `/stocks/agenda-de-dividendos`, `/reits/agenda-de-dividendos`
- `/acoes/previsao-de-dividendos` e `/agenda-de-resultados`
- `/renda-fixa` e `/renda-fixa/:id`

Páginas que não estão no nosso catálogo: `/small-caps`, `/videos`, `/ativos`, `/favoritos`, `/alertas`, `/indices/:code`, `/etfs/:ticker`, `/etfs/by-asset`, `/etfs/comparar`, `/fiis/comparar`, `/stocks/comparar`, `/stocks/historico-pl-snp`, `/rankings/fiis`, `/rankings/etfs`, `/rankings/viabilidade` e as páginas por setor.

Rankings: `/rankings/fiis` respondeu com `dividend_yield`, `liquidez` e `menor_p_vp`; o site também aponta para `maior_p_vp` e `altas_30_dias` (não testados). Em `/rankings/acoes`, os tipos `upside_graham`, `upside_bazin` e `altas_12_meses` do nosso enum não têm dados sem login e não aparecem entre os links do site; retestar com login.

### Escrita (não testada)

Só leitura do bundle; nenhuma chamada foi feita.

- **Privada da conta:** `POST /api/alerts` e `PUT`/`PATCH`/`DELETE /api/alerts/:id`; `POST /api/favorites`; `POST /api/favorites/list` e `PUT`/`DELETE /api/favorites/list/:id`; `PUT /api/favorites/list/add-to-list` e `switch-to-list`; `POST /api/advanced-search` e `PUT`/`DELETE /api/advanced-search/:id`; `PUT /api/notifications/:id` e `read-all`.
- **Visível para outros, fora do escopo:** comentários, reações, avaliações, votos da comunidade e link público de favoritos.
- **Administrativa, não expor:** edição de notícias, vídeos, resumos, indicadores, índices e limpeza de cache.

## Problemas do cliente a corrigir

1. **Erro escondido em HTTP 200.** `ranked-by-rating` e `codes/dres` devolvem `{status, body:{message}}` com 200. O scan e o audit contam isso como sucesso.
2. **Tela de login com HTTP 200.** Detectar o HTML "Login AUVP" e tratar como sessão vencida.
3. **Cookie vencido em rota pública.** Repetir sem cookie quando a rota não exige login.
4. **Teste de sessão.** Trocar `/api/session` por `/api/auth/me` em [`ensure-auth.ts`](../../src/auth/ensure-auth.ts).

## O que falta

- Retestar com login as 14 tools marcadas "Login", as notificações e a tabela de rotas com login ou plano.
- Repetir logado, com e sem plano, para separar os dois bloqueios: limite de 5 anos, `rating` e rankings sem dados.
- Conferir `/api/subscriptions/status` com sessão válida antes de removê-la.
- Um dos cerca de 1.640 chunks dinâmicos respondeu 404 e não foi lido. Páginas não abertas podem ter chunks próprios; a lista de rotas novas pode não ser completa.
