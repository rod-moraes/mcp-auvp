import type { AuvpFinancasClient } from "../core/http-client.js";
import { AuvpConfigError } from "../core/errors.js";
import { defineTool, type ToolDefinition } from "../mcp/tool-utils.js";
import { searchCountryRatings } from "./map.js";
import {
  assetIdSchema,
  contributionSchema,
  countrySchema,
  createAssetsSchema,
  createQuestionSchema,
  diagramSchema,
  goalsSchema,
  movementSchema,
  portfolioSchema,
  questionIdSchema,
  resetQuestionsSchema,
  suggestionSchema,
  updateAssetSchema,
  updateQuestionSchema,
} from "./schemas.js";

type CarteiraUser = Record<string, unknown>;

const REAL_ESTATE_TYPES = new Set(["fundos_imobiliarios", "reits"]);
const QUESTION_TYPES = new Set([...REAL_ESTATE_TYPES, "acoes_nacionais", "acoes_internacionais"]);

export const carteiraToolDefinitions: ToolDefinition[] = [
  defineTool(
    "auvp_carteira_get_portfolio",
    "Carteira do Diagrama do Cerrado: ativos com nota e valor, total e meta de cada classe e dólar usado. Só ativos com nota acima de zero recebem aporte.",
    portfolioSchema,
    async (client, args) => {
      const [user, config] = await Promise.all([
        getUser(client),
        client.getCarteira("/config").catch(() => undefined),
      ]);
      return projectPortfolio(user, config, args.includeQuestions);
    },
  ),
  defineTool(
    "auvp_carteira_calculate_contribution",
    "Calcula pela AUVP onde investir um novo aporte. Não compra nada, mas a AUVP pode guardar o valor informado.",
    contributionSchema,
    async (client, args) => client.postCarteira("/users/suggestions", { value: args.value }),
    "write",
  ),
  defineTool(
    "auvp_carteira_search_asset_suggestions",
    "Ativos que podem ser adicionados à Carteira, com cotação e a nota do gestor da AUVP (ForceStrength).",
    suggestionSchema,
    async (client, args) => client.getCarteira("/assets/sugestions", args),
  ),
  defineTool(
    "auvp_carteira_search_country_ratings",
    "Risco de países (S&P, Moody's, Fitch), índice principal, ETFs e empresas do mapa da Carteira.",
    countrySchema,
    async (client, args) => searchCountryRatings(client, args.query, args.limit),
  ),
  defineTool(
    "auvp_carteira_create_assets",
    "Adiciona um ou vários ativos à Carteira. Se um código não existir, nenhum é adicionado.",
    createAssetsSchema,
    // `/users/assets` aceita ativo sem vínculo e o deixa sem cotação; esta rota
    // liga cada código ao ativo da AUVP.
    async (client, args) => client.postCarteira("/users/assets/many", args.assets),
    "write",
  ),
  defineTool(
    "auvp_carteira_update_asset",
    "Altera campos de um ativo da Carteira.",
    updateAssetSchema,
    async (client, { assetId, ...changes }) =>
      client.patchCarteira(`/users/assets/${assetId}`, {
        ...changes,
        updatedBy: requireId(await getUser(client)),
      }),
    "destructive",
  ),
  defineTool(
    "auvp_carteira_delete_asset",
    "Remove um ativo da Carteira. Irreversível: confirme com o usuário antes.",
    assetIdSchema,
    async (client, args) => client.deleteCarteira(`/users/assets/${args.assetId}`),
    "destructive",
  ),
  defineTool(
    "auvp_carteira_record_movement",
    "Registra compra ou venda já feita: soma ou subtrai a quantidade do ativo ou, em renda fixa, o valor em reais.",
    movementSchema,
    async (client, args) => {
      // Em fila: a venda de renda fixa lê o saldo antes de gravar.
      const movement = lastMovement.then(() => recordMovement(client, args));
      lastMovement = movement.catch(() => undefined);
      return movement;
    },
    "destructive",
  ),
  defineTool(
    "auvp_carteira_answer_diagram",
    "Grava as respostas de um ativo no Diagrama e calcula a nota (SIM menos NÃO). Veja as perguntas em get_portfolio.",
    diagramSchema,
    async (client, args) => {
      const { responses, strength } = scoreAsset(await getUser(client), args);
      const result = await client.patchCarteira(`/users/assets/${args.assetId}/diagram`, {
        responses,
        strength,
      });
      return { strength, result };
    },
    "destructive",
  ),
  defineTool(
    "auvp_carteira_update_investment_goals",
    "Substitui as metas por classe. Envie todas as classes, somando 100.",
    goalsSchema,
    async (client, args) => {
      // A resposta é o cadastro inteiro do usuário; devolve só o que mudou.
      await client.patchCarteira(`/users/${requireId(await getUser(client))}`, {
        investimentGoals: args.goals,
      });
      return { goals: args.goals };
    },
    "destructive",
  ),
  defineTool(
    "auvp_carteira_create_question",
    "Cria uma pergunta do Diagrama.",
    createQuestionSchema,
    async (client, args) => client.postCarteira("/wallets/diagrams", args),
    "write",
  ),
  defineTool(
    "auvp_carteira_update_question",
    "Altera uma pergunta do Diagrama.",
    updateQuestionSchema,
    async (client, { questionId, ...body }) =>
      client.patchCarteira(`/wallets/diagrams/${questionId}`, body),
    "destructive",
  ),
  defineTool(
    "auvp_carteira_delete_question",
    "Remove uma pergunta do Diagrama. Irreversível: confirme com o usuário antes.",
    questionIdSchema,
    async (client, args) => client.deleteCarteira(`/wallets/diagrams/${args.questionId}`),
    "destructive",
  ),
  defineTool(
    "auvp_carteira_reset_questions",
    "Troca as perguntas do Diagrama pelo modelo ou pelas padrão da AUVP. Confirme com o usuário antes.",
    resetQuestionsSchema,
    async (client, args) => {
      const userId = requireId(await getUser(client));
      return args.mode === "template"
        ? client.patchCarteira(`/wallets/diagrams/autofill/${userId}`, {})
        : client.postCarteira(`/wallets/diagrams/${userId}/restore`, {});
    },
    "destructive",
  ),
];

