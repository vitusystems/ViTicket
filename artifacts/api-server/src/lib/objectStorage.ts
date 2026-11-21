import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { Storage, type File } from "@google-cloud/storage";
import { fail } from "./ticketing";

const SIDECAR = "http://127.0.0.1:1106";
const storage = new Storage({
  credentials: {
    audience: "replit",
    subject_token_type: "access_token",
    token_url: `${SIDECAR}/token`,
    type: "external_account",
    credential_source: {
      url: `${SIDECAR}/credential`,
      format: { type: "json", subject_token_field_name: "access_token" },
    },
    universe_domain: "googleapis.com",
  },
  projectId: "",
});

function privateDir() {
  const value = process.env.PRIVATE_OBJECT_DIR;
  if (!value) fail(503, "Private document storage is not configured.");
  return value.replace(/\/+$/, "");
}

function splitBucketPath(path: string) {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  const [bucket, ...parts] = normalized.slice(1).split("/");
  if (!bucket || !parts.length) fail(500, "Private document storage path is invalid.");
  return { bucket, key: parts.join("/") };
}

export async function createPrivateUploadUrl(folder: "organizer-kyc" | "event-flyers" = "organizer-kyc") {
  const dir = privateDir();
  const name = `${folder}/${randomUUID()}`;
  const fullPath = `${dir}/${name}`;
  const { bucket, key } = splitBucketPath(fullPath);
  const response = await fetch(`${SIDECAR}/object-storage/signed-object-url`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      bucket_name: bucket,
      object_name: key,
      method: "PUT",
      expires_at: new Date(Date.now() + 15 * 60_000).toISOString(),
    }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error("Could not create a private upload URL.");
  const data = await response.json() as { url?: string; signed_url?: string };
  const uploadURL = data.url ?? data.signed_url;
  if (!uploadURL) throw new Error("Private upload URL was not returned.");
  return { uploadURL, objectPath: `/objects/${name}` };
}

export async function privateFile(objectPath: string): Promise<File> {
  if (!objectPath.startsWith("/objects/organizer-kyc/")) fail(404, "Private document not found.");
  const relative = objectPath.slice("/objects/".length);
  const { bucket, key } = splitBucketPath(`${privateDir()}/${relative}`);
  const file = storage.bucket(bucket).file(key);
  const [exists] = await file.exists();
  if (!exists) fail(404, "Private document not found.");
  return file;
}

export async function eventFlyerFile(objectPath: string): Promise<File> {
  if (!/^\/objects\/event-flyers\/[0-9a-f-]{36}$/i.test(objectPath)) fail(404, "Event image not found.");
  const relative = objectPath.slice("/objects/".length);
  const { bucket, key } = splitBucketPath(`${privateDir()}/${relative}`);
  const file = storage.bucket(bucket).file(key);
  const [exists] = await file.exists();
  if (!exists) fail(404, "Event image not found.");
  return file;
}

export async function deletePrivateObject(objectPath: string): Promise<void> {
  if (!/^\/objects\/(?:organizer-kyc|event-flyers)\/[0-9a-f-]{36}$/i.test(objectPath)) return;
  const relative = objectPath.slice("/objects/".length);
  const { bucket, key } = splitBucketPath(`${privateDir()}/${relative}`);
  await storage.bucket(bucket).file(key).delete({ ignoreNotFound: true });
}

export async function streamPrivateFile(file: File) {
  const [metadata] = await file.getMetadata();
  return {
    stream: Readable.toWeb(file.createReadStream()) as ReadableStream,
    contentType: typeof metadata.contentType === "string" ? metadata.contentType : "application/octet-stream",
    size: typeof metadata.size === "string" ? Number(metadata.size) : undefined,
  };
}
