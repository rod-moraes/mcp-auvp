import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { listAuvpTools } from "../src/mcp/registry.js";
import { MCP_PACKAGE_VERSION } from "../src/core/project.js";
import { renderToolsDoc } from "../scripts/tools-doc.js";

const read = (path: string) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");

it("docs/TOOLS.md está em dia (rode npm run docs:tools)", () => {
  expect(read("docs/TOOLS.md")).toBe(renderToolsDoc());
});

it("a versão do servidor é a do pacote", () => {
  expect(JSON.parse(read("package.json")).version).toBe(MCP_PACKAGE_VERSION);
});

it("o guia de migração só aponta para tools que existem", () => {
  const names = new Set(listAuvpTools().map((tool) => tool.name));
  const rows = read("CHANGELOG.md").split("\n").filter((line) => line.startsWith("| `auvp_"));
  expect(rows.length).toBeGreaterThan(50);
  for (const row of rows) {
    const target = row.split("|")[2] ?? "";
    for (const [, name] of target.matchAll(/`(auvp_[a-z_]+)`/g)) {
      expect(names.has(name!), `${name} em: ${row}`).toBe(true);
    }
  }
});