let lastMovement: Promise<unknown> = Promise.resolve();

const FIXED_INCOME_TYPES = new Set(["rendafixa", "rendafixa_internacional"]);

/**
 * A API usa o mesmo campo `value` com dois sentidos: quantidade em ações e
 * cripto, reais em renda fixa. E a venda de renda fixa desconta da quantidade
 * em vez do valor, por isso ela é gravada como edição do ativo.
 */
async function recordMovement(
  client: AuvpFinancasClient,
  args: { assetId: string; kind: "contribution" | "sale"; quantity?: number; reais?: number },
): Promise<unknown> {
  const user = await getUser(client);
  const asset = findAsset(user, args.assetId);
  const fixedIncome = FIXED_INCOME_TYPES.has(String(asset.type));
  const change = fixedIncome ? args.reais : args.quantity;
  if (change === undefined) {
    throw new AuvpConfigError(
      fixedIncome ? "Em renda fixa, informe reais." : "Para este ativo, informe quantity.",
    );
  }

  const path = `/users/assets/${args.assetId}`;
  if (args.kind === "contribution") {
    return client.patchCarteira(`${path}/input`, { value: change });
  }
  const current = Number(asset[fixedIncome ? "value" : "amount"]) || 0;
  if (change > current) {
    throw new AuvpConfigError(`A venda (${change}) é maior que a posição atual (${current}).`);
  }
  return fixedIncome
    ? client.patchCarteira(path, {
        value: Math.round((current - change) * 100) / 100,
        updatedBy: requireId(user),
      })
    : client.patchCarteira(`${path}/sell-input`, { value: change });
}

function findAsset(user: CarteiraUser, assetId: string): Record<string, unknown> {
  const asset = records(user.assets).find((item) => (item._id ?? item.id) === assetId);
  if (!asset) {
    throw new AuvpConfigError("Ativo não encontrado na Carteira.");
  }
  return asset;
}

async function getUser(client: AuvpFinancasClient): Promise<CarteiraUser> {
  const value = await client.getCarteira("/auth/me");
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new AuvpConfigError("A API da Carteira não retornou um usuário válido.");
  }
  return value as CarteiraUser;
}

/** Descarta nome, e-mail e o orçamento doméstico, que também vêm em `/auth/me`. */
function projectPortfolio(
  user: CarteiraUser,
  config: unknown,
  includeQuestions: boolean,
): Record<string, unknown> {
  const assets = records(user.assets);
  const total = sum(assets);
  const goals = records(user.investimentGoals);
  const types = new Set([...goals.map((goal) => goal.type), ...assets.map((asset) => asset.type)]);
  const liabilities = records(user.assetsLiabilities);

  return {
    total,
    dollarQuote: (config as { dollarQuote?: number } | undefined)?.dollarQuote,
    classes: [...types].map((type) => {
      const value = sum(assets.filter((asset) => asset.type === type));
      return {
        type,
        goalPercent: goals.find((goal) => goal.type === type)?.value ?? 0,
        currentPercent: total > 0 ? Math.round((value / total) * 10_000) / 100 : 0,
        value,
      };
    }),
    assets: assets.map(
      ({ updatedBy: _by, createdAt: _created, updatedAt: _updated, __v: _version, ...asset }) =>
        asset,
    ),
    ...(liabilities.length > 0 ? { assetsAndLiabilities: liabilities } : {}),
    ...(includeQuestions ? { questions: records(user.diagramQuestions) } : {}),
  };
}

export function scoreAsset(
  user: CarteiraUser,
  args: { assetId: string; yesQuestionIds: readonly string[] },
): { responses: string[]; strength: number } {
  const asset = findAsset(user, args.assetId);
  if (!QUESTION_TYPES.has(String(asset.type))) {
    throw new AuvpConfigError(
      "Cripto e renda fixa não têm perguntas: informe a nota em auvp_carteira_update_asset.",
    );
  }

  const diagram = REAL_ESTATE_TYPES.has(String(asset.type))
    ? "investimentos-imobiliarios"
    : "diagrama-do-cerrado";
  const questionIds = records(user.diagramQuestions)
    .filter((question) => question.diagram === diagram)
    .map((question) => String(question._id ?? question.id));
  const responses = [...new Set(args.yesQuestionIds)];
  const unknown = responses.filter((questionId) => !questionIds.includes(questionId));
  if (questionIds.length === 0 || unknown.length > 0) {
    throw new AuvpConfigError(
      questionIds.length === 0
        ? "Não há perguntas cadastradas para esta classe. Use auvp_carteira_reset_questions."
        : `Perguntas que não são desta classe: ${unknown.join(", ")}.`,
    );
  }
  return { responses, strength: 2 * responses.length - questionIds.length };
}

function records(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value)
    ? value.filter((item): item is Record<string, unknown> => !!item && typeof item === "object")
    : [];
}

function sum(assets: readonly Record<string, unknown>[]): number {
  const total = assets.reduce((acc, asset) => acc + (Number(asset.value) || 0), 0);
  return Math.round(total * 100) / 100;
}

function requireId(user: CarteiraUser): string {
  const id = user._id ?? user.id;
  if (typeof id !== "string" || !id) {
    throw new AuvpConfigError("Não foi possível identificar o usuário da Carteira.");
  }
  return id;
}
