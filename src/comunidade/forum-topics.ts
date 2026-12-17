import type { AuvpFinancasClient } from "../core/http-client.js";
import { COMUNIDADE_ORIGIN } from "./cookies.js";
import {
  getComunidadeForumById,
  resolveComunidadeForumIds,
} from "./forums.js";
import {
  decodeHtmlEntities,
  normalizeComunidadeUrl,
  stripHtml,
} from "./html-utils.js";

export interface ComunidadeForumTopicItem {
  topicId: number;
  title: string;
  url: string;
  author?: string;
  authorUrl?: string;
  replies?: number;
  lastActivity?: string;
  lastActivityLabel?: string;
}

export interface ComunidadeForumTopicsResult {
  forumId: number;
  forumName?: string;
  page: number;
  topics: ComunidadeForumTopicItem[];
}

export interface ComunidadeListForumTopicsOptions {
  forum: string | number;
  page?: number;
}

export async function listComunidadeForumTopics(
  client: AuvpFinancasClient,
  options: ComunidadeListForumTopicsOptions,
): Promise<ComunidadeForumTopicsResult> {
  const [forumId] = resolveComunidadeForumIds([options.forum]);
  const page = options.page ?? 1;

  const query: Record<string, string | number> = { forumId };
  if (page > 1) {
    query.page = page;
  }

  const html = await client.getComunidadeText("/", query);

  return {
    forumId,
    forumName: getComunidadeForumById(forumId)?.name,
    page,
    topics: parseForumTopicsHtml(html),
  };
}

export function parseForumTopicsHtml(html: string): ComunidadeForumTopicItem[] {
  const topics: ComunidadeForumTopicItem[] = [];
  const seen = new Set<number>();

  for (const item of extractTopicItems(html)) {
    const link = findTitleLink(item);
    if (!link || seen.has(link.topicId)) {
      continue;
    }
    seen.add(link.topicId);

    // O autor fica antes do primeiro </li> interno. Depois dele vem quem
    // respondeu por último, que não pode virar autor em tópico anônimo.
    const header = item.split(/<\/li>/i)[0] ?? "";
    const authorMatch = header.match(
      /<a[^>]*href=["'][^"']*\/profile\/[^"']*["'][^>]*>([^<]+)<\/a>/i,
    );
    const authorUrlMatch = header.match(
      /<a[^>]*href=["']([^"']*\/profile\/[^"']+)["'][^>]*>/i,
    );
    const repliesMatch = stripHtml(item).match(/(\d+)\s+respostas?\b/i);
    const lastTime = findLatestTime(item);

    topics.push({
      topicId: link.topicId,
      title: link.title,
      url: normalizeComunidadeUrl(link.href, COMUNIDADE_ORIGIN),
      author: authorMatch
        ? decodeHtmlEntities(stripHtml(authorMatch[1]))
        : undefined,
      authorUrl: authorUrlMatch?.[1],
      replies: repliesMatch ? Number(repliesMatch[1]) : undefined,
      lastActivity: lastTime?.datetime,
      lastActivityLabel: lastTime?.label,
    });
  }

  return topics;
}

/** Conteúdo de cada <li class="ipsDataItem">, incluindo os <li> internos. */
function extractTopicItems(html: string): string[] {
  const items: string[] = [];
  const openItem = /<li[^>]*class=["'][^"']*ipsDataItem[^"']*["'][^>]*>/gi;

  let open = openItem.exec(html);
  while (open) {
    const contentStart = open.index + open[0].length;
    const contentEnd = findClosingLi(html, contentStart);
    if (contentEnd === undefined) {
      // HTML malformado: fica só com o trecho até o primeiro </li>.
      items.push(html.slice(contentStart).split(/<\/li>/i)[0] ?? "");
    } else {
      items.push(html.slice(contentStart, contentEnd));
      openItem.lastIndex = contentEnd;
    }
    open = openItem.exec(html);
  }

  return items;
}

function findClosingLi(html: string, from: number): number | undefined {
  const liTag = /<(\/?)li\b[^>]*>/gi;
  liTag.lastIndex = from;
  let depth = 1;

  let tag = liTag.exec(html);
  while (tag) {
    depth += tag[1] ? -1 : 1;
    if (depth === 0) {
      return tag.index;
    }
    tag = liTag.exec(html);
  }

  return undefined;
}

/**
 * Tópico não lido tem um link só com ícone antes do título, por isso vale o
 * primeiro link do tópico que tenha texto.
 */
function findTitleLink(
  item: string,
): { topicId: number; href: string; title: string } | undefined {
  const links = item.matchAll(
    /href=["']([^"']*\/topic\/(\d+)-[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi,
  );

  for (const [, href, id, content] of links) {
    const title = decodeHtmlEntities(stripHtml(content));
    if (title.length >= 3) {
      return { topicId: Number(id), href, title };
    }
  }

  return undefined;
}

/** O item traz a data de criação e a da última resposta: vale a mais recente. */
function findLatestTime(
  item: string,
): { datetime: string; label?: string } | undefined {
  let latest: { datetime: string; label?: string } | undefined;

  for (const [, datetime, label] of item.matchAll(
    /<time[^>]*datetime=["']([^"']+)["'][^>]*>([^<]*)<\/time>/gi,
  )) {
    if (!latest || Date.parse(datetime) > Date.parse(latest.datetime)) {
      latest = { datetime, label: stripHtml(label) || undefined };
    }
  }

  return latest;
}
