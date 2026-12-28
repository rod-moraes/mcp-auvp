import { z } from "zod";
import { AuvpApiError } from "../core/errors.js";

export const FIXED_INCOME_ORDER = {
  maturity: "application_deadline",
  rate: "rate_value",
  minimum: "min_application_value",
  risk: "risk_level",
} as const;

const yes = z.literal(true).optional();
export const fixedIncomeSchema = z
  .object({
    categories: z
      .array(z.enum(["GOVERNMENT_BOND", "CDB", "LCI", "LCA", "CRI", "CRA", "LF", "CDCA", "DEBENTURE"]))
      .optional(),
    indexes: z.array(z.enum(["IPCA", "CDI", "SELIC"])).optional(),
    rateType: z
      .enum(["pre_fixado", "pos_fixado", "pre_indexed"])
      .optional()
      .describe("pre_indexed: taxa fixa mais índice, como IPCA+"),
    maturity: z
      .enum(["daily", "yearly", "two_years", "five_years", "five_plus"])
      .optional()
      .describe("Prazo: até 1 dia, 1, 2 ou 5 anos, ou mais de 5"),
    fgc: yes.describe("Só com garantia do FGC"),
    dailyLiquidity: yes,
    taxFree: yes.describe("Só isentos de IR"),
    orderBy: z.enum(["maturity", "rate", "minimum", "risk"]).default("maturity"),
    order: z.enum(["asc", "desc"]).default("desc"),
    page: z.number().int().positive().default(1),
  })
  .strict();

const LABELS: Record<string, string> = {
  "Investimento mínimo": "minimum",
  Taxa: "rate",
  Vencimento: "maturity",
  Liquidez: "liquidity",
  "Perfil do Investidor": "investorProfile",
  Emissor: "issuer",
};

const text = (html: string): string =>
  html
    .replace(/<!--.*?-->/gs, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x([0-9a-f]+);/gi, (_match, code: string) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&nbsp;/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

/** A página não tem API: os títulos vêm como cartões no HTML. */
export function parseFixedIncome(html: string, page: number) {
  const cards = [...html.matchAll(/<a\b[^>]*href="\/renda-fixa\/(\d+)"[^>]*>(.*?)<\/a>/gs)];
  const totalPages = Number(html.match(/totalPages\\?":(\d+)/)?.[1]);
  if (cards.length === 0 && !Number.isFinite(totalPages)) {
    throw new AuvpApiError("A página de renda fixa da Analítica mudou de formato.");
  }
  return {
    page,
    totalPages: Number.isFinite(totalPages) ? totalPages : undefined,
    items: cards.map(([, id, card = ""]) => {
      const [head = "", ...fields] = card.split(/<h4\b/);
      const item: Record<string, unknown> = {
        id: Number(id),
        name: text(head.match(/<h3\b.*?<\/h3>/s)?.[0] ?? ""),
        tags: [...head.replace(/<h3\b.*?<\/h3>/s, "").matchAll(/>([^<>]+)</g)]
          .map((match) => text(match[1] ?? ""))
          .filter(Boolean),
      };
      for (const field of fields) {
        const [label = "", value = ""] = `<h4${field}`.split("</h4>");
        const key = LABELS[text(label)];
        const content = text(value);
        if (key && content && content !== "--") item[key] = content;
      }
      return item;
    }),
  };
}
