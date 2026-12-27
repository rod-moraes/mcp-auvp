# Projetos vizinhos do ecossistema AUVP

Pesquisa do ticket [#6](https://github.com/rod-moraes/mcp-auvp/issues/6), feita em 27/12/2026.

Os projetos foram lidos em clones rasos, nos commits citados. Nada foi instalado nem executado. Nenhuma chamada foi feita com login; houve só consultas anônimas para conferir se algumas rotas e o OAuth respondem.

**Níveis de evidência**

- **[anônimo]**: conferido por mim em 27/12/2026, sem login.
- **[sessão do autor]**: o autor diz ter visto com a conta dele. Não repeti.
- **[código]**: aparece no código do projeto, sem prova de que funciona.
- **[inferido]**: dedução do autor ou minha.

## Resumo

1. **Finanças tem credencial oficial que dispensa navegador.** Dois projetos usam API key (`x-api-key`) direto na REST, e o site oferece chave "só leitura". É o caminho mais simples para o login de Finanças.
2. **O OAuth oficial (`financas-mcp`) funciona com PKCE e callback fixo na porta 8765.** Falta provar com login se o token serve na REST ou só em `/mcp`.
3. **Carteira, Analítica e Comunidade continuam sem caminho oficial.** Todos os vizinhos usam a sessão do navegador.
4. **Há 24 rotas aproveitáveis ou relevantes que não temos**, com destaque para `/api/search/unified`, `/investments`, `/loans`, `/items/resync` e o PIAR.
5. **O cálculo de aporte já foi reconstruído por terceiros.** Ele distribui o valor entre classes e ativos; não escolhe só o ativo de maior nota, como o FAQ sugere.
6. **O melhor vizinho é `dkribeiro/auvp-investimentos` (MIT)**, seguido de `bernardosevero/carteira-auvp` (MIT).

## Projetos e licenças

| Projeto | Commit lido | Licença | O que tem | Uso permitido |
|---|---|---|---|---|
| [dkribeiro/auvp-investimentos](https://github.com/dkribeiro/auvp-investimentos/tree/d32810e6b7a671bdcb4516883598639cac72f938) | `d32810e` | MIT | Skill do Claude com mapa de Analítica, Carteira, PIAR e Finanças | Copiar com aviso de licença |
| [bernardosevero/carteira-auvp](https://github.com/bernardosevero/carteira-auvp/tree/d35693ac48ca12c36e1c47cca8bce3e1a4251865) | `d35693a` | MIT | App com cliente AUVP somente leitura e regras de resposta automática | Copiar com aviso de licença |
| [eliasousa/groot](https://github.com/eliasousa/groot/tree/278bd278ef9709810d2c816a55da1a4b314c4c9e) | `278bd27` | MIT | Implementação própria do aporte, em Ruby. Não acessa a AUVP | Copiar com aviso de licença |
| [AntonioHamilton/AUVP-financial-agent](https://github.com/AntonioHamilton/AUVP-financial-agent/tree/7bb6be0771dc1f4fe347c3a3307d9b8f46244015) | `7bb6be0` | MIT | Agente e skills de processo, pela tela. Sem rotas | Copiar com aviso de licença |
| [LuisForasteiro/diagrama_pantaneiro](https://github.com/LuisForasteiro/diagrama_pantaneiro/tree/ed8710f0341e6fcfcf7048a98d543d1624e4a3b2) | `ed8710f` | MIT, com ressalva | Variante do projeto de LucasGazula | **Tratar como só ideias**: o README diz que nasceu do commit inicial de um projeto sem licença |
| [macielti/grass](https://github.com/macielti/grass/tree/168ec674d2ca222c63da5e2c7cebc16fe96a8201) | `168ec67` | EPL-2.0 (ou GPL-2.0+) | Esqueleto de MCP em Clojure, **sem nenhuma tool** (`:handlers []`) | Nada a aproveitar |
| [LucasGazula/diagrama_pantaneiro](https://github.com/LucasGazula/diagrama_pantaneiro/tree/45c9a7b8976666137aeafa14358d1af535e5be75) | `45c9a7b` | Sem licença | Aporte comparado com respostas capturadas da AUVP | Só ideias |
| [gustavocotalima/UOVP](https://github.com/gustavocotalima/UOVP/tree/1719acca9ab3af8eb424b5ca3d3f6caf8e1178f6) | `1719acc` | Sem licença | Reconstrução mais detalhada do aporte; MCP próprio só leitura | Só ideias |
| [joaoGabriel55/auvp-portfel](https://github.com/joaoGabriel55/auvp-portfel/tree/63119628535e73c8d8085d5a7ab0463e43057523) | `6311962` | Sem licença | Cliente e CLI da Carteira, com escrita | Só ideias |
| [franklinclf/gata-molhada-finance](https://github.com/franklinclf/gata-molhada-finance/tree/8cf52ab14e4ddd2f74f9ed8f3a273d47751fbce6) | `8cf52ab` | Sem licença | Finanças por API key, com rotas novas | Só ideias |
| [liviabelirocha/finances-neon](https://github.com/liviabelirocha/finances-neon/tree/57ec82f51c1f4304ce2bef5fd2d896dc4319054b) | `57ec82f` | Sem licença | Finanças por API key, somente leitura | Só ideias |
| [josenicomaia/auvp-analitica-python-client](https://github.com/josenicomaia/auvp-analitica-python-client), [gustavo-balbs/auvp-chat](https://github.com/gustavo-balbs/auvp-chat) | — | — | Repositórios vazios | Nada |

Também vi, sem integração com APIs da AUVP: `LeonardoLpds/sugestao-auvp` (dados fictícios), `CarlosPena00/cerrado-portfolio-insights` (usa Investidor10), `tcr235/Diagrama-do-cerrado`, `MBerna380/diagrama_cerrado`, `Tatarotus/diagrama-cerrado`, `JoaoMarceloUnipar2024/Diagrama-do-Cerrado` e `KleberBarilli/OpenHolder`. A checagem desses foi rápida, por busca de termos.

**O nosso próprio repositório não tem licença.** O `carteira-auvp` [registra isso](https://github.com/bernardosevero/carteira-auvp/blob/d35693ac48ca12c36e1c47cca8bce3e1a4251865/docs/auvp.md) e diz que reescreveu tudo do zero por esse motivo.

## Formas de autenticar

| Forma | Produto | Precisa de navegador? | Situação |
|---|---|---|---|
| API key em `x-api-key` | Finanças | Só para criar a chave | Oficial |
| OAuth `financas-mcp` | Finanças | Uma vez, no login | Oficial para `/mcp`; REST por confirmar |
| `localStorage["auvp-web@token"]` | Carteira | Sim | Não oficial; já usamos |
| Cookies + `X-XSRF-TOKEN` | Analítica | Sim | Não oficial; já usamos |
| Cookies IPS | Comunidade | Sim | Não oficial; já usamos |
| `localStorage["piar_access_token"]` | PIAR | Sim | Não oficial; não temos |

### API key de Finanças

- A tela `/settings/api-keys` cria até 10 chaves, com permissão "Só leitura" ou "Leitura e escrita" e validade opcional. O limite é de 60 requisições por minuto, por endpoint e por chave. [sessão do autor] ([minhas-financas.md §2.8](https://github.com/dkribeiro/auvp-investimentos/blob/d32810e6b7a671bdcb4516883598639cac72f938/references/ferramentas/minhas-financas.md))
- `POST /mcp` sem credencial responde 401 dizendo que aceita `x-api-key`, `Authorization: Bearer auvp_...` ou login OAuth. [anônimo]
- `finances-neon` chama `/accounts`, `/budgets`, `/tags` e `/transactions` da REST com `x-api-key`. [código] ([src/lib/auvp.ts](https://github.com/liviabelirocha/finances-neon/blob/57ec82f51c1f4304ce2bef5fd2d896dc4319054b/src/lib/auvp.ts))
- `gata-molhada-finance` faz o mesmo com mais rotas, mas avisa que nenhum teste usou chave real. [código] ([docs/auvp.md](https://github.com/franklinclf/gata-molhada-finance/blob/8cf52ab14e4ddd2f74f9ed8f3a273d47751fbce6/docs/auvp.md))

O uso na REST está em dois projetos, mas não foi testado por mim. Vale um teste rápido com uma chave só leitura.

### OAuth oficial, client `financas-mcp`

Configuração mostrada pelo próprio site: client público, sem secret, escopos `financeiro:read financeiro:write` e porta de callback 8765. [sessão do autor] ([setup.md §3](https://github.com/dkribeiro/auvp-investimentos/blob/d32810e6b7a671bdcb4516883598639cac72f938/references/setup.md))

O que conferi [anônimo]:

- [`/.well-known/oauth-protected-resource`](https://financas-api.auvp.com.br/.well-known/oauth-protected-resource) declara o recurso `https://financas-api.auvp.com.br/mcp`, o servidor `https://sso.auvp.com.br/realms/AUVP` e os dois escopos.
- O 401 de `/mcp` aponta para esse documento em `WWW-Authenticate`, então clientes MCP descobrem o login sozinhos.
- O [SSO](https://sso.auvp.com.br/realms/AUVP/.well-known/openid-configuration) aceita PKCE `S256` e anuncia `refresh_token` e `device_code`. Isso vale para o realm; não prova que o client `financas-mcp` pode usar os dois.
- O `redirect_uri` aceita `http://localhost:8765/callback` e `http://127.0.0.1:8765/callback`. A porta 43111 e um domínio externo foram recusados. A porta é fixa: se estiver ocupada, o login falha.

Consequências para o ticket [#14](https://github.com/rod-moraes/mcp-auvp/issues/14):

- O login de Finanças pode sair do Playwright: abrir o navegador padrão, receber o código em 8765 e trocar por token com PKCE.
- O token foi emitido para o recurso `/mcp`. **Não sabemos se a REST o aceita.** Se não aceitar, as opções são API key na REST ou repassar as chamadas para `/mcp`.
- Esse OAuth cobre só Finanças. Ele não abre Carteira, Analítica, Comunidade ou PIAR.
- `financas-mcp` é um client da AUVP. Ele foi publicado para assistentes de IA, mas usá-lo dentro do nosso MCP é uma decisão a tomar com consciência: a AUVP pode mudá-lo.

### Sessões dos outros produtos

- O token da Carteira é um JWT de 7 dias, sem renovação; em 401 o site desloga. [sessão do autor] ([auvp.md, "Session and tickers"](https://github.com/bernardosevero/carteira-auvp/blob/d35693ac48ca12c36e1c47cca8bce3e1a4251865/docs/auvp.md))
- O `carteira-auvp` lê a validade do JWT ao capturar e guarda `expiresAt` por módulo. Assim avisa que expirou antes de a chamada falhar. ([scripts/auvp-login.ts](https://github.com/bernardosevero/carteira-auvp/blob/d35693ac48ca12c36e1c47cca8bce3e1a4251865/scripts/auvp-login.ts))
- Ele também permite logar só nos módulos pedidos e guarda as credenciais cifradas (AES-256-GCM).
- `auvp-portfel` captura o token da Carteira com um bookmarklet que o passa na URL. É prático, mas expõe o token no endereço; não recomendo. ([Connect.tsx](https://github.com/joaoGabriel55/auvp-portfel/blob/63119628535e73c8d8085d5a7ab0463e43057523/app/src/Connect.tsx))

## Rotas que não temos

Comparação com `src/*/catalog.ts` e `src/*/tools.ts` no `main`.

### Finanças (`financas-api.auvp.com.br`)

| Rota | Para que serve | Evidência |
|---|---|---|
| `GET /investments` | Posições de todas as conexões e totais por instituição | Responde 401 [anônimo]; formato [código] |
| `GET /loans` | Empréstimos, financiamentos e cheque especial | Responde 401 [anônimo]; formato [código] |
| `GET /items` | Conexões bancárias, última e próxima leitura, fim do consentimento | Responde 401 [anônimo]; formato [código] |
| `GET /accounts/connection-health` | Quais conexões precisam de ação | [código] |
| `GET /items/resync` | Mostra se há cota para atualizar | [código] |
| `POST /items/resync` | Pede leitura dos bancos; uma vez a cada 24 h, 429 com `nextAvailableAt` | [código] |
| `POST` e `DELETE /transactions/:id/tags` | Põe e tira tags, com `{ tagIds }` | [código], não verificado pelo autor |
| `GET /dashboard/summary?date=` | Os quatro cards do mês | [sessão do autor] |
| `GET /dashboard/daily-expenses?date=` | Saídas por dia | [sessão do autor] |

O 401 indica que a rota existe: um caminho inventado responde 404. As rotas `[código]` vêm do [adaptador](https://github.com/franklinclf/gata-molhada-finance/blob/8cf52ab14e4ddd2f74f9ed8f3a273d47751fbce6/src/adapters/auvp/adapter.ts) do `gata-molhada-finance`; as de dashboard, do [mapa §5](https://github.com/dkribeiro/auvp-investimentos/blob/d32810e6b7a671bdcb4516883598639cac72f938/references/ferramentas/minhas-financas.md) do `auvp-investimentos`.

**Parâmetros que faltam em `GET /transactions`:** `from`, `to`, `tagIds`, `ignore` e `includeInternalTransfers`. Hoje só filtramos por mês. Com `includeInternalTransfers=true` a API devolve **só** as transferências internas, segundo os dois projetos que usam a rota; a leitura completa exige duas consultas.

### Carteira (`ferramentas-backend.auvp.com.br`)

| Rota | Para que serve | Evidência |
|---|---|---|
| `GET /config/dollar-quote` | Dólar usado nos cálculos | 200 sem login [anônimo] |
| `DELETE /users/assets?type=` | **Apaga todos os ativos de uma classe** | [código] ([api.ts L101](https://github.com/joaoGabriel55/auvp-portfel/blob/63119628535e73c8d8085d5a7ab0463e43057523/app/src/api.ts#L101)) |
| `GET /dados/world-countries.json` (front) | Contorno dos países do mapa | [sessão do autor] |

Não recomendo expor a exclusão por classe. Também existem dados de orçamento doméstico e "Ativos vs Passivos" dentro de `/auth/me`, que nossa tool já descarta por privacidade.

### Analítica (`analitica.auvp.com.br`)

| Rota | Para que serve |
|---|---|
| `GET /api/search/unified?q=&limit=&types=&countries=&market=` | Busca com código, link, bolsa, cotação e **selo de viabilidade** |
| `GET /api/search/unified/options` | Tipos e países aceitos na busca |
| `GET /api/summaries/:ticker` | Resumo do último resultado de ações (o equivalente de FII nós já temos) |
| `GET /api/index/:codigo/companies` | Composição de um índice |
| `GET /api/index/:codigo/compare-rentabilities?from=&to=` | Rentabilidade do índice contra outros |
| `GET /api/etfs/portfolio?issuer_id=&page=&limit=` | Carteira de um ETF |
| `GET /api/etfs/portfolio/sectors` e `/countries` | Exposição do ETF |
| `GET /api/favorites?symbol=` | Se o ativo é favorito |
| `/api/chat-ia/*` | Chat com IA. Consome cota; não recomendo |

Fonte: [analitica.md §20](https://github.com/dkribeiro/auvp-investimentos/blob/d32810e6b7a671bdcb4516883598639cac72f938/references/ferramentas/analitica.md) [sessão do autor]. Hoje não temos tool de busca: o catálogo só cita `/api/search`, que responde 400. Conferi sem login que `search/unified`, `search/unified/options`, `index/IBOV/companies` e `summaries/WEGE3` respondem 401, e que `etfs/portfolio` responde 200 com lista vazia. [anônimo]

**Parâmetros que faltam em rotas que já temos:**

- `/api/balance`: `exchanges` (uma bolsa por código) e `valueFormat`. Um único pedido traz vários ativos e vários anos.
- `/api/codes/dres`: `codes`, que define os ativos comparados. Sem ele, a nossa tool não tem como dizer o que comparar.
- `/api/rentability/:ticker`: `monthly_investment`, `reinvest_dividends` e `exchange`, para o simulador completo.
- `/api/dres` e `/api/dividends`: `aggregate` é `ANUAL` ou `TRIMESTRAL`. Nosso schema aceita booleano, e o scan envia `true`.
- `/api/quotes`, `/api/codes`, `/api/dividends` e `/api/documents`: `exchange`, para ativos do exterior.

Há duas pegadinhas documentadas com sessão real em [auvp-import.md](https://github.com/bernardosevero/carteira-auvp/blob/d35693ac48ca12c36e1c47cca8bce3e1a4251865/docs/auvp-import.md):

- `/api/codes` com ticker inexistente responde **200** com `{ status: 404 }` no corpo.
- `/api/balance` com `period=5Y` ou `ANUAL` responde 500. O período é um número de anos, ou `from` e `to`.

**Páginas novas** (sem JSON próprio observado): `/busca-avancada` com filtros na URL, `/rankings/viabilidade`, `/renda-fixa/:id`, `/historico-taxas-tesouro`, `/carteiras-recomendadas`, `/small-caps`, `/internacional/:pais` e `/acoes/:ticker/simplificada`.

### PIAR (`piar.auvp.com.br`), produto que não temos

- API em `https://piar-auvp-production.up.railway.app/api/v0/`, com bearer de `localStorage["piar_access_token"]`.
- `GET get-profile`: perfil, alocação por classe, geografia e estratégia.
- `GET get-portfolio-recommendation`: carteira compatível, com ativos e pesos.
- Só leitura e só duas rotas: módulo barato. `get-profile` responde 401 sem login. [anônimo]
- Riscos: o endereço é de hospedagem (Railway), não do domínio da AUVP, e pode mudar. A resposta traz nome e id do usuário, que devem ser removidos.

Fontes: [piar.md](https://github.com/dkribeiro/auvp-investimentos/blob/d32810e6b7a671bdcb4516883598639cac72f938/references/ferramentas/piar.md) e [diagrama_coletor.js](https://github.com/dkribeiro/auvp-investimentos/blob/d32810e6b7a671bdcb4516883598639cac72f938/scripts/diagrama_coletor.js) [sessão do autor]. O `piar.md` diz que as rotas não foram testadas diretamente, mas o coletor registra validação em 08/12/2026. Interessa ao ticket [#7](https://github.com/rod-moraes/mcp-auvp/issues/7).

## Regras do Diagrama do Cerrado

### Nota

- **Nota = SIM − NÃO**, embora a tela fale em "0 a 10". Ações usam 11 perguntas (−11 a 11) e FIIs/REITs usam 6 (−6 a 6) no modelo padrão. O usuário pode editar as perguntas, então esses números variam.
- Com todas as perguntas respondidas, a nota tem a mesma paridade do total: 11 perguntas só dão nota ímpar.
- Criptomoedas e renda fixa não têm perguntas. A nota é digitada.
- `diagramResponses` guarda só os ids respondidos com SIM. "Não" e "sem resposta" são iguais para a API.
- As perguntas de FII podem vir com `criterias` vazio; é preciso casar pelo texto.

Fontes: [carteira-diagrama.md §7](https://github.com/dkribeiro/auvp-investimentos/blob/d32810e6b7a671bdcb4516883598639cac72f938/references/ferramentas/carteira-diagrama.md) e [auvp.md](https://github.com/bernardosevero/carteira-auvp/blob/d35693ac48ca12c36e1c47cca8bce3e1a4251865/docs/auvp.md) [sessão dos autores].

**Efeito no nosso código:** `src/carteira/schemas.ts` limita `strength` de 0 a 10 ao criar e editar ativo, então recusa notas negativas válidas e a nota 11. Já `auvp_carteira_update_asset_diagram` deixa o agente mandar a nota pronta; seria mais seguro calculá-la a partir das respostas.

### Metas e elegibilidade

- São sete classes, e as metas somam 100%.
- Todos os ativos contam no patrimônio, mas só os de nota maior que zero recebem aporte.
- Ativo com quantidade 0 não recebe sugestão, segundo o FAQ.
- `value` é o valor **total** da posição em reais, na cotação da última atualização. Não há preço médio nem histórico de compras.
- Renda fixa usa o valor digitado, com quantidade 1.

### Cálculo do aporte: o FAQ e o comportamento divergem

O FAQ da AUVP descreve três passos: achar a classe mais abaixo da meta, olhar as notas e comprar o ativo de maior nota. O `auvp-investimentos` implementa isso, mas declara que [nunca viu o resultado real](https://github.com/dkribeiro/auvp-investimentos/blob/d32810e6b7a671bdcb4516883598639cac72f938/references/ferramentas/carteira-diagrama.md).

Dois projetos compararam seus cálculos com respostas reais de `POST /users/suggestions` e chegaram a uma distribuição **proporcional**:

1. Referência = patrimônio + aporte.
2. Falta da classe = `max(0, referência × meta − valor atual)`. O aporte é dividido na proporção das faltas.
3. Dentro da classe, o ideal de cada ativo é `valor da classe após o aporte × nota ÷ soma das notas`. O valor é dividido na proporção do que falta para cada um.
4. Ativos inteiros são arredondados para baixo. Uma segunda passada tenta usar a sobra.

- `LucasGazula` bate com a captura em R$ 500 e R$ 1.000, mas tem um desvio perto de 1% em R$ 10.000. ([test_algorithm.py](https://github.com/LucasGazula/diagrama_pantaneiro/blob/45c9a7b8976666137aeafa14358d1af535e5be75/backend/tests/services/test_algorithm.py))
- `UOVP` diz reproduzir R$ 5.000, R$ 10.000 e R$ 20.000 com duas passadas e uma reserva entre elas. Aportes muito pequenos têm regras extras. As capturas dele não são públicas. ([explicação](https://github.com/gustavocotalima/UOVP/blob/1719acca9ab3af8eb424b5ca3d3f6caf8e1178f6/docs/allocation/diagrama-do-cerrado/README.pt-BR.md), [plano §6](https://github.com/gustavocotalima/UOVP/blob/1719acca9ab3af8eb424b5ca3d3f6caf8e1178f6/outputs/AUVP_REPLICATION_PLAN.md))

**Recomendação:** continuar usando a API da AUVP como fonte do cálculo. Um cálculo local só vale para simular sem tocar na conta e deve ser apresentado como aproximação. Se for feito, a base com licença limpa é a do [groot](https://github.com/eliasousa/groot/blob/278bd278ef9709810d2c816a55da1a4b314c4c9e/app/models/contribution/suggestion.rb), que segue a mesma ideia, mas não tenta igualar a AUVP.

**`POST /users/suggestions` grava algo?** Não há acordo. O `auvp-investimentos` evita a rota porque a tela diz "o valor salvo é o último aporte". O `auvp-portfel` e o `UOVP` dizem que ela não altera as posições. As duas coisas podem ser verdade: não compra nada, mas guarda o valor digitado.

### Resposta automática às perguntas

O `carteira-auvp` tem regras MIT que sugerem SIM ou NÃO com dados da Analítica, sempre com a evidência e sem gravar antes da confirmação. ([auvp-answers.ts](https://github.com/bernardosevero/carteira-auvp/blob/d35693ac48ca12c36e1c47cca8bce3e1a4251865/src/domain/auvp-answers.ts))

| Pergunta | Regra do projeto para SIM | Corte padrão |
|---|---|---|
| ROE | Acima do corte em pelo menos 80% dos últimos 5 anos | 5% |
| CAGR | Receita **ou** lucro acima do corte em 5 anos | 5% |
| Dividendos (ações) | Pagou em pelo menos N dos últimos 5 anos | 4 |
| Tamanho | Valor de mercado a partir do corte | R$ 10 bi |
| Pouco endividada | Dívida líquida/EBITDA abaixo do corte em todos os anos | 2 |
| P/VP (FII) | Abaixo do corte | 1 |
| Dividendos (FII) | Renda em 10 ou mais meses de cada um dos últimos N anos | 4 |

O corte é o primeiro número no texto da pergunta do usuário, quando existe. Os cortes padrão, os 80% e os 10 meses são escolhas do autor, não regra oficial. Governança, vantagem competitiva, inovação e localização ficam manuais.

### Selo de viabilidade da Analítica

O campo `rating` da busca traduz para `blue` Azulim, `green` Viável, `yellow` Requer atenção e `red` Bomba; `null` é sem dados. É outra medida, separada da nota do Diagrama. Os critérios estão em [analitica.md §2.5](https://github.com/dkribeiro/auvp-investimentos/blob/d32810e6b7a671bdcb4516883598639cac72f938/references/ferramentas/analitica.md); parte da combinação entre eles é [inferido].

## Regras de soma de Finanças

Úteis para o agente não errar contas ([minhas-financas.md §4](https://github.com/dkribeiro/auvp-investimentos/blob/d32810e6b7a671bdcb4516883598639cac72f938/references/ferramentas/minhas-financas.md), tiradas da ajuda do site):

- Transferências entre contas próprias, pagamento de fatura e transações ocultas não entram em nenhuma soma.
- Aporte é a saída com meta "Liberdade Financeira" ou "Metas"; não conta como gasto.
- Saldo restante = renda − gastos − aportado. Resultado do período = renda − gastos.
- O mês de referência pode ser diferente da data. No cartão, vale o mês do vencimento da fatura.
- O id de uma transação importada pode mudar quando a AUVP reimporta; não serve como chave permanente. ([gata-molhada-finance](https://github.com/franklinclf/gata-molhada-finance/blob/8cf52ab14e4ddd2f74f9ed8f3a273d47751fbce6/docs/auvp.md)) [código]

## O que aproveitar, em ordem

| # | Item | Origem | Esforço | Ticket |
|---|---|---|---|---|
| 1 | Aceitar API key de Finanças (`x-api-key`), recomendando "só leitura" | finances-neon, gata-molhada (ideia) | Baixo | #14 |
| 2 | Testar o OAuth `financas-mcp` com login: REST, renovação e validade | auvp-investimentos | Baixo | #14 |
| 3 | Criar uma tool de busca com `/api/search/unified`, devolvendo o selo | auvp-investimentos (MIT) | Baixo | #9 |
| 4 | Corrigir parâmetros: `exchanges`, `codes`, `aggregate`, simulador, `from`/`to` | vários | Baixo | #8, #9 |
| 5 | Corrigir os limites da nota e calculá-la pelas respostas | carteira-auvp (MIT) | Baixo | #10 |
| 6 | Tratar `/api/codes` com 404 dentro de um 200 | carteira-auvp (MIT) | Baixo | #9 |
| 7 | Adicionar investimentos, empréstimos, conexões e atualização de bancos | gata-molhada (ideia) | Médio | #8 |
| 8 | Guardar a validade de cada sessão e avisar antes de falhar | carteira-auvp (MIT) | Médio | #14 |
| 9 | Tool de indicadores enxuta: vários ativos numa chamada, só as chaves pedidas | auvp-investimentos (MIT) | Médio | #13 |
| 10 | Módulo PIAR, só leitura | auvp-investimentos (MIT) | Médio | #7 |
| 11 | Sugerir respostas do Diagrama com evidência | carteira-auvp (MIT) | Médio | #13 |
| 12 | Levar regras de nota, aporte e soma para prompts ou resources | auvp-investimentos (MIT) | Médio | #13 |
| 13 | Resumos de resultados, composição de índices e de ETFs | auvp-investimentos (MIT) | Médio | #9 |

**Não aproveitar:** exclusão de classe inteira, chat com IA, token na URL, cópia do cálculo de aporte de projetos sem licença e fontes externas à AUVP (fora do escopo do mapa).

**Fluxos bons de copiar como ideia:** prévia antes de gravar (`groot`, `carteira-auvp`), confirmação explícita para excluir (`auvp-portfel`) e permissão separada por tipo de dado (`UOVP`).

## Incertezas

- Não provei com login se a REST de Finanças aceita API key ou o token do OAuth.
- Não sei se `financas-mcp` recebe refresh token, nem por quanto tempo o acesso dura.
- Os formatos de `/investments`, `/loans`, `/items` e `/items/resync` vêm de um projeto que diz não ter testado com chave real. A documentação dele também se contradiz sobre empréstimos, mas a rota existe.
- Falta confirmar se `POST /users/suggestions` guarda o último valor e se quantidade 0 é mesmo excluída pela API.
- A busca de código do GitHub só alcança repositórios públicos indexados; pode haver outros projetos.
