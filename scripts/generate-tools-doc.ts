/** Gera docs/TOOLS.md a partir das definições; um teste confere se está em dia. */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { renderToolsDoc } from "./tools-doc.js";

writeFileSync(fileURLToPath(new URL("../docs/TOOLS.md", import.meta.url)), renderToolsDoc());
