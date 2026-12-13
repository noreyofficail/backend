/** Maps DATABASE_SSL (disable | require | prefer) to the postgres.js `ssl` option. */
export function dbSsl(value = process.env.DATABASE_SSL): false | "require" | "prefer" {
  return value === "require" || value === "prefer" ? value : false;
}
