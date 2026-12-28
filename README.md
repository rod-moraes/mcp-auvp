# MCP AUVP

Servidor [MCP](https://modelcontextprotocol.io) que dá ao seu agente de IA acesso à sua conta na **AUVP**. Você entra uma vez pelo navegador e depois conversa com os seus dados.

> _"Quanto gastei este mês e com o quê?"_
> _"Compare o ROE de WEGE3 e PETR4 nos últimos cinco anos."_
> _"Tenho R$ 1.000 para aportar. Onde estou mais longe da meta?"_
> _"O que falaram na Comunidade sobre Tesouro IPCA?"_

Projeto pessoal, **sem vínculo com a AUVP**. Não é recomendação de investimento.

## Instalação

Você precisa do [Node.js 22.12](https://nodejs.org) ou mais novo, do Google Chrome e de uma conta AUVP.

**Claude Code**

```bash
claude mcp add -s user mcp-auvp -- npx -y mcp-auvp@latest
```

O `-s user` deixa o servidor disponível em todas as pastas. Sem ele, só funciona na pasta em que você rodou o comando.

**Cursor, Claude Desktop e outros clientes** — no arquivo de configuração de MCP:

```json
{
  "mcpServers": {
    "mcp-auvp": {
      "command": "npx",
      "args": ["-y", "mcp-auvp@latest"]
    }
  }
}
```

A primeira execução baixa o pacote. Se o cliente desistir de esperar, tente de novo. No Claude Code, dá para aumentar a espera com `MCP_TIMEOUT=60000`.

Vindo da versão 0.1.0? Leia o [guia de migração](CHANGELOG.md).

## Primeiro uso

Peça ao agente: **"faça login na AUVP"**. Ele chama `auvp_ensure_auth`, o Chrome abre e você entra normalmente. As sessões ficam em `~/.auvp-financas/`, só no seu computador, e são renovadas em segundo plano enquanto o login da AUVP estiver ativo.

Para trocar de conta, peça um login novo (`fresh: true`).

## O que dá para fazer

| Módulo | O que cobre | Altera dados? |
|---|---|---|
| `financas` | Contas, transações, recorrências, transferências, orçamento, faturas, patrimônio e investimentos conectados | Sim |
| `analitica` | Ações, FIIs, ETFs e índices: indicadores, rankings, proventos, DRE e notícias; títulos de renda fixa | Não |
| `carteira` | Diagrama do Cerrado: metas, notas, posições e sugestão de aporte | Sim |
| `comunidade` | Busca e leitura do fórum | Não |
| `minha` | Visão geral do aluno, perfil de investidor, lives e plano de estudos | Não |
| `dicionario` | Termos do mercado | Não |

A lista completa está em [docs/TOOLS.md](docs/TOOLS.md).

## Painel no navegador

Peça ao agente: **"abre meu painel"**. Ele chama `auvp_open_dashboard`, que abre uma página com três abas prontas:

- **Visão geral:** para onde foi a renda do mês, quanto ainda cabe por dia, avisos, patrimônio, próximo aporte e últimos 12 meses.
- **Gastos:** metas do mês, cartões, gastos por dia, recorrências e transações com filtros, ordem e exportação em CSV. Clique em um orçamento ou em um dia para ver as transações dele.
- **Investimentos:** lista com Selo AUVP e dividend yield, alocação, vencimentos e simulador de aporte.

### Monte do seu jeito

**Editar** (tecla `E`) transforma a página em um quadro:

- **Widgets:** adicione, remova, arraste para a posição que quiser e mude a largura. São mais de 40, feitos das leituras deste servidor: orçamento, cartões, reserva, proventos a receber, seus ativos no dia, ranking, selo, renda fixa, notícias, fóruns, lives e outros. O catálogo tem busca e mostra cada um com os seus dados antes de adicionar.
- **Gráficos:** escolha um de 20 conjuntos de dados (renda e gastos por mês, categorias mês a mês, seus ativos contra o CDI, carteira contra o alvo, preço de ativos, ativo contra CDI e Ibovespa e outros), as opções e o tipo: colunas, linhas, área, barras, rosca, blocos, calendário, mapa de calor, cascata, dispersão ou tabela. O painel só oferece os tipos que servem para o dado.
- **Abas:** crie, renomeie, troque o ícone, mude a ordem e exclua. Uma aba vazia pode começar de um conjunto pronto.
- **Teclado:** com o foco na alça de um widget, as setas movem, `Shift` com as setas muda a largura e `Delete` remove. `Ctrl+Z` ou `Cmd+Z` desfaz.
- **Celular:** a ordem é própria e não mexe na do computador.

Tudo é salvo sozinho em `~/.auvp-financas/dashboard.json`, no seu computador; nada é gravado na AUVP. **Voltar tudo ao modelo** traz as três abas iniciais, e **Recuperar meu painel** desfaz isso.

### Outros recursos

O simulador divide o valor que você digitar entre as classes abaixo do alvo: as metas do seu Diagrama do Cerrado ou, sem ele, a sugestão do seu perfil. Só faz a conta; não registra nada. **Telas da AUVP** (tecla `L`) leva a qualquer tela dos sites da AUVP, com busca. Em Preferências ficam o tema e os atalhos de teclado.

A página não altera nada na AUVP, abre apenas no seu computador e funciona enquanto o servidor MCP estiver ligado. Os dados vão direto para o navegador, sem passar pela conversa com o agente. Eles ficam guardados por cinco minutos, em memória. Precisa do módulo `financas`.

## Opções

**Somente leitura.** Esconde e bloqueia tudo que altera a sua conta:

```json
"args": ["-y", "mcp-auvp", "--read-only"]
```

**Só alguns módulos.** Menos tools para o agente carregar:

```json
"args": ["-y", "mcp-auvp", "--modules", "analitica,carteira"]
```

**Variáveis de ambiente**

| Variável | Para que serve |
|---|---|
| `AUVP_READ_ONLY=1` | O mesmo que `--read-only` |
| `AUVP_MODULES` | O mesmo que `--modules` |
| `AUVP_MAX_RESPONSE_CHARS` | Tamanho máximo de cada resposta. Padrão: 60000 |
| `AUVP_FINANCAS_API_KEY` | Chave criada em Finanças → Configurações → Chaves de API. Dispensa o navegador nesse módulo. Ainda não testada com uma chave real |
| `AUVP_FINANCAS_TIMEOUT_MS` | Espera máxima por resposta. Padrão: 30000 |
| `AUVP_DASHBOARD_OPEN=0` | Não abre o navegador; o agente só informa o endereço do painel |
| `AUVP_DASHBOARD_LAYOUT_FILE` | Onde salvar as abas e os widgets do painel. Padrão: `~/.auvp-financas/dashboard.json` |
| `AUVP_FINANCAS_AUTO_LOGIN_ON_START=0` | Não verifica o login ao iniciar |
| `AUVP_FINANCAS_FORCE_LOGIN_ON_START=1` | Abre o navegador ao iniciar |

Os endereços dos sites também podem ser trocados; veja [`src/core/config.ts`](src/core/config.ts).

## Privacidade e segurança

- O servidor roda no seu computador e só conversa com os sites da AUVP. O que o agente lê, porém, vai para o modelo de IA que você usa.
- Os arquivos de sessão valem como a sua senha: não os compartilhe. No macOS e no Linux, só o seu usuário consegue lê-los.
- E-mail, telefone, CPF e nascimento do seu cadastro são descartados antes de chegar ao agente.
- As tools que alteram dados se identificam como tal, para o cliente poder pedir confirmação.

## Problemas comuns

| Sintoma | O que fazer |
|---|---|
| Não conecta, com erro `ENOENT` do `npx` | Acontece dentro de uma cópia deste repositório. Use `mcp-auvp@latest` no comando |
| O servidor some em outra pasta | Remova com `claude mcp remove mcp-auvp` e adicione de novo com `-s user` |
| Erro 401 ou "login_required" | Peça ao agente para fazer login na AUVP |
| O Chrome não abre | Instale o Google Chrome ou rode `npx playwright-core install chromium` |
| Só um módulo recusa a sessão | Entre uma vez no site dele e peça o login com `fresh: true` |
| Aviso de consulta feita sem login | A sessão da Analítica venceu. Peça para fazer login |
| "Bloqueou temporariamente" | Foram consultas demais em pouco tempo. Espere alguns minutos |
| Erro 403 | O seu plano não inclui essa consulta |
| Resposta com `cortes` | Ela passou do tamanho máximo. Peça um período menor ou a próxima página |

## Desenvolvimento

```bash
git clone https://github.com/rod-moraes/mcp-auvp && cd mcp-auvp
npm install
npm run check       # typecheck, testes e build
npm run verify      # confere as tools de leitura na API real, com a sua sessão
npm run docs:tools  # atualiza docs/TOOLS.md
npm run dashboard:demo  # painel com dados fictícios, sem login
```

Cada módulo fica em `src/<módulo>/`: `schemas.ts` descreve os parâmetros, `tools.ts` define as tools e `project.ts`, quando existe, enxuga a resposta. Para criar uma tool, use `defineTool` e informe o risco (`read`, `write` ou `destructive`). O `verify` mostra só situação, tempo e tamanho, nunca o conteúdo da conta.

## Licença

[MIT](LICENSE).
