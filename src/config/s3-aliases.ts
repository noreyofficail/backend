/**
 * AletCloud writes AWS_* variables into an app when a bucket is linked to it
 * (AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_ENDPOINT_URL_S3, S3_BUCKET; its docs also
 * mention AWS_ENDPOINT_URL and AWS_REGION).
 * Accept those as fallbacks for our S3_* names, so a linked bucket works without
 * copying credentials by hand. Explicit S3_* values always win.
 */
export function applyS3Aliases(e: NodeJS.ProcessEnv = process.env): void {
  // Only ever assign a real value: process.env turns `undefined` into the string "undefined".
  const fill = (name: string, ...values: (string | undefined)[]) => {
    if (e[name]) return;
    const v = values.find(Boolean);
    if (v) e[name] = v;
  };
  fill("S3_ENDPOINT", e.AWS_ENDPOINT_URL_S3, e.AWS_ENDPOINT_URL);
  // AletCloud's only region; the link doesn't send one.
  fill("S3_REGION", e.AWS_REGION, e.AWS_DEFAULT_REGION, e.S3_ENDPOINT?.includes("s3.aletcloud.com") ? "et-addis-1" : undefined);
  fill("S3_ACCESS_KEY_ID", e.AWS_ACCESS_KEY_ID);
  fill("S3_SECRET_ACCESS_KEY", e.AWS_SECRET_ACCESS_KEY);
  // Path-style public URL (https://endpoint/bucket) unless set explicitly.
  if (e.S3_ENDPOINT && e.S3_BUCKET) fill("S3_PUBLIC_URL", `${e.S3_ENDPOINT.replace(/\/+$/, "")}/${e.S3_BUCKET}`);
}
