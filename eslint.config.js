import { defineConfig } from "eslint/config";
import js from "@eslint/js";
import eslintConfigPrettier from "eslint-config-prettier";
import tseslint from "typescript-eslint";

export default defineConfig([
  { ignores: ["dist/**"] },
  {
    files: ["src/**/*.{js,ts}", "tests/**/*.{js,ts}"],
    extends: [
      js.configs.recommended,
      tseslint.configs.strictTypeChecked,
      eslintConfigPrettier
    ],
    languageOptions: {
      parserOptions: {
        projectService: true
      }
    },
    rules: {
      eqeqeq: "error"
    }
  }
]);
