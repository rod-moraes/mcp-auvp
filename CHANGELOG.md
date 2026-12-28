# Mudanças

## Não publicado

- **Analítica:** o `changePercent` de `auvp_analitica_get_quotes` vinha com o sinal trocado e comparava com a abertura do dia. Agora é a variação em % sobre o fechamento anterior (`-3.77` é queda de 3,77%), e o primeiro item da lista vem sem ele.

## 1.1.1

- **Instalação:** o comando do README agora é `claude mcp add -s user mcp-auvp -- npx -y mcp-auvp@latest`. Com `-s user`, o servidor funciona em todas as pastas, e não só naquela em que o comando foi rodado. Com `@latest`, ele também inicia dentro de uma cópia deste repositório, onde o `npx` falhava.

O servidor e o painel são os mesmos da 1.1.0.

## 1.1.0

- **Painel no navegador:** `auvp_open_dashboard` abre uma página local, só leitura, com três abas prontas: visão geral, gastos e investimentos.
- **Painel modular:** crie abas e monte cada uma com mais de 40 widgets, arrastando para a posição e a largura que quiser. O arranjo fica salvo no seu computador.
- **Gráficos do seu jeito:** escolha entre 20 conjuntos de dados e 15 formas de desenhar, com prévia ao vivo: renda e gastos, categorias, seus ativos contra o CDI, carteira contra o alvo, preço de ativos, ativo contra CDI e Ibovespa e outros.
- **No painel:** avisos do que precisa de atenção, ritmo de gasto até o fim do ciclo, simulador de aporte, filtros e CSV nas transações, links para as telas da AUVP, tema claro ou escuro e atalhos de teclado.
- **Pacote no npm:** a instalação passa a ser `npx -y mcp-auvp`, sem compilar na sua máquina.

## 1.0.0

Versão com quebra de compatibilidade. Para continuar na anterior, fixe a tag: `github:rod-moraes/mcp-auvp#v0.1.0`.

### Antes de atualizar

- O Node mínimo passou de 20.18 para **22.12**.
- 74 tools mudaram de nome, foram juntadas ou saíram. A tabela está no fim desta página.
- As datas agora são sempre `YYYY-MM-DD` e os meses `YYYY-MM`. O servidor converte para o formato de cada site.
- As respostas trazem só os campos úteis, em JSON compacto. Acima de 60 mil caracteres, a maior lista é cortada e a resposta informa o corte. Ajuste com `AUVP_MAX_RESPONSE_CHARS`.
- Ao iniciar, o servidor não abre mais janela de login: só tenta renovar em segundo plano.

### Atenção: aportes e vendas registrados na 0.1.0

`record_contribution` e `record_sale` pediam um "valor", mas a AUVP trata o número como **quantidade** em ações, fundos e cripto. Se você registrou aportes em reais por essas tools, confira a quantidade desses ativos na Carteira. A venda de renda fixa também descontava da quantidade, e não do valor.

A nova `auvp_carteira_record_movement` pede `quantity` ou `reais` conforme o ativo e recusa venda maior que a posição.

### Novidades

- **Módulo Minha AUVP**, só leitura: visão geral, perfil de investidor, lives, playlists e plano de estudos.
- **Finanças:** investimentos, empréstimos, patrimônio líquido, gastos por dia, compras por fatura, estado das conexões, parcelas, divisão de despesas, edição de várias transações e filtros por data, valor, categoria e tag.
- **Finanças, lançamentos:** recorrências, transferências entre contas, pagamento de fatura de cartão manual e retrospectiva do ano.
- **Analítica:** títulos de renda fixa com filtros, busca, triagem por indicador, comparação entre ativos, histórico e média do setor, composição de índices e ETFs e resumos de resultados.
- **Comunidade:** conteúdo não lido e tópicos seguidos.
- **Carteira:** cadastro de vários ativos de uma vez, nota do gestor da AUVP, posição de cada classe contra a meta e nota calculada pelas respostas.
- **Modo somente leitura** com `--read-only`, e indicação de risco em todas as tools.
- **Chave de API oficial de Finanças** em `AUVP_FINANCAS_API_KEY`. Ainda não foi testada com uma chave real.

### Licença

- O projeto agora declara a licença [MIT](LICENSE).

### Correções

