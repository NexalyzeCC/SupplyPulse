import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // Same "@/…" alias as tsconfig.json, so tests can import UI modules.
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.{js,ts}"],
    env: {
      // Placeholders so modules that build a Supabase client at load time
      // (lib/auth.js) can be required. Unit tests never hit the network.
      SUPABASE_URL: process.env.SUPABASE_URL ?? "https://placeholder.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY ?? "placeholder-service-role-key",
      // Handlers call the hit_rate_limit RPC; unit tests have no database.
      RATE_LIMIT_DISABLED: "1",
      // lib/stripe-client.js constructs Stripe at load; tests never call it.
      STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY ?? "unit-test-no-key",
    },
  },
});
