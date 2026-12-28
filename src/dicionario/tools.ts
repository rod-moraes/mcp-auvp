import { defineTool, type ToolDefinition } from "../mcp/tool-utils.js";
import {
  sanitizeDictionarySearchResponse,
  sanitizeDictionaryTerm,
} from "./normalize.js";
import { dicionarioSearchSchema, dicionarioTermSchema } from "./schemas.js";

export const dicionarioToolDefinitions: ToolDefinition[] = [
  defineTool(
    "auvp_dicionario_search_terms",
    "Pesquisa termos do mercado financeiro no Dicionário da AUVP, por texto, categoria ou letra.",
    dicionarioSearchSchema,
    async (client, args) =>
      sanitizeDictionarySearchResponse(
        await client.getDicionario("/dictionary", {
          page: args.page,
          search: args.query,
          categories: args.category,
          letter: args.letter,
          pending: true,
          author: args.author,
        }),
      ),
  ),
  defineTool(
    "auvp_dicionario_get_term",
    "Definição completa de um termo do Dicionário.",
    dicionarioTermSchema,
    async (client, args) =>
      sanitizeDictionaryTerm(await client.getDicionario(`/dictionary/${args.termId}`)) ?? {},
  ),
];
