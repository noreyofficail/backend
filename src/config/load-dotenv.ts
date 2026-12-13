/**
 * Loads `.env` for local development and scripts. In production the variables come from the
 * container environment and no `.env` file exists, so this is a no-op there.
 */
if (process.env.NODE_ENV !== "production") {
  try {
    process.loadEnvFile(".env");
  } catch {
    // No .env file: rely on the real environment.
  }
}
