import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Os testes nunca podem ler a sessão real do usuário em ~/.auvp-financas.
    setupFiles: ["./test/setup-home.ts"],
    exclude: [...configDefaults.exclude, ".claude/**"],
  },
});
