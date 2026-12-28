import { describe, expect, it } from "vitest";
import { parseForumTopicsHtml } from "../src/comunidade/forum-topics.js";

const SAMPLE = `
<li class='ipsDataItem'>
  <a href='https://comunidade.auvp.com.br/topic/43983-ajuda-mcp/?do=getNewComment'>Ajuda MCP</a>
  <a href='https://comunidade.auvp.com.br/profile/1-rodrigo/'>Rodrigo</a>
  <time datetime='2026-06-10T12:00:00Z'>Ontem</time>
  12 respostas
</li>
`;

describe("comunidadeForumTopics", () => {
  it("parses topic rows from forum HTML", () => {
    const topics = parseForumTopicsHtml(SAMPLE);
    expect(topics).toHaveLength(1);
    expect(topics[0]).toMatchObject({
      topicId: 43983,
      title: "Ajuda MCP",
      url: "https://comunidade.auvp.com.br/topic/43983-ajuda-mcp/",
      author: "Rodrigo",
      replies: 12,
    });
  });

  it("keeps unread topics, whose first link is only an icon", () => {
    const topics = parseForumTopicsHtml(
      row({ id: 10, title: "Dúvida nova", unread: true }) +
        row({ id: 11, title: "Tópico lido" }),
    );
    expect(topics.map((topic) => topic.title)).toEqual([
      "Dúvida nova",
      "Tópico lido",
    ]);
    expect(topics[0].url).toBe(
      "https://comunidade.auvp.com.br/topic/10-slug/",
    );
  });

  it("counts a single reply", () => {
    const [topic] = parseForumTopicsHtml(
      row({ id: 12, title: "Uma resposta só", replies: "1 resposta" }),
    );
    expect(topic.replies).toBe(1);
  });

  it("uses the last reply date, not the creation date", () => {
    const [topic] = parseForumTopicsHtml(
      row({ id: 13, title: "Com resposta nova" }),
    );
    expect(topic.lastActivity).toBe("2026-12-17T16:19:25Z");
    expect(topic.lastActivityLabel).toBe("1 hora atrás");
  });

  it("does not report the last poster as author of an anonymous topic", () => {
    const [topic] = parseForumTopicsHtml(
      row({ id: 14, title: "Tópico anônimo", author: false }),
    );
    expect(topic.author).toBeUndefined();
    expect(topic.authorUrl).toBeUndefined();
  });

  it("does not read dates from outside the topic row", () => {
    const [topic] = parseForumTopicsHtml(
      `${row({ id: 15, title: "Último da lista" })}<time datetime='2027-01-01T00:00:00Z'>depois</time>`,
    );
    expect(topic.lastActivity).toBe("2026-12-17T16:19:25Z");
  });
});

function row(options: {
  id: number;
  title: string;
  unread?: boolean;
  author?: boolean;
  replies?: string;
}): string {
  const url = `https://comunidade.auvp.com.br/topic/${options.id}-slug/`;
  const icon = options.unread
    ? `<a href='${url}?do=getNewComment'><span><i class='fa fa-circle'></i></span></a>`
    : "";
  const author =
    options.author === false
      ? "Anônimo"
      : "<a href='https://comunidade.auvp.com.br/profile/1-rodrigo/'>Rodrigo</a>";

  return `
<li class='ipsDataItem'>
  ${icon}
  <h4><a href='${url}'><span>${options.title}</span></a></h4>
  ${author} <time datetime='2026-12-17T14:32:28Z'>3 horas atrás</time>
  <ul><li><span>${options.replies ?? "2 respostas"}</span></li><li>30 visualizações</li></ul>
  <ul>
    <li><a href='https://comunidade.auvp.com.br/profile/2-lucas/'>Lucas</a></li>
    <li><a href='${url}?do=getLastComment'><time datetime='2026-12-17T16:19:25Z'>1 hora atrás</time></a></li>
  </ul>
</li>`;
}
