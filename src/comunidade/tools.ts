import { defineTool, type ToolDefinition } from "../mcp/tool-utils.js";
import { listComunidadeForumTopics, parseForumTopicsHtml } from "./forum-topics.js";
import { listComunidadeForums } from "./forums.js";
import { listComunidadeNotifications } from "./notifications.js";
import {
  emptySchema,
  feedSchema,
  forumTopicsSchema,
  leaderboardSchema,
  searchSchema,
  topicSchema,
} from "./schemas.js";
import { parseComunidadeSearchHtml, searchComunidade } from "./search.js";
import { getComunidadeTopic } from "./topic.js";
import { getComunidadeMostSolved, getComunidadeTopContributors } from "./widgets.js";

export const comunidadeToolDefinitions: ToolDefinition[] = [
  defineTool(
    "auvp_comunidade_search",
    "Pesquisa tópicos na Comunidade AUVP. Leia o conteúdo com get_topic.",
    searchSchema,
    async (client, args) =>
      searchComunidade(client, {
        query: args.query,
        forums: args.forums,
        searchMode: args.match,
        searchIn: args.searchIn,
        contentType: args.contentType === "all" ? "" : args.contentType,
        sortBy: args.sortBy,
        page: args.page,
      }),
  ),
  defineTool(
    "auvp_comunidade_get_topic",
    "Lê um tópico: post original e respostas, com marca de quem é do Time AUVP.",
    topicSchema,
    async (client, args) => getComunidadeTopic(client, args),
  ),
  defineTool(
    "auvp_comunidade_list_forums",
    "Fóruns da Comunidade, com id e slug.",
    emptySchema,
    async () => ({ forums: listComunidadeForums() }),
  ),
  defineTool(
    "auvp_comunidade_list_forum_topics",
    "Tópicos recentes de um fórum.",
    forumTopicsSchema,
    async (client, args) => listComunidadeForumTopics(client, args),
  ),
  defineTool(
    "auvp_comunidade_list_feed",
    "O que há de novo para o usuário na Comunidade: conteúdo não lido ou tópicos que ele segue.",
    feedSchema,
    async (client, args) => ({
      topics:
        args.feed === "followed"
          ? parseForumTopicsHtml(await client.getComunidadeText("/followed/"))
          : parseComunidadeSearchHtml(await client.getComunidadeText("/discover/unread/")),
    }),
  ),
  defineTool(
    "auvp_comunidade_list_notifications",
    "Notificações do usuário na Comunidade.",
    emptySchema,
    async (client) => listComunidadeNotifications(client),
  ),
  defineTool(
    "auvp_comunidade_get_leaderboard",
    "Membros que mais respondem ou mais resolvem dúvidas.",
    leaderboardSchema,
    async (client, { kind, ...options }) =>
      kind === "contributors"
        ? getComunidadeTopContributors(client, options)
        : getComunidadeMostSolved(client, options),
  ),
];
