import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Every database call returns a Promise (MySQL). A forgotten `await` would let a request carry on
  // before its write happened, or swallow its error: make that a lint error.
  {
    files: ["src/**/*.{ts,tsx}", "scripts/**/*.ts", "tests/**/*.ts"],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      "@typescript-eslint/no-floating-promises": "error",
      // Async handlers on JSX props (onClick={async () => …}, form actions) are fine.
      "@typescript-eslint/no-misused-promises": ["error", { checksVoidReturn: { attributes: false } }],
    },
  },
  // The /api/v1 contract is shared with the mobile apps as plain files: zod and each other only.
  {
    files: ["src/lib/api/v1/contract/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@/*", "../*", "server-only", "next", "next/*", "node:*", "react", "drizzle-orm*"],
              message: "Contract files are copied into the mobile apps: import only zod and other contract files.",
            },
          ],
        },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Scratch scripts, test output and generated reports.
    ".tmp/**",
    "test-results/**",
    "playwright-report/**",
    // The Expo apps have their own lint and type checks (mobile/package.json).
    "mobile/**",
  ]),
]);

export default eslintConfig;
