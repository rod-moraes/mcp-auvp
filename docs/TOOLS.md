# Tools

Gerado por `npm run docs:tools`. Não edite à mão.

- **Leitura:** não altera nada.
- **Cria:** adiciona um item novo.
- **Altera:** muda ou apaga algo que já existe.

## Finanças (36)

| Tool | Tipo | O que faz |
|---|---|---|
| `auvp_financas_get_profile` | Leitura | Perfil, plano e mês de referência atual do usuário em Finanças. |
| `auvp_financas_get_dashboard` | Leitura | Resumo financeiro pronto: renda, gastos, aportes e saldo do mês, patrimônio líquido ou gastos por dia. Prefira esta tool a somar transações. |
| `auvp_financas_get_cashflow` | Leitura | Entradas, saídas e aportes de um período, com o total de cada mês. |
| `auvp_financas_get_monthly_budget` | Leitura | Orçamento do mês: meta, gasto e saldo de cada categoria de orçamento. |
| `auvp_financas_list_accounts` | Leitura | Contas e cartões com saldo, dívida e limite, mais o resumo por tipo. |
| `auvp_financas_get_connections` | Leitura | Estado das conexões bancárias e se dá para pedir nova sincronização. Consulte antes de afirmar que um saldo está atualizado. |
| `auvp_financas_list_transactions` | Leitura | Transações com filtros por data, mês, conta, categoria, orçamento, tag, valor e texto. Não some as marcadas como ignored ou internalTransfer: não são gasto. |
| `auvp_financas_get_transaction` | Leitura | Todos os dados de uma transação, inclusive pagador e recebedor. |
| `auvp_financas_list_reference` | Leitura | Ids de categorias, tags, orçamentos e cartões, para filtrar ou classificar transações. |
| `auvp_financas_list_bills` | Leitura | Faturas fechadas de um cartão e a estimativa da fatura aberta. |
| `auvp_financas_get_bill_transactions` | Leitura | Compras de uma fatura fechada (billId) ou da fatura aberta de um cartão. |
| `auvp_financas_list_investments` | Leitura | Investimentos das instituições conectadas: posições, totais por tipo e vencimentos. Para a Carteira do Diagrama do Cerrado, use auvp_carteira_get_portfolio. |
| `auvp_financas_list_loans` | Leitura | Empréstimos, financiamentos e cheque especial em aberto. |
| `auvp_financas_get_retrospective` | Leitura | Retrospectiva do ano corrente: gasto por orçamento contra o plano, melhor mês, maiores categorias e dias sem gasto. |
| `auvp_financas_list_recurrences` | Leitura | Lançamentos que se repetem todo mês (assinaturas, aluguel, salário) e a situação de cada um no mês. |
| `auvp_financas_search_banks` | Leitura | Procura o código de um banco, para criar conta manual. |
| `auvp_financas_request_sync` | Cria | Pede nova importação de todas as conexões bancárias. Limite de 1 pedido a cada 24 horas; veja antes get_connections. |
| `auvp_financas_create_account` | Cria | Cria uma conta ou cartão manual. |
| `auvp_financas_update_account` | Altera | Altera os dados de uma conta. |
| `auvp_financas_delete_account` | Altera | Remove uma conta e devolve o que foi afetado. Confirme com o usuário antes. |
| `auvp_financas_create_transaction` | Cria | Lança uma transação manual, à vista ou parcelada no cartão. |
| `auvp_financas_update_transactions` | Altera | Altera uma ou várias transações: categoria, orçamento, tags, descrição, mês. Só os campos enviados mudam. |
| `auvp_financas_delete_transactions` | Altera | Remove transações. Confirme com o usuário antes. |
| `auvp_financas_create_recurrence` | Cria | Cadastra um lançamento mensal que se repete. A AUVP já cria os lançamentos dos próximos meses. |
| `auvp_financas_update_recurrence` | Altera | Altera um lançamento recorrente. |
| `auvp_financas_stop_recurrence` | Altera | Interrompe um lançamento recorrente e apaga os lançamentos dos meses seguintes; se pedido, também o do mês e os anteriores. Confirme com o usuário antes. |
| `auvp_financas_create_transfer` | Cria | Registra uma transferência entre duas contas do usuário, sem contar como gasto nem renda. Não move dinheiro. |
| `auvp_financas_delete_transfer` | Altera | Apaga o registro de uma transferência, nas duas contas. |
| `auvp_financas_mark_transfer` | Altera | Marca ou desmarca uma transação existente como transferência interna, para sair dos gastos e da renda. |
| `auvp_financas_pay_bill` | Altera | Registra o pagamento de uma fatura de cartão manual. Não move dinheiro. |
| `auvp_financas_split_transaction` | Altera | Divide uma despesa em partes, por exemplo uma conta rachada, ou desfaz a divisão. |
| `auvp_financas_change_installments` | Altera | Altera ou remove esta parcela e as seguintes. |
| `auvp_financas_create_tag` | Cria | Cria uma tag. |
| `auvp_financas_update_tag` | Altera | Muda o nome ou a cor de uma tag. |
| `auvp_financas_delete_tag` | Altera | Remove uma tag. Confirme com o usuário antes. |
| `auvp_financas_update_budget_goals` | Altera | Substitui os percentuais de meta do orçamento. Envie todos os orçamentos, somando 100. |

