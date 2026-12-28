import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const home = mkdtempSync(join(tmpdir(), "auvp-test-home-"));
process.env.HOME = home;
process.env.USERPROFILE = home;
for (const key of Object.keys(process.env)) {
  if (/^(AUVP|ANALITICA|COMUNIDADE)_/.test(key)) delete process.env[key];
}
// Nenhum teste abre o navegador de quem está rodando a suíte.
process.env.AUVP_DASHBOARD_OPEN = "0";