- Ativos criados na Carteira ficavam sem cotação nem valor, por não serem ligados ao ativo da AUVP. Se você criou ativos assim, apague e crie de novo.
- A renovação em segundo plano falhava para quem não tinha o Chromium do Playwright, e derrubava o login inteiro. Agora usa o Chrome instalado.
- Um bloqueio temporário do site (403) agora é explicado, em vez de aparecer como falta de plano.
- Cookies e tokens vencidos do navegador não são mais salvos como login válido.
- Analítica e Comunidade eram dadas como logadas mesmo sem login.
- Um cookie vencido da Analítica derrubava até consultas públicas.
- Erros da Analítica que chegavam como sucesso (HTTP 200) agora aparecem como erro.
- `get_dividends` voltava vazio, por causa do formato do período.
- A Carteira recusava notas negativas, que são válidas.
- A Comunidade escondia tópicos não lidos e trocava a data da última resposta.
- O arquivo com os cookies do navegador podia ser lido por outros usuários do computador.
- Analítica e Comunidade recebiam os cookies de todos os sites da AUVP, inclusive o token de Finanças e a identidade do SSO. Agora cada uma recebe só os seus. Para trocar os arquivos antigos, peça um login com `forceBrowser: true`.
- Ao trocar de conta, o token anterior de Finanças ou da Carteira podia continuar em uso até reiniciar.
- Fechar a janela de login sem concluir travava os logins seguintes.

### Por baixo

- SDK MCP v2 (`@modelcontextprotocol/server`), que atende também clientes antigos.
- zod 4 como única fonte dos schemas, TypeScript 7 e Vitest 5.
- `npm run verify` confere as tools de leitura na API real e substitui os cinco scripts de varredura.

### Agradecimentos

Esta versão traz código de quem mantinha forks do projeto:

