# Outros produtos AUVP com login

Pesquisa do ticket [#7](https://github.com/rod-moraes/mcp-auvp/issues/7), feita em 27/12/2026.

**Método:** páginas e bundles JavaScript que um visitante recebe sem login. Nenhuma API autenticada foi chamada. Rota citada como "vista no bundle" existe no código do site, mas método, resposta e permissão **não foram testados**. Os bundles mudam de nome a cada deploy, então as fontes apontam para a página que os carrega.

## Resposta curta

1. **Minha AUVP** (`minha.auvp.com.br`) é o melhor candidato a módulo novo: reúne resumo financeiro, lives, plano de estudos e assinaturas em uma API própria.
2. **Orçamento Doméstico** e **Ativos vs Passivos** não pedem módulo novo. Ficam no mesmo site e backend da Carteira e faltam no catálogo atual.
3. **PIAR** parece valioso, mas o `robots.txt` proíbe acesso automatizado ao site inteiro. Precisa de decisão do dono antes de qualquer passo.
4. **Escola (aulas)**, **AUVP Pro** e **AUVP Agro** dependem de uma passada com login, e só interessam a quem tem o plano.
5. **Conta de investimentos**, **Certificados** e **Indica** não merecem módulo agora.

## Produtos com login e sem módulo

| Produto | URL | O que oferece | Login ou plano | API visível no bundle | Valor para um agente |
|---|---|---|---|---|---|
| Minha AUVP (hub) | <https://minha.auvp.com.br> [1] | Visão consolidada do cliente, lives, plano de estudos, ofertas de renda fixa e assinaturas | SSO. Há checagem de acesso às lives; o corte por plano não foi confirmado | Sim, ampla: `hub-api.auvp.com.br/api` | **Alto**: uma leitura pode substituir várias chamadas a outros módulos |
| Orçamento Doméstico | <https://ferramentas.auvp.com.br/orcamento-domestico> [2] | Gastos do mês, gastos padrão e metas de gasto | Login das Ferramentas. Incluído na AUVP Sempre [3] | Sim: `/users/costs*` em `ferramentas-backend.auvp.com.br` | **Médio**: barato de fazer, mas se sobrepõe a Finanças |
| Ativos vs Passivos e Primeiro Milhão | <https://ferramentas.auvp.com.br/ferramentas> [2] | Lista de ativos e passivos; simulação do primeiro milhão | Login das Ferramentas | Sim: `/users/assets-liabilities*`. Nenhuma rota própria do simulador foi vista | **Médio** para ativos e passivos; **baixo** para o simulador, que é só cálculo |
| PIAR | <https://piar.auvp.com.br> [4] | "Plataforma Integrada de Avaliação de Riscos": perfil de investidor com IA e sugestões de investimento | O hub mostra o perfil e aponta para `/dashboard`; login e plano não verificados | Não examinada por causa do `robots.txt` | **Alto, a confirmar**: perfil e sugestões ajudam em decisões de carteira |
| AUVP Escola (aulas) | <https://www.aulasauvp.com.br> [5] | Aulas gravadas, materiais e trilha do curso | SSO e matrícula, ou AUVP Sempre para ex-alunos [3] | Nenhuma API própria identificada; a plataforma é LearnWorlds, de terceiros | **Médio**: progresso e busca de aulas ajudam, mas o hub já cobre parte |
| AUVP Pro | <https://app.auvp.pro> [6] | Preparatório para certificações (CPA, C Pro-I, C Pro-R): aulas, questões, simulados e provas | SSO e matrícula própria | Sim: `api.preparacea.com.br` | **Médio** para quem estuda; **baixo** para os demais |
| AUVP Agro | <https://auvpagro.com.br/login> [7] | Cotações, panorama, análises e área do aluno sobre soja, milho e boi | SSO; a tela diz "Ainda não é cliente? Fale com um consultor" | Só sessão: `/api/auth/signin`, `/me` e `/logout`. As rotas de dados não estão nos bundles da tela de login | **Médio** para o produtor rural; **baixo** para o investidor comum |
| Conta de investimentos | <https://app.auvp.com.br/login> [8] | Acompanhamento da conta de investimentos | Exige conta de cliente | Desconhecida: o site respondeu 403 ao cliente automatizado | **Alto em tese, inviável agora**: há bloqueio e risco de mexer em conta real |
| Certificados | <https://certificado.auvp.com.br> [9] | Lista os certificados do aluno e verifica um código | SSO para listar; a verificação tem página pública | Só `/api/auth/*`; nenhuma rota de dados vista | **Baixo**: uso raro |
| Indica AUVP | <https://indica.auvp.com.br> [10] | Programa de indicação | SSO | Só `/api/auth/*`; nenhuma rota de dados vista | **Baixo**: uso raro e comercial |

## Rotas vistas nos bundles

Rotas administrativas foram deixadas de fora de propósito.

### Minha AUVP: `https://hub-api.auvp.com.br/api` [1]

A sessão é por **cookie**: o site redireciona para `/auth/login?redirect=...`. É diferente do Bearer de Finanças.

| Área | Leitura | Escrita |
|---|---|---|
| Sessão | `GET /auth/me` | |
| Resumo | `GET /profile` (aceita `?refresh=true`), `GET /profile/sync-status` | `PATCH /profile/showcase-preferences` |
| Cadastro | `GET /profile/personal-data`, `/profile/form`, `/profile/onboarding` | `PUT` nas mesmas rotas |
| Plano de estudos | `GET /profile/plano-estudos`, `/profile/plano-estudos/progresso` | `PUT` nas duas; `DELETE` no progresso |
| Lives | `GET /lives` (`type`, `liked`, `playlistId`, `page`, `pageSize`, `audience=mine`), `/lives/calendar?month=`, `/lives/playlists`, `/lives/types`, `/lives/banner`, `/lives/access` | `PUT` e `DELETE /lives/:id/like` e `/lives/:id/watched` |
| Ofertas | `GET /consultoria/ofertas` (emissor, tipo, aplicação mínima, taxa e prazo) | |
| Assinaturas | `GET /subscriptions` | `POST /subscriptions/:code/cancel` e `/extend` |

O componente do resumo usa investimentos por mercado, saldo em conta, receitas, despesas, histórico de fluxo de caixa, perfil do investidor, turma, pontos da Comunidade e situação do certificado. Isso indica o conteúdo de `/profile`, mas o formato real precisa ser confirmado com login.

`/profile/personal-data` e `/profile/form` tratam de dados cadastrais sensíveis. Cancelar ou estender assinatura mexe com dinheiro. Nenhuma dessas rotas deve virar tool.

### Ferramentas: `https://ferramentas-backend.auvp.com.br` [2]

O [catálogo atual da Carteira](https://github.com/rod-moraes/mcp-auvp/blob/main/src/carteira/catalog.ts) não tem estas rotas:

| Área | Rotas |
|---|---|
| Gastos | `POST /users/costs`, `PATCH` e `DELETE /users/costs/:id` |
| Gastos padrão | `POST /users/costs/default`, `PATCH` e `DELETE /users/costs/default/:id` |
| Preencher o mês | `POST /users/costs/auto-fill` |
| Metas de gasto | `POST /users/costs/goals` |
| Ativos e passivos | `POST /users/assets-liabilities`, `PATCH` e `DELETE /users/assets-liabilities/:id` |
| Carteira em lote | `POST /users/assets/many` cria vários ativos. `DELETE /users/assets?type=` **apaga todos os ativos de um tipo**: não expor como tool |
| Dólar | `GET /config/dollar-quote` |
| Aulas antigas | `GET /courses/:id`, usada pela página `/aulas` |

Não apareceu leitura própria para gastos nem para ativos e passivos. Depois de cada escrita, o site recarrega os dados do usuário, que vêm de `GET /auth/me`. A tela lê `costs`, `incomes` e `assetsLiabilities` desses dados. Ou seja, a resposta que o módulo Carteira já busca deve trazer os dois; falta confirmar com login.

### AUVP Pro: `https://api.preparacea.com.br` [6]

`/auth/ssologin`, `/auth/profile`, `/courses`, `/lesson-modules?slug=`, `/question/lesson/:id`, `PATCH /lessons/:id/complete`, `/exams` e `PATCH /exams/:id`. Só os bundles da tela inicial foram lidos, então a lista é parcial.

## Sem login ou já cobertos

| Produto | Situação |
|---|---|
| [Calculadoras da Analítica](https://analitica.auvp.com.br/calculadoras) | Página pública com oito calculadoras: juros compostos e simples, renda fixa, reserva, primeiro milhão, aposentadoria, alugar ou financiar, poupança ou Selic. Valor **baixo**: um agente faz essas contas sozinho |
| [AUVP Analítica](https://lp.auvpanalitica.com.br) | Já tem módulo. Assinatura própria, com plano mensal a R$ 99,90 e teste grátis no anual, na data da pesquisa |
| [AUVP Sempre](https://www.auvp.com.br/auvp-sempre/) | É um **plano**, não um site. Dá a quem concluiu a Escola acesso a aulas, Comunidade, lives, Analítica, Orçamento Doméstico e Diagrama |
| [AUVP News](https://auvpnews.com.br) | Notícias públicas. Fora do escopo e já há notícias na Analítica |
| [Central de Transparência](https://transparencia-analitica.auvp.com.br) | Documentação pública dos indicadores e fontes da Analítica. Pode servir de referência para as descrições das tools |
| [AUVP Capital](https://auvpcapital.com.br), Wealth, Crédito, Câmbio, Seguros, Corporate | Páginas comerciais. Nenhum login próprio encontrado |
| [AUVP ETFs](https://www.auvpetfs.com.br) e [AUVP Experience](https://auvpexperience.com.br) | Páginas de divulgação, sem login encontrado |

## Recomendação

| Ordem | Ação | Motivo |
|---|---|---|
| 1 | Completar a **Carteira** com orçamento doméstico e ativos e passivos | Mesmo backend e, provavelmente, o mesmo token. Antes, decidir se o orçamento compensa a sobreposição com Finanças |
| 2 | Criar o módulo **Minha AUVP**, começando só com leitura: resumo, lives, plano de estudos e ofertas | Maior valor, alinhado à meta de gastar menos contexto |
| 3 | Decidir sobre o **PIAR** | O perfil talvez já venha em `/profile` do hub, sem tocar no site bloqueado |
| 4 | Deixar **Pro**, **Agro** e **Escola** para depois | Público menor, e depende de o dono ter acesso para testar |
| Não fazer | Conta de investimentos, Certificados, Indica | Bloqueio e risco no primeiro; pouco uso nos outros |

## Segunda passada com login

- **Minha AUVP:** confirmar se o cookie do SSO já salvo abre a sessão; registrar o formato de `/profile`, `/lives`, `/profile/plano-estudos` e `/consultoria/ofertas`; medir tamanho e tempo da resposta; ver o que muda por plano.
- **Ferramentas:** confirmar gastos, metas, ativos e passivos em `/auth/me`; testar escrita com um item próprio, criado e apagado no teste.
- **PIAR:** só depois da decisão do dono. Verificar antes se o hub já entrega o perfil.
- **Escola:** ver se há progresso e lista de aulas acessíveis ao aluno. O `robots.txt` bloqueia `/admin/api`, `/signin` e alguns cursos.
- **Pro e Agro:** confirmar se a conta tem acesso; se não tiver, encerrar.

## Limites desta pesquisa

- **PIAR:** o `robots.txt` (`Disallow: /`) foi pedido na mesma leva que a página inicial, então houve **uma** visita à home antes de a regra ser lida. O arquivo foi descartado e nada mais foi pedido ao site. A descrição vem do título e da descrição dessa página e do site da Escola.
- **Conta de investimentos:** `robots.txt` e `/login` responderam 403. Não houve tentativa de contornar.
- Partes do código carregadas só após o login não foram vistas em Pro, Agro, Certificados e Indica. Ausência de rota aqui não prova que ela não existe.
- A lista vem dos links dos próprios sites. Produto sem link público pode ter ficado de fora.

## Fontes

1. [Minha AUVP](https://minha.auvp.com.br): página e bundle principal. `contas.auvp.com.br` redireciona para ela.
2. [Ferramentas AUVP](https://ferramentas.auvp.com.br): manifesto de páginas e bundles das páginas `carteira`, `ferramentas`, `orcamento-domestico` e `aulas`.
3. [AUVP Sempre](https://www.auvp.com.br/auvp-sempre/): conteúdo e regras da assinatura.
4. [robots.txt do PIAR](https://piar.auvp.com.br/robots.txt), descrição na [página da Escola](https://www.aulasauvp.com.br/) e links no bundle da Minha AUVP.
5. [Página da Escola](https://www.aulasauvp.com.br/) e [robots.txt](https://www.aulasauvp.com.br/robots.txt). `/start` leva ao SSO com o cliente `learnworlds`.
6. [Site do AUVP Pro](https://auvp.pro/) e [aplicativo](https://app.auvp.pro/), com os bundles da tela inicial.
7. [Site do AUVP Agro](https://auvpagro.com.br/). `/alunos`, `/cotacoes`, `/panorama` e `/analises` redirecionam para o login.
8. [Site institucional](https://www.auvp.com.br/): menu "Qual conta você quer acessar?".
9. [Certificados](https://certificado.auvp.com.br/) e [verificação](https://certificado.auvp.com.br/verificar).
10. [Indica AUVP](https://indica.auvp.com.br/login).