## Analítica (33)

| Tool | Tipo | O que faz |
|---|---|---|
| `auvp_analitica_search` | Leitura | Encontra ações, FIIs, ETFs, REITs e índices por nome ou código, com preço e Selo de Viabilidade. |
| `auvp_analitica_get_asset` | Leitura | Cartão rápido de um ativo: preço, P/L, P/VP, DY e Selo de Viabilidade. |
| `auvp_analitica_get_assets` | Leitura | Indicadores atuais de vários ativos numa só chamada, com preço e selo. |
| `auvp_analitica_screen_assets` | Leitura | Lista ativos de um tipo e país, ordenados pelo indicador que você escolher. |
| `auvp_analitica_get_ranking` | Leitura | Rankings prontos do site, como maiores DY, ROE ou empresas sem prejuízo. Para combinar indicadores, use screen_assets. |
| `auvp_analitica_rank_by_seal` | Leitura | Ativos com uma cor do Selo de Viabilidade. Pode exigir assinatura. |
| `auvp_analitica_list_indicators` | Leitura | Chaves dos indicadores aceitos pelas outras tools, com nome e fórmula. |
| `auvp_analitica_get_indicator_history` | Leitura | Histórico de um indicador de um ativo. |
| `auvp_analitica_get_indicator_average` | Leitura | Valor atual de um indicador contra a média histórica do ativo e a do setor. |
| `auvp_analitica_compare_indicator` | Leitura | Compara um indicador entre ativos, ano a ano. |
| `auvp_analitica_get_quotes` | Leitura | Fechamentos de um ativo no período e a variação em % sobre o fechamento anterior: por dia em 1m, por semana nos períodos maiores. Sem ajuste por desdobramento ou grupamento. |
| `auvp_analitica_get_balance` | Leitura | Indicadores anuais de vários ativos de uma vez, por ano. |
| `auvp_analitica_get_dres` | Leitura | Série de uma linha da DRE (receita, lucro, EBITDA) de um ativo. |
| `auvp_analitica_compare_dres` | Leitura | Compara uma linha da DRE entre ativos, ano a ano. |
| `auvp_analitica_get_dividends` | Leitura | Dividendos e DY por ano ou trimestre, mais o último provento. |
| `auvp_analitica_list_fixed_income` | Leitura | Títulos de renda fixa: Tesouro, CDB, LCI, LCA, debêntures e outros, com taxa, vencimento e emissor. Dez por página. |
| `auvp_analitica_simulate_rentability` | Leitura | Simula o retorno de um ativo contra CDI, IPCA, IBOV e IFIX, com ou sem aportes mensais. |
| `auvp_analitica_get_results_summary` | Leitura | Resumo escrito dos resultados e relatórios de uma ação ou FII, do mais recente ao mais antigo. |
| `auvp_analitica_list_documents` | Leitura | Documentos oficiais entregues por uma empresa ou fundo, com link. |
| `auvp_analitica_list_share_holders` | Leitura | Acionistas de uma empresa, do maior para o menor. |
| `auvp_analitica_get_credit_portfolio` | Leitura | Carteira de crédito de um banco por indexador, região ou pessoa física e jurídica. |
| `auvp_analitica_get_market_overview` | Leitura | Índices com a última cotação, taxas (CDI, Selic, IPCA, IGP-M) e dólar. |
| `auvp_analitica_get_index` | Leitura | Composição, setores ou rentabilidade de um índice contra CDI e IBOV. |
| `auvp_analitica_list_etfs_holding` | Leitura | ETFs que têm um ativo na carteira e com que peso. Exige assinatura. |
| `auvp_analitica_get_etf_portfolio` | Leitura | Carteira de um ETF por ativo, setor ou país. |
| `auvp_analitica_list_news` | Leitura | Notícias da Analítica, por ativo ou texto. |
| `auvp_analitica_list_videos` | Leitura | Vídeos e análises da AUVP, em geral ou sobre um ativo. |
| `auvp_analitica_list_most_viewed` | Leitura | Ativos mais vistos na Analítica. |
| `auvp_analitica_get_currency_quote` | Leitura | Cotação de uma moeda em reais. Hoje a API só tem o dólar. |
| `auvp_analitica_get_me` | Leitura | Conta na Analítica: usuário, assinatura e créditos de uso. |
| `auvp_analitica_list_favorites` | Leitura | Ativos favoritos do usuário na Analítica. |
| `auvp_analitica_list_alerts` | Leitura | Alertas de preço que o usuário criou para um ativo. |
| `auvp_analitica_list_notifications` | Leitura | Notificações do usuário na Analítica. |

