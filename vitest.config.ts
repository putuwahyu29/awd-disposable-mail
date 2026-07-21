import { defineWorkersConfig } from "@cloudflare/vitest-pool-workers/config";

export default defineWorkersConfig({
  test: {
    include: ["tests/integration/**/*.test.ts", "tests/integration/**/*.spec.ts"],
    globals: true,
    typecheck: {
      tsconfig: "./tsconfig.test.json",
    },
    poolOptions: {
      workers: {
        miniflare: {
          compatibilityFlags: ["nodejs_compat"],
        },
        wrangler: {
          configPath: "./wrangler.toml",
        },
      },
    },
  },
});
