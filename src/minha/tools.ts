import { z } from "zod";
import { defineTool, type ToolDefinition } from "../mcp/tool-utils.js";

type Row = Record<string, unknown>;
const row = (value: unknown): Row =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Row) : {};

const emptySchema = z.object({}).strict();
const livesSchema = z
  .object({
    type: z.string().min(1).optional().describe("Um dos tipos devolvidos em types"),
    page: z.number().int().positive().default(1),
    pageSize: z.number().int().min(1).max(50).default(10),
  })
  .strict();
const calendarSchema = z
  .object({
    month: z
      .string()
      .regex(/^\d{4}-\d{2}$/, "Use YYYY-MM.")
      .optional()
      .describe("Padrão: mês atual"),
  })
  .strict();

/** Somente leitura: cadastro, assinaturas e cancelamentos ficam de fora de propósito. */
export const minhaToolDefinitions: ToolDefinition[] = [
  defineTool(
    "auvp_minha_get_overview",
    "Visão geral da Minha AUVP: plano, patrimônio, renda, gastos, fluxo de caixa, perfil de investidor e alocação sugerida.",
    emptySchema,
    async (client) => {
      const data = row(row(await client.getMinha("/api/profile")).data);
      // Lista fechada: `identity` traz e-mail, telefone, nascimento e CPF.
      const { member, financial, escola, purchases, nextStep, ecosystem } = data;
      const { transactions: _transactions, sync: _sync, ...money } = row(financial);
      const { atividades, memberRankImageUrl: _image, ...school } = row(escola);
      return {
        member,
        financial: money,
        school: {
          ...school,
          activitiesSeen: Array.isArray(atividades) ? atividades.length : 0,
        },
        ecosystem: {
          criteria: row(ecosystem).criteria,
          metrics: row(ecosystem).metrics,
        },
        nextStep,
        purchases,
      };
    },
  ),
  defineTool(
    "auvp_minha_get_study_plan",
    "Plano de estudos do aluno e o progresso.",
    emptySchema,
    async (client) => {
      const [plan, progress] = await Promise.all([
        client.getMinha("/api/profile/plano-estudos"),
        client.getMinha("/api/profile/plano-estudos/progresso"),
      ]);
      return { plan, progress };
    },
  ),
  defineTool(
    "auvp_minha_list_lives",
    "Lives da AUVP, gravadas e futuras, com os tipos disponíveis.",
    livesSchema,
    async (client, args) => {
      const [lives, types] = await Promise.all([
        client.getMinha("/api/lives", args),
        client.getMinha("/api/lives/types").catch(() => undefined),
      ]);
      return { ...row(lives), types };
    },
  ),
  defineTool(
    "auvp_minha_get_lives_calendar",
    "Agenda de lives do mês.",
    calendarSchema,
    async (client, args) => client.getMinha("/api/lives/calendar", {
        month: args.month ?? new Date().toISOString().slice(0, 7),
      }),
  ),
];