## Carteira (Diagrama do Cerrado) (14)

| Tool | Tipo | O que faz |
|---|---|---|
| `auvp_carteira_get_portfolio` | Leitura | Carteira do Diagrama do Cerrado: ativos com nota e valor, total e meta de cada classe e dólar usado. Só ativos com nota acima de zero recebem aporte. |
| `auvp_carteira_calculate_contribution` | Cria | Calcula pela AUVP onde investir um novo aporte. Não compra nada, mas a AUVP pode guardar o valor informado. |
| `auvp_carteira_search_asset_suggestions` | Leitura | Ativos que podem ser adicionados à Carteira, com cotação e a nota do gestor da AUVP (ForceStrength). |
| `auvp_carteira_search_country_ratings` | Leitura | Risco de países (S&P, Moody's, Fitch), índice principal, ETFs e empresas do mapa da Carteira. |
| `auvp_carteira_create_assets` | Cria | Adiciona um ou vários ativos à Carteira. Se um código não existir, nenhum é adicionado. |
| `auvp_carteira_update_asset` | Altera | Altera campos de um ativo da Carteira. |
| `auvp_carteira_delete_asset` | Altera | Remove um ativo da Carteira. Irreversível: confirme com o usuário antes. |
| `auvp_carteira_record_movement` | Altera | Registra compra ou venda já feita: soma ou subtrai a quantidade do ativo ou, em renda fixa, o valor em reais. |
| `auvp_carteira_answer_diagram` | Altera | Grava as respostas de um ativo no Diagrama e calcula a nota (SIM menos NÃO). Veja as perguntas em get_portfolio. |
| `auvp_carteira_update_investment_goals` | Altera | Substitui as metas por classe. Envie todas as classes, somando 100. |
| `auvp_carteira_create_question` | Cria | Cria uma pergunta do Diagrama. |
| `auvp_carteira_update_question` | Altera | Altera uma pergunta do Diagrama. |
| `auvp_carteira_delete_question` | Altera | Remove uma pergunta do Diagrama. Irreversível: confirme com o usuário antes. |
| `auvp_carteira_reset_questions` | Altera | Troca as perguntas do Diagrama pelo modelo ou pelas padrão da AUVP. Confirme com o usuário antes. |

## Comunidade (7)

| Tool | Tipo | O que faz |
|---|---|---|
| `auvp_comunidade_search` | Leitura | Pesquisa tópicos na Comunidade AUVP. Leia o conteúdo com get_topic. |
| `auvp_comunidade_get_topic` | Leitura | Lê um tópico: post original e respostas, com marca de quem é do Time AUVP. |
| `auvp_comunidade_list_forums` | Leitura | Fóruns da Comunidade, com id e slug. |
| `auvp_comunidade_list_forum_topics` | Leitura | Tópicos recentes de um fórum. |
| `auvp_comunidade_list_feed` | Leitura | O que há de novo para o usuário na Comunidade: conteúdo não lido ou tópicos que ele segue. |
| `auvp_comunidade_list_notifications` | Leitura | Notificações do usuário na Comunidade. |
| `auvp_comunidade_get_leaderboard` | Leitura | Membros que mais respondem ou mais resolvem dúvidas. |

## Minha AUVP (5)

| Tool | Tipo | O que faz |
|---|---|---|
| `auvp_minha_get_overview` | Leitura | Visão geral da Minha AUVP: plano, patrimônio, renda, gastos, fluxo de caixa, perfil de investidor e alocação sugerida. |
| `auvp_minha_get_study_plan` | Leitura | Plano de estudos do aluno e o progresso. |
| `auvp_minha_list_lives` | Leitura | Lives da AUVP, gravadas e futuras, com os tipos e as playlists disponíveis. |
| `auvp_minha_get_live` | Leitura | Detalhe de uma live: descrição, capítulos e vídeo no YouTube. |
| `auvp_minha_get_lives_calendar` | Leitura | Agenda de lives do mês. |

## Dicionário do Mercado (2)

| Tool | Tipo | O que faz |
|---|---|---|
| `auvp_dicionario_search_terms` | Leitura | Pesquisa termos do mercado financeiro no Dicionário da AUVP, por texto, categoria ou letra. |
| `auvp_dicionario_get_term` | Leitura | Definição completa de um termo do Dicionário. |

## Login e painel (3)

| Tool | Tipo | O que faz |
|---|---|---|
| `auvp_ensure_auth` | Altera | Garante o login na AUVP: reaproveita a sessão salva, renova em segundo plano e só abre o navegador se for preciso. |
| `auvp_get_auth_status` | Leitura | Mostra quais sessões estão salvas e quando vencem, sem revelar credenciais. |
| `auvp_open_dashboard` | Leitura | Abre no navegador um painel local, só leitura, com o mês, os gastos, os investimentos e o mercado do usuário, em abas, widgets e gráficos que ele monta na própria página. Use quando ele pedir um painel ou dashboard. Os dados não passam por esta conversa. |
