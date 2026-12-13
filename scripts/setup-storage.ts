/**
 * Creates the photo bucket (if missing) and makes its objects publicly readable, so the website
 * can show uploaded photos straight from storage. Works with any S3-compatible service: the local
 * RustFS container or AletCloud object storage.
 *   npm run storage:setup
 *
 * No CORS rule is needed: the admin uploads through the API, never straight to the bucket.
 */
import "../src/config/load-dotenv";
import { CreateBucketCommand, HeadBucketCommand, PutBucketPolicyCommand, S3Client } from "@aws-sdk/client-s3";
import { applyS3Aliases } from "../src/config/s3-aliases";

async function main() {
  applyS3Aliases();
  const bucket = process.env.S3_BUCKET;
  if (!bucket) throw new Error("S3_BUCKET is not set");
  const s3 = new S3Client({
    endpoint: process.env.S3_ENDPOINT,
    region: process.env.S3_REGION ?? "us-east-1",
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE !== "false",
    credentials: { accessKeyId: process.env.S3_ACCESS_KEY_ID!, secretAccessKey: process.env.S3_SECRET_ACCESS_KEY! },
  });

  try {
    await s3.send(new HeadBucketCommand({ Bucket: bucket }));
    console.log(`• bucket ${bucket} exists`);
  } catch {
    await s3.send(new CreateBucketCommand({ Bucket: bucket }));
    console.log(`✓ created bucket ${bucket}`);
  }

  // Public read for objects only (no listing, no writes). Some providers only offer this as a
  // switch in their console and refuse bucket policies from a key scoped to one bucket.
  try {
    await s3.send(
      new PutBucketPolicyCommand({
        Bucket: bucket,
        Policy: JSON.stringify({
          Version: "2012-10-17",
          Statement: [{ Effect: "Allow", Principal: "*", Action: ["s3:GetObject"], Resource: [`arn:aws:s3:::${bucket}/*`] }],
        }),
      }),
    );
    console.log("✓ public-read policy applied");
  } catch (err) {
    console.warn("! could not apply the public-read policy; turn on public read in the storage console", err);
  }
}

main().catch((err) => {
  console.error("✗ storage setup failed", err);
  process.exit(1);
});
