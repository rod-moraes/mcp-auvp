import { listAuvpTools } from "../src/mcp/registry.js";

const SECTIONS: ReadonlyArray<[prefix: string, title: string]> = [
  ["auvp_financas_", "Finanças"],
  ["auvp_analitica_", "Analítica"],
  ["auvp_carteira_", "Carteira (Diagrama do Cerrado)"],
  ["auvp_comunidade_", "Comunidade"],
  ["auvp_minha_", "Minha AUVP"],
  ["auvp_dicionario_", "Dicionário do Mercado"],
  ["auvp_", "Login e painel"],
];

export function renderToolsDoc(): string {
  const pending = [...listAuvpTools()];
  const lines = [
    "# Tools",
    "",
    "Gerado por `npm run docs:tools`. Não edite à mão.",
    "",
    "- **Leitura:** não altera nada.",
    "- **Cria:** adiciona um item novo.",
    "- **Altera:** muda ou apaga algo que já existe.",
  ];
  for (const [prefix, title] of SECTIONS) {
    const tools = pending.filter((tool) => tool.name.startsWith(prefix));
    for (const tool of tools) pending.splice(pending.indexOf(tool), 1);
    lines.push("", `## ${title} (${tools.length})`, "", "| Tool | Tipo | O que faz |", "|---|---|---|");
    for (const tool of tools) {
      const kind = tool.annotations?.readOnlyHint
        ? "Leitura"
        : tool.annotations?.destructiveHint
          ? "Altera"
          : "Cria";
      lines.push(`| \`${tool.name}\` | ${kind} | ${tool.description} |`);
    }
  }
  return `${lines.join("\n")}\n`;
}
