import { defineConfig } from "@playwright/test";
export default defineConfig({
  webServer: {
    command: "npm run start -- -H 127.0.0.1 -p 3086",
    url: "http://127.0.0.1:3086",
    timeout: 45000,
  },
  outputDir: ".test-output/results",
});
