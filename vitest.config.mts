import { defineConfig } from "vitest/config";

// Unit tests run without a database. The API tests (src/tests/api.test.ts) need the docker compose
// services: a separate database (norey_test, created and migrated by the test setup) and the bucket.
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://norey:norey@127.0.0.1:5436/norey_test";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
    globalSetup: ["src/tests/global-setup.ts"],
    fileParallelism: false,
    env: {
      NODE_ENV: "test",
      LOG_LEVEL: "error",
      DATABASE_URL: TEST_DATABASE_URL,
      WEB_URL: "http://127.0.0.1:3300",
      S3_ENDPOINT: "http://127.0.0.1:9030",
      S3_REGION: "us-east-1",
      S3_BUCKET: "norey-test",
      S3_ACCESS_KEY_ID: "norey",
      S3_SECRET_ACCESS_KEY: "norey-dev-secret",
      S3_PUBLIC_URL: "http://127.0.0.1:9030/norey-test",
      WEB_PROXY_SECRET: "test-proxy-secret-test-proxy-secret",
      ADMIN_URL: "http://127.0.0.1:3400",
      WEB_REVALIDATE_URL: "",
      SEED_ADMIN_EMAIL: "",
      // keep the developer's own .env (and its mail settings) out of the tests
      SMTP_HOST: "",
      TELEGRAM_BOT_TOKEN: "",
    },
  },
});