- [@Sauloerick](https://github.com/Sauloerick): listagem de tópicos da Comunidade.
- [@alexherivelton](https://github.com/alexherivelton): modo somente leitura, indicação de risco e permissões dos arquivos.
- [@lzzhenrique](https://github.com/lzzhenrique): validação do token da Carteira, acionistas e Selo de Viabilidade.

### Tabela de migração

| Antes | Agora |
|---|---|
| `auvp_financas_list_account_last_transactions` | `auvp_financas_list_transactions` com `accountIds` |
| `auvp_financas_list_hidden_accounts` | `auvp_financas_list_accounts` com `includeHidden` |
| `auvp_financas_get_account` | `auvp_financas_list_accounts` |
| `auvp_financas_get_access_status` | `auvp_financas_get_profile` |
| `auvp_financas_create_manual_account` | `auvp_financas_create_account` |
| `auvp_financas_create_manual_transaction` | `auvp_financas_create_transaction`; data em `YYYY-MM-DD` |
| `auvp_financas_update_transaction` | `auvp_financas_update_transactions`, com uma lista |
| `auvp_financas_delete_transaction` | `auvp_financas_delete_transactions`, com uma lista |
| `auvp_financas_export_transactions` | `auvp_financas_list_transactions`; a rota antiga responde 400 |
| `auvp_financas_get_account_bills` | `auvp_financas_list_bills` |
| `auvp_financas_list_budgets` | `auvp_financas_list_reference` com `budgets` |
| `auvp_financas_list_categories` | `auvp_financas_list_reference` com `categories` |
| `auvp_financas_list_tags` | `auvp_financas_list_reference` com `tags` |
| `auvp_financas_create_budget` | `auvp_financas_update_budget_goals` |
| `auvp_financas_update_budget` | `auvp_financas_update_budget_goals` |
| `auvp_financas_list_banks` | `auvp_financas_search_banks` |
| `auvp_financas_get_budgets_summary` | Removida: a API nega (403). Use `auvp_financas_get_monthly_budget` |
| `auvp_financas_get_categories_tree` | Removida: a API nega (403). Use `auvp_financas_list_reference` |
| `auvp_financas_get_user` | Removida: a API nega (403). Use `auvp_financas_get_profile` |
| `auvp_financas_create_category` | Removida: uso administrativo |
| `auvp_financas_delete_category` | Removida: uso administrativo |
| `auvp_financas_create_pluggy_connect_token` | Removida: só serve à tela do site |
| `auvp_financas_get_feature_flags` | Removida: sem uso para o agente |
| `auvp_financas_list_observed_routes` | Removida: informação de desenvolvimento |
| `auvp_analitica_get_code` | `auvp_analitica_get_asset` ou `auvp_analitica_search` |
| `auvp_analitica_get_asset_tooltip` | `auvp_analitica_get_asset` |
| `auvp_analitica_get_home_ranking` | `auvp_analitica_get_ranking` |
| `auvp_analitica_rank_codes_by_rating` | `auvp_analitica_rank_by_seal` |
| `auvp_analitica_get_codes_dres` | `auvp_analitica_compare_dres`; a antiga sempre falhava |
| `auvp_analitica_get_rentability` | `auvp_analitica_simulate_rentability` |
| `auvp_analitica_get_rentability_config` | `auvp_analitica_simulate_rentability` |
| `auvp_analitica_get_fii_summary` | `auvp_analitica_get_results_summary` |
| `auvp_analitica_get_documents` | `auvp_analitica_list_documents` |
| `auvp_analitica_get_share_holders` | `auvp_analitica_list_share_holders` |
| `auvp_analitica_get_alerts` | `auvp_analitica_list_alerts` |
| `auvp_analitica_list_indices_quotes` | `auvp_analitica_get_market_overview` |
| `auvp_analitica_list_rates` | `auvp_analitica_get_market_overview` |
| `auvp_analitica_is_premium` | `auvp_analitica_get_me` |
| `auvp_analitica_get_credits` | `auvp_analitica_get_me` |
| `auvp_analitica_list_subscriptions` | `auvp_analitica_get_me` |
| `auvp_analitica_get_page_route` | Removida: devolvia até 7 MB de HTML |
| `auvp_analitica_get_subscription_status` | Removida: a rota não existe mais |
| `auvp_analitica_get_session` | Removida: respondia mesmo sem login. Use `auvp_get_auth_status` |
| `auvp_analitica_get_assets_config` | Removida: sem uso para o agente |
| `auvp_analitica_get_column_templates` | Removida: sem uso para o agente |
| `auvp_analitica_get_feature_flags` | Removida: sem uso para o agente |
| `auvp_analitica_get_last_answer_feedback` | Removida: sem uso para o agente |
| `auvp_analitica_get_live_video_status` | Removida: sem uso para o agente |
| `auvp_analitica_get_onboard` | Removida: sem uso para o agente |
| `auvp_analitica_get_onboard_start` | Removida: sem uso para o agente |
| `auvp_analitica_get_pay_wall` | Removida: sem uso para o agente |
| `auvp_analitica_get_reviews` | Removida: sem uso para o agente |
| `auvp_analitica_get_user` | Removida: sem uso para o agente |
| `auvp_analitica_list_news_categories` | Removida: sem uso para o agente |
| `auvp_analitica_list_observed_routes` | Removida: sem uso para o agente |
| `auvp_analitica_list_views` | Removida: sem uso para o agente |
| `auvp_carteira_list_assets` | `auvp_carteira_get_portfolio` |
| `auvp_carteira_get_investment_goals` | `auvp_carteira_get_portfolio` |
| `auvp_carteira_create_asset` | `auvp_carteira_create_assets`, com uma lista |
| `auvp_carteira_get_config` | `auvp_carteira_get_portfolio`, em `dollarQuote` |
| `auvp_carteira_list_questions` | `auvp_carteira_get_portfolio` com `includeQuestions` |
| `auvp_carteira_get_classification` | `auvp_minha_get_overview`, em `investorProfile` |
| `auvp_carteira_record_contribution` | `auvp_carteira_record_movement`; veja o aviso abaixo |
| `auvp_carteira_record_sale` | `auvp_carteira_record_movement`; veja o aviso abaixo |
| `auvp_carteira_update_asset_diagram` | `auvp_carteira_answer_diagram`, que calcula a nota |
| `auvp_carteira_apply_question_template` | `auvp_carteira_reset_questions` com `template` |
| `auvp_carteira_restore_default_questions` | `auvp_carteira_reset_questions` com `default` |
| `auvp_carteira_list_observed_routes` | Removida: informação de desenvolvimento |
| `auvp_comunidade_get_top_contributors` | `auvp_comunidade_get_leaderboard` com `contributors` |
| `auvp_comunidade_get_most_solved` | `auvp_comunidade_get_leaderboard` com `solved` |
| `auvp_comunidade_list_observed_routes` | Removida: informação de desenvolvimento |
| `auvp_dicionario_list_observed_routes` | Removida: informação de desenvolvimento |
| `auvp_create_sso_login_url` | `auvp_ensure_auth` |
| `auvp_complete_sso_login` | `auvp_ensure_auth` |
