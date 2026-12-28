import { z } from "zod";

export const dicionarioSearchSchema = z
  .object({
    query: z.string().default(""),
    category: z.string().default(""),
    letter: z.string().max(2).default(""),
    author: z.boolean().default(false).describe("Busca também pelo autor"),
    page: z.number().int().positive().default(1),
  })
  .strict();

export const dicionarioTermSchema = z
  .object({ termId: z.string().regex(/^[A-Za-z0-9_-]+$/) })
  .strict();
