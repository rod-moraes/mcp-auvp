# Dependências e novidades do protocolo MCP

Pesquisa do ticket [#5](https://github.com/rod-moraes/mcp-auvp/issues/5), parte do [mapa #2](https://github.com/rod-moraes/mcp-auvp/issues/2). Versões e documentação consultadas em 2026-12-27. Itens marcados **(teste)** foram executados em cópias descartáveis do repositório; **(inferência)** é conclusão nossa, sem fonte que a afirme.

## Resposta curta

1. **Migrar para o SDK v2 (`@modelcontextprotocol/server` 2.6.0) nesta major.** Ele é o sucessor de `@modelcontextprotocol/sdk` e a linha estável atual. A v1 só tem correções garantidas por "pelo menos seis meses" após 2026-07-27, ou seja, até cerca de 27/01/2027, e não vai receber a especificação 2026-07-28 ([README v2](https://github.com/modelcontextprotocol/typescript-sdk/blob/main/README.md), [README v1](https://github.com/modelcontextprotocol/typescript-sdk/blob/v1.x/README.md)).
2. **Subir o mínimo para Node 22.12.** O Node 20 saiu de suporte em 2026-04-30 ([calendário do Node](https://github.com/nodejs/Release/blob/main/schedule.json)).
3. **Tudo pode subir junto.** Com SDK v2, zod 4, vitest 5, TypeScript 7, Playwright e tsx atuais, mais os ajustes abaixo, passaram 98 testes (1 ignorado), typecheck e build **(teste)**.
4. **Adotar annotations e instructions agora.** Gerar o JSON Schema a partir do zod vem logo depois. `outputSchema` entra caso a caso, elicitation só com alternativa, e resources, prompts e skills ficam para depois do desenho das tools.

## Dependências

| Dependência | Instalada → atual | O que quebra aqui | Esforço | Recomendação |
|---|---|---|---|---|
| Node (`engines`) | >=20.18 → >=22.12 | Quem usa Node 20 | Baixo | Mudar na major e avisar no guia de migração |
| `@modelcontextprotocol/sdk` (v1) | 1.29.0 → 1.32.3 | Nada: typecheck e build passam **(teste)** | Mínimo | Só como ponte |
| `@modelcontextprotocol/server` (v2) | não usado → 2.6.0 | Imports, registro de handlers, transporte e tipo de `inputSchema` | Médio-baixo | **Adotar** |
| `zod` | 3.25.76 → 4.6.7 | 6 usos de `z.record(valor)` e textos de erro | Baixo | **Adotar**; exigido pelo SDK v2 |
| `typescript` | 5.9.3 → 7.1.2 | `build` falha sem `types: ["node"]` | Mínimo | Adotar |
| `vitest` | 3.2.4 → 5.1.2 | Nenhum teste; exige Node 22.12+ | Mínimo | Adotar depois do Node |
| `playwright` | 1.60.0 → 1.66.1 | Nada nos testes; há risco nos cookies do login | Baixo, com teste manual | Adotar após testar login real |
| `tsx` | 4.22.3 → 4.23.16 | Nada **(teste)** | Mínimo | Adotar |
| `@types/node` | 24 → 26 | Nada **(teste com 26)** | Mínimo | Usar **22**, igual ao Node mínimo |

As versões e os `engines` vêm do registro npm: [server](https://www.npmjs.com/package/@modelcontextprotocol/server), [sdk](https://www.npmjs.com/package/@modelcontextprotocol/sdk), [zod](https://www.npmjs.com/package/zod), [vitest](https://www.npmjs.com/package/vitest), [typescript](https://www.npmjs.com/package/typescript), [playwright](https://www.npmjs.com/package/playwright), [tsx](https://www.npmjs.com/package/tsx), [@types/node](https://www.npmjs.com/package/@types/node).

### Node 20

- O SDK v2 ainda aceita Node 20+ ([guia de migração](https://ts.sdk.modelcontextprotocol.io/v2/migration/upgrade-to-v2)).
- O Vitest 5 exige Node 22.12+ e Vite 6.4+ ([guia](https://vitest.dev/guide/migration)).
- O Playwright não testa mais no Node 20 desde a 1.65 ([notas](https://playwright.dev/docs/release-notes#version-165)).
- Na prática, o servidor migrado respondeu e os testes passaram em 20.20.2, 22.24.0 e 24.6.0 **(teste)**. O motivo para subir o mínimo é suporte, não falha observada.
- O campo `engines` só gera aviso, salvo com `engine-strict` ([npm](https://docs.npmjs.com/cli/v11/configuring-npm/package-json#engines)). Uma mensagem clara em `bin/run.mjs` ajudaria mais o usuário.

### SDK v2

O pacote foi dividido; um servidor stdio precisa só de `@modelcontextprotocol/server` ([pacotes](https://ts.sdk.modelcontextprotocol.io/v2/get-started/packages)). A migração foi feita de ponta a ponta **(teste)**:

1. O [codemod oficial](https://github.com/modelcontextprotocol/typescript-sdk/blob/main/packages/codemod/README.md) (`npx @modelcontextprotocol/codemod v1-to-v2 .`) fez 10 mudanças em 6 arquivos, sem deixar marcadores de erro. `setRequestHandler(ListToolsRequestSchema, …)` vira `setRequestHandler('tools/list', …)`.
2. Restaram 11 erros de tipo: `Tool["inputSchema"]` ficou mais estrito e recusa os objetos `readonly` e as uniões de `json.ts` e `carteira/schemas.ts`. Um tipo local mais aberto e uma conversão em `defineTool` resolveram.
3. `StdioServerTransport` + `connect()` continua funcionando, mas atende só o protocolo antigo. `serveStdio(() => createServer(...))` atende os dois ([stdio](https://ts.sdk.modelcontextprotocol.io/v2/serving/stdio), [clientes antigos](https://ts.sdk.modelcontextprotocol.io/v2/serving/legacy-clients)).

Com `serveStdio`, um cliente antigo negociou 2025-11-25 e um novo negociou 2026-07-28. Ambos listaram 118 tools e executaram uma chamada **(teste)**. O servidor v1 recusou o cliente fixado em 2026-07-28 **(teste)**.

A classe `Server` de baixo nível continua disponível, então adotar `McpServer.registerTool` é opcional. Se for adotado, uma tool desconhecida passa a rejeitar com `-32602`, em vez de devolver `isError` ([mudanças de comportamento](https://github.com/modelcontextprotocol/typescript-sdk/blob/main/skills/mcp-typescript-sdk-upgrade-to-v2/references/behavioral-changes.md)).

Ganho de instalação **(teste)**: SDK v1 + zod instala 95 pacotes (27 MB); v2 + zod instala 4 (21 MB). A v1 traz Express, Hono e outros itens HTTP que um servidor stdio não usa.

### zod 4

- `z.record()` com um argumento foi removido ([changelog](https://zod.dev/v4/changelog)). São 6 ocorrências em `src/mcp/schemas/zod.ts`; trocar por `z.record(z.string(), z.unknown())`. Os testes passam mesmo sem a correção, então o typecheck é essencial.
- O texto dos erros muda. Exemplo: `termId: Invalid` virou `termId: Invalid string: must match pattern …` **(teste)**.
- `.strict()`, `.url()` e similares seguem funcionando, embora obsoletos ([changelog](https://zod.dev/v4/changelog)).
- Versões abaixo de 4.6.6 têm um [alerta de segurança alto](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5) (consumo de memória com arrays grandes), sem correção indicada para a linha 3. Num servidor stdio local, a exposição é pequena **(inferência)**.

**Fim da duplicação de schemas.** O zod 4 tem [`z.toJSONSchema()`](https://zod.dev/json-schema). Dos 66 pares comparados **(teste)**, 65 foram gerados com as mesmas propriedades e os mesmos campos obrigatórios. Cuidados:

- `createManualTransactionSchema` usa `Date`, que não existe em JSON Schema, e precisa de ajuste.
- Usar `io: "input"`, para que campos com `default` não virem obrigatórios.
- As descrições só existem em `json.ts` (83 ocorrências de `description:`). Precisam ir para o zod com `.describe()` antes de apagar o arquivo.
- A comparação não cobriu limites, formatos e padrões campo a campo.

### TypeScript 7

- Desde a 6.0, `types` vale `[]` por padrão ([notas da 6.0](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-6-0.html)); a 7.0 mantém isso ([anúncio](https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/)). Aqui o `build` falhou com `Cannot find name 'node:fs'`, e `"types": ["node"]` no `tsconfig.json` resolveu **(teste)**.
- O `typecheck` passou sem esse ajuste, porque também inclui os testes. **O build precisa entrar na verificação.**
- A 7.0 saiu sem API e a 7.1 trouxe uma API nova e diferente ([7.0](https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/), [7.1](https://devblogs.microsoft.com/typescript/announcing-typescript-7-1/)). Não nos afeta: o projeto só usa o `tsc`.

### Vitest 5

A mudança mais relevante é `clearMocks` ligado por padrão ([guia](https://vitest.dev/guide/migration)). Nenhum teste nosso dependia do comportamento antigo **(teste)**.

### Playwright

- A 1.65 mudou `context.cookies(url)`: cookies restritos a um host não aparecem mais para subdomínios, e o caminho é comparado com mais rigor ([notas](https://playwright.dev/docs/release-notes#version-165)). `src/auth/browser-login.ts` chama `context.cookies([FINANCAS_ORIGIN, DASHBOARD_URL])`. **O login real de Finanças precisa ser testado antes de publicar**; isso não foi feito aqui.
- A versão nova usa outro Chromium ([notas](https://playwright.dev/docs/release-notes#version-166)), o que pede rodar `playwright install chromium` de novo.

### Segurança

`npm audit` no lockfile atual acusa 18 alertas (5 críticos), em dependências diretas e transitivas. No conjunto migrado resta 1, baixo, do `esbuild` **(teste)**. Vários dos pacotes afetados são itens HTTP da v1 que o modo stdio não aciona **(inferência)**.

## Ordem segura

Cada passo é um commit que deve passar em `npm test`, `npm run typecheck` **e** `npm run build`.

1. **Corrigir `test/scanSafety.test.ts`.** Três testes falham quando não há sessão AUVP salva, porque faltam métodos `clear*` no cliente simulado **(teste)**. A falha já existe no `main` e quebraria uma CI limpa. Os testes também deveriam usar uma pasta pessoal temporária.
2. **Node >=22.12** e `@types/node` 22.
3. **tsx** e **Playwright**, com teste manual de login.
4. **TypeScript 7** com `types: ["node"]`.
5. **Vitest 5.**
6. **zod 4.6.7** com a correção de `z.record`.
7. **SDK v2**: codemod, tipos e `serveStdio`. Vem depois do zod porque exige `zod ^4.2.0`.
8. **Gerar JSON Schema a partir do zod** e remover `json.ts`.
9. **Recursos MCP**, conforme o ticket [#13](https://github.com/rod-moraes/mcp-auvp/issues/13).

Os passos 1 e 3 a 6 não mudam o contrato das tools, só textos de erro. Os passos 2 e 7 pertencem à major. Os passos 3 a 6 foram testados em separado (Playwright e tsx juntos) e os passos 1 a 7, todos de uma vez, não nesta sequência exata. O passo 8 só teve a comparação de schemas.

**Fica para depois:** trocar `Server` por `McpServer`, tasks, events, MCP Apps e OpenTelemetry. **Não adotar:** sampling, roots e logging, que estão [obsoletos](https://modelcontextprotocol.io/specification/2026-07-28/deprecated).

## Protocolo: o que mudou

A especificação atual é a [2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28/changelog). O que importa para nós:

- Não há mais `initialize`; o servidor responde a `server/discover`, e cada pedido leva versão e capacidades. O SDK v2 cuida disso.
- Pedidos de dados ao usuário passam a ser um resultado `input_required`, e o cliente repete a chamada com a resposta.
- `tools/list` traz `ttlMs` e `cacheScope` e deve ter ordem determinística, para aproveitar cache. Nossa lista vem de arrays fixos, então já é estável.
- `structuredContent` aceita qualquer valor JSON, inclusive listas na raiz.

## Recursos MCP para este projeto

| Recurso | Utilidade aqui | Decisão sugerida |
|---|---|---|
| **Annotations** | Separam leitura de escrita. Sem elas, o padrão é "não é só leitura" e "pode ser destrutiva" ([schema](https://modelcontextprotocol.io/specification/2026-07-28/schema)). O Claude Code executa tools `readOnlyHint` em paralelo ([doc](https://code.claude.com/docs/en/mcp)) | **Agora**, em todas |
| **Instructions** | Orientam quando buscar as tools. Pôr o essencial nos primeiros 512 caracteres, como pede o [Codex](https://developers.openai.com/codex/mcp); o Claude Code corta em 4.096 ([doc](https://code.claude.com/docs/en/mcp)) | **Agora**; o texto atual só lista módulos |
| **`outputSchema` / `structuredContent`** | Resultado com campos previsíveis. Definido o schema, o resultado **precisa** segui-lo ([spec](https://modelcontextprotocol.io/specification/2026-07-28/server/tools)), o que é arriscado com APIs não documentadas | **Caso a caso**, em respostas que nós normalizamos |
| **Elicitation** | Confirmar escritas ou abrir um link de login. Formulário **não pode** pedir senha ou token; para isso existe o modo URL ([spec](https://modelcontextprotocol.io/specification/2026-07-28/client/elicitation)) | **Opcional**, sempre com caminho alternativo; avaliar no [#14](https://github.com/rod-moraes/mcp-auvp/issues/14) |
| **Resources** | Catálogos de rotas e glossário, hoje expostos como tools | **Depois**; manter tool equivalente |
| **Prompts** | Atalhos como "resumo do mês" | **Depois**; suporte desigual |
| **Skills (extensão)** | Fluxos de investimento entregues pelo servidor ([visão geral](https://modelcontextprotocol.io/extensions/skills/overview)) | **Depois**; suporte ainda parcial |

**`structuredContent` não economiza contexto por si só.** No Agent SDK do Claude, quando ele existe, os textos de `content` não chegam ao modelo ([doc](https://code.claude.com/docs/en/agent-sdk/custom-tools#return-structured-data)). O Codex, no modo padrão, também envia só o JSON estruturado ([código](https://github.com/openai/codex/blob/main/codex-rs/protocol/src/models.rs)). Pôr um resumo em `content` e o bruto em `structuredContent` entregaria o bruto ao modelo. O enxugamento tem de ocorrer nos próprios dados.

**Contexto das definições.** As 118 tools somam 45.047 caracteres em JSON **(teste)**. O Claude Code adia as definições por padrão e carrega só nomes e instructions no início ([doc](https://code.claude.com/docs/en/mcp)). Nos clientes que não adiam, reduzir a quantidade de tools continua sendo o maior ganho **(inferência)**.

## Recurso MCP x suporte dos clientes

"Não documentado" quer dizer que não achamos afirmação nas fontes consultadas, não que falte suporte.

| Recurso | Claude Code | Claude (chat web/desktop) | Codex | VS Code (Copilot) | Cursor / Grok Build¹ | Gemini CLI |
|---|---|---|---|---|---|---|
| Tools | Sim | Sim | Sim | Sim | Sim | Sim |
| Annotations | Sim: paralelismo e repetição segura | Não verificado | Sim: modo `writes` pede aprovação do que não é leitura | Descritivas; `readOnlyHint` não garante dispensa de aprovação | Não documentado | Lê `readOnlyHint` (código) |
| `structuredContent` | Sim | Não verificado | Sim (código) | Não documentado | Não documentado | Parcial: camada de compatibilidade (código) |
| Resources | Sim, com `@` | Sim, sem assinaturas | Sim, por tools próprias (código) | Só para MCP Apps nas sessões Copilot | Sim | Sim, com `@` |
| Prompts | Sim, com `/` | Sim | Não documentado | Não nas sessões Copilot | Sim | Sim, com `/` |
| Elicitation | Sim: formulário e URL | Servidores **remotos** em 2026-07-28; local não documentado | Sim, conforme a política de aprovação | Sim: formulário e URL | Sim | Não documentado |
| Instructions | Sim | Não verificado | Sim | Não documentado | Não documentado | Sim |
| Skills por MCP | Sim, 2.1.331+, com restrições | Web sim; Desktop não listado | Não documentado | Sim | Não listado | Não listado |
| Protocolo 2026-07-28 | Sim | Sim (remotos) | Sim (código) | Não documentado | Não documentado | Não verificado; usa o SDK v1 |

Fontes por coluna:

- **Claude Code:** [MCP](https://code.claude.com/docs/en/mcp), [Agent SDK](https://code.claude.com/docs/en/agent-sdk/custom-tools#return-structured-data).
- **Claude:** [construção de conectores](https://claude.com/docs/connectors/building), [elicitation](https://claude.com/docs/connectors/building/elicitation). As páginas tratam de servidores remotos; o nosso é local.
- **Codex:** [MCP](https://developers.openai.com/codex/mcp), [configuração](https://developers.openai.com/codex/config-reference), código de [resources](https://github.com/openai/codex/blob/main/codex-rs/core/src/tools/handlers/mcp_resource.rs), [resultados](https://github.com/openai/codex/blob/main/codex-rs/protocol/src/models.rs) e [cliente](https://github.com/openai/codex/blob/main/codex-rs/rmcp-client/src/rmcp_client.rs).
- **VS Code:** [guia MCP](https://code.visualstudio.com/api/extension-guides/ai/mcp). O modo Local, obsoleto, tem resources e prompts mais completos.
- **Cursor / Grok Build:** [MCP](https://docs.grok.com/build/agents-window/mcp).
- **Gemini CLI:** [servidores MCP](https://github.com/google-gemini/gemini-cli/blob/main/docs/tools/mcp-server.md), [cliente](https://github.com/google-gemini/gemini-cli/blob/main/packages/core/src/tools/mcp-client.ts), [compatibilidade](https://github.com/google-gemini/gemini-cli/blob/main/packages/core/src/tools/mcp-compliance-transport.ts).
- **Skills:** [matriz de extensões](https://modelcontextprotocol.io/extensions/client-matrix), mantida pela comunidade.

¹ Em 2026-12-27, `cursor.com/docs/context/mcp` redireciona para a documentação do Grok Build, que é a fonte desta coluna.

## Incertezas

- O login real com Playwright 1.66 não foi testado.
- A data final da v1 não está fixada; "pelo menos seis meses" é um piso.
- O servidor migrado foi testado com o cliente do SDK v2, não dentro de cada aplicativo da tabela.
- Não verificamos quais clientes enviam `outputSchema` ao modelo, e portanto seu custo em contexto.
- Só macOS arm64 foi testado; Windows e Linux ficam para a validação de instalação.
- Suporte tirado de código (`main`) pode mudar ou ainda não estar numa versão publicada.
