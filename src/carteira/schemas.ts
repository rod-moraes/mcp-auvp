import { z } from "zod";

const id = z.string().regex(/^[A-Za-z0-9_-]+$/);

export const carteiraAssetTypeValues = [
  "acoes_internacionais",
  "acoes_nacionais",
  "fundos_imobiliarios",
  "reits",
  "criptomoedas",
  "rendafixa",
  "rendafixa_internacional",
] as const;
const assetType = z.enum(carteiraAssetTypeValues);

const assetFields = {
  name: z.string().min(1),
  type: assetType,
  value: z.number().nonnegative().optional().describe("Valor total da posição em reais"),
  amount: z.number().nonnegative().optional().describe("Quantidade; use 1 em renda fixa"),
  strength: z
    .number()
    .int()
    .min(-100)
    .max(100)
    .optional()
    .describe("Nota: respostas SIM menos NÃO; pode ser negativa"),
  useForcedStrength: z.boolean().optional().describe("true: usa a nota do gestor da AUVP no lugar da sua"),
  alocation: z.string().min(1).optional(),
};

export const emptySchema = z.object({}).strict();
export const portfolioSchema = z
  .object({
    includeQuestions: z.boolean().default(false).describe("Inclui as perguntas do Diagrama"),
  })
  .strict();
export const assetIdSchema = z.object({ assetId: id }).strict();
const FIXED_INCOME = new Set<string>(["rendafixa", "rendafixa_internacional"]);
export const createAssetsSchema = z
  .object({
    assets: z
      .array(
        z
          .object({
            name: z.string().min(1).describe("Código do ativo, ou nome livre em renda fixa"),
            type: assetType,
            amount: z.number().positive().optional().describe("Quantidade; fora da renda fixa"),
            value: z.number().positive().optional().describe("Em reais; só renda fixa"),
            strength: assetFields.strength.describe("Nota; só renda fixa e cripto"),
            useForcedStrength: assetFields.useForcedStrength,
            alocation: z.string().min(1).optional().describe("Onde está custodiado"),
          })
          .strict()
          .refine(
            (asset) =>
              FIXED_INCOME.has(asset.type)
                ? asset.value !== undefined && asset.amount === undefined
                : asset.amount !== undefined && asset.value === undefined,
            "Renda fixa pede value, em reais; as outras classes, amount.",
          )
          .refine(
            (asset) =>
              asset.strength === undefined ||
              FIXED_INCOME.has(asset.type) ||
              asset.type === "criptomoedas",
            "Em ações e fundos, a nota vem de answer_diagram ou de useForcedStrength.",
          ),
      )
      .min(1)
      .max(100),
  })
  .strict();
export const updateAssetSchema = z
  .object({ assetId: id, ...z.object(assetFields).partial().shape })
  .strict()
  .refine((value) => Object.keys(value).length > 1, "Informe ao menos um campo para alterar.");
export const movementSchema = z
  .object({
    assetId: id,
    kind: z.enum(["contribution", "sale"]).describe("contribution: aporte; sale: venda"),
    quantity: z
      .number()
      .positive()
      .optional()
      .describe("Ações, cotas ou moedas; obrigatório fora da renda fixa"),
    reais: z.number().positive().optional().describe("Obrigatório em renda fixa"),
  })
  .strict()
  .refine((value) => (value.quantity === undefined) !== (value.reais === undefined), {
    message: "Informe quantity ou reais, um dos dois.",
  });
export const diagramSchema = z
  .object({
    assetId: id,
    yesQuestionIds: z
      .array(id)
      .describe("Perguntas respondidas com SIM; as demais contam como NÃO"),
  })
  .strict();
export const goalsSchema = z
  .object({
    goals: z
      .array(z.object({ type: assetType, value: z.number().min(0).max(100) }).strict())
      .min(1)
      .refine(
        (goals) => new Set(goals.map((goal) => goal.type)).size === goals.length,
        "Cada classe só pode aparecer uma vez.",
      )
      .refine(
        (goals) => Math.abs(goals.reduce((sum, goal) => sum + goal.value, 0) - 100) < 0.001,
        "Os percentuais precisam somar 100.",
      ),
  })
  .strict();
export const contributionSchema = z.object({ value: z.number().positive() }).strict();
export const suggestionSchema = z
  .object({ type: assetType, search: z.string().default("") })
  .strict();

const questionFields = {
  question: z.string().min(1),
  criterias: z.string().min(1).describe("Critério para responder SIM"),
  diagram: z
    .enum(["diagrama-do-cerrado", "investimentos-imobiliarios"])
    .describe("Ações ou fundos imobiliários e REITs"),
};
export const createQuestionSchema = z.object(questionFields).strict();
export const updateQuestionSchema = z.object({ questionId: id, ...questionFields }).strict();
export const questionIdSchema = z.object({ questionId: id }).strict();
export const resetQuestionsSchema = z
  .object({
    mode: z
      .enum(["template", "default"])
      .describe("template: preenche com o modelo; default: restaura as perguntas padrão"),
  })
  .strict();
export const countrySchema = z
  .object({
    query: z.string().min(2).describe("País, índice, ETF, empresa ou setor"),
    limit: z.number().int().positive().max(50).default(10),
  })
  .strict();
