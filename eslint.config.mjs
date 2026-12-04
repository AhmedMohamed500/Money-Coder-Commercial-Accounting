import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([".next/**", ".next-demo/**", "node_modules/**", "coverage/**", ".cache/**", ".public-trial-build-*/**", "test-artifacts/**"]),
]);
