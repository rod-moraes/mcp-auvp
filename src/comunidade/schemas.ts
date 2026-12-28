import { z } from "zod";

const forum = z
  .union([z.number().int().positive(), z.string().min(1)])
  .describe("Id ou slug de list_forums");
const page = z.number().int().positive().default(1);

export const emptySchema = z.object({}).strict();

export const searchSchema = z
  .object({
    query: z.string().min(1),
    forums: z.array(forum).optional(),
    match: z.enum(["and", "or"]).default("and").describe("and: todas as palavras"),
    searchIn: z.enum(["all", "titles"]).default("all"),
    contentType: z
      .enum([
        "forums_topic",
        "core_statuses_status",
        "calendar_event",
        "cms_pages_pageitem",
        "cms_records1",
        "all",
      ])
      .default("forums_topic"),
    sortBy: z.enum(["relevancy", "newest"]).default("relevancy"),
    page,
  })
  .strict();

export const forumTopicsSchema = z.object({ forum, page }).strict();

export const topicSchema = z
  .object({
    url: z.string().min(1).describe("URL do tópico"),
    page: page.describe("Página de respostas"),
  })
  .strict();

export const feedSchema = z
  .object({ feed: z.enum(["unread", "followed"]).default("unread") })
  .strict();
export const leaderboardSchema = z
  .object({
    kind: z.enum(["contributors", "solved"]).describe("Quem mais responde ou mais resolve"),
    time: z.enum(["week", "month", "year", "all"]).default("week"),
    limit: z.number().int().positive().max(20).default(5),
  })
  .strict();
