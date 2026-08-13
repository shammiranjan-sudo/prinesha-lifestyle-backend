import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import prettierConfig from "eslint-config-prettier/flat";

// Imported directly as a flat config array (rather than via
// `FlatCompat.extends`) — `eslint-config-next` ships native flat config,
// and routing it through the legacy `FlatCompat` shim triggers a known
// upstream bug ("Converting circular structure to JSON" during schema
// validation, caused by a plugin with a self-referential `configs` object).
const eslintConfig = [
  ...nextCoreWebVitals,
  {
    rules: {
      ...prettierConfig.rules,
    },
  },
  {
    // Scoped to ts/tsx — the `@typescript-eslint` plugin is only registered
    // (by the `next/typescript` block above) for these files. An unscoped
    // rules block would also apply to .mjs config files, where the plugin
    // isn't available, and ESLint's flat config throws on the mismatch.
    files: ["**/*.ts", "**/*.tsx"],
    rules: {
      // Enterprise-grade strictness: unused vars/imports are build-breaking,
      // not warnings, to keep the codebase clean as the team scales.
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/consistent-type-imports": "error",
      "no-console": ["warn", { allow: ["warn", "error"] }],
    },
  },
  {
    ignores: [".next/**", "node_modules/**", "prisma/generated/**"],
  },
];

export default eslintConfig;
