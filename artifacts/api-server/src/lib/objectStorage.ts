import { createHash, createHmac, randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { fail } from "./ticketing";

// Private uploads are stored in a Wasabi (S3 compatible) bucket.
function config() {
  const accessKey = process.env.WASABI_ACCESS_KEY;
  const secretKey = process.env.WASABI_SECRET_KEY;
  const bucket = process.env.WASABI_BUCKET;
  const region = process.env.WASABI_REGION;
  if (!accessKey || !secretKey || !bucket || !region) {
    fail(503, "Private document storage is not configured.");
  }
  return { accessKey: accessKey!, secretKey: secretKey!, bucket: bucket!, region: region! };
}

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");
const hmac = (key: string | Buffer, value: string) => createHmac("sha256", key).update(value).digest();
const encode = (value: string) =>
  encodeURIComponent(value).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

// AWS Signature Version 4, query string form.
export function signUrl(
  method: string,
  host: string,
  path: string,
  accessKey: string,
  secretKey: string,
  region: string,
  expires: number,
  now = new Date(),
) {
  const stamp = now.toISOString().replace(/[-:]|\.\d{3}/g, "");
  const date = stamp.slice(0, 8);
  const scope = `${date}/${region}/s3/aws4_request`;
  const query = [
    ["X-Amz-Algorithm", "AWS4-HMAC-SHA256"],
    ["X-Amz-Credential", `${accessKey}/${scope}`],
    ["X-Amz-Date", stamp],
    ["X-Amz-Expires", String(expires)],
    ["X-Amz-SignedHeaders", "host"],
  ]
    .map(([k, v]) => `${encode(k)}=${encode(v)}`)
    .join("&");
  const request = [method, path, query, `host:${host}`, "", "host", "UNSIGNED-PAYLOAD"].join("\n");
  const toSign = ["AWS4-HMAC-SHA256", stamp, scope, sha256(request)].join("\n");
  const key = hmac(hmac(hmac(hmac(`AWS4${secretKey}`, date), region), "s3"), "aws4_request");
  const signature = createHmac("sha256", key).update(toSign).digest("hex");
  return `https://${host}${path}?${query}&X-Amz-Signature=${signature}`;
}

function objectUrl(method: string, key: string, expires = 900) {
  const { accessKey, secretKey, bucket, region } = config();
  const path = `/${bucket}/${key.split("/").map(encode).join("/")}`;
  return signUrl(method, `s3.${region}.wasabisys.com`, path, accessKey, secretKey, region, expires);
}

async function request(method: string, key: string, headers?: Record<string, string>) {
  return fetch(objectUrl(method, key), { method, headers, signal: AbortSignal.timeout(60_000) });
}

export class StoredFile {
  constructor(private readonly key: string) {}

  async exists(): Promise<[boolean]> {
    const response = await request("HEAD", this.key);
    if (response.status === 404) return [false];
    if (!response.ok) throw new Error(`Storage check failed (${response.status}).`);
    return [true];
  }

  async getMetadata(): Promise<[{ contentType?: string; size?: string }]> {
    const response = await request("HEAD", this.key);
    if (!response.ok) throw new Error(`Storage check failed (${response.status}).`);
    return [{
      contentType: response.headers.get("content-type") ?? undefined,
      size: response.headers.get("content-length") ?? undefined,
    }];
  }

  createReadStream(options: { start?: number; end?: number } = {}): Readable {
    const key = this.key;
    const ranged = options.start !== undefined || options.end !== undefined;
    return Readable.from(
      (async function* () {
        const response = await request(
          "GET",
          key,
          ranged ? { Range: `bytes=${options.start ?? 0}-${options.end ?? ""}` } : undefined,
        );
        if (!response.ok || !response.body) throw new Error(`Storage download failed (${response.status}).`);
        for await (const chunk of response.body) yield Buffer.from(chunk);
      })(),
      { objectMode: false },
    );
  }

  async download(options: { start?: number; end?: number } = {}): Promise<[Buffer]> {
    const chunks: Buffer[] = [];
    for await (const chunk of this.createReadStream(options)) chunks.push(chunk as Buffer);
    return [Buffer.concat(chunks)];
  }

  async delete(_options?: { ignoreNotFound?: boolean }): Promise<void> {
    const response = await request("DELETE", this.key);
    if (!response.ok && response.status !== 404) {
      throw new Error(`Storage delete failed (${response.status}).`);
    }
  }
}

export async function createPrivateUploadUrl(folder: "organizer-kyc" | "event-flyers" = "organizer-kyc") {
  const name = `${folder}/${randomUUID()}`;
  return { uploadURL: objectUrl("PUT", name), objectPath: `/objects/${name}` };
}

export async function privateFile(objectPath: string): Promise<StoredFile> {
  if (!objectPath.startsWith("/objects/organizer-kyc/") || objectPath.includes("..")) {
    fail(404, "Private document not found.");
  }
  const file = new StoredFile(objectPath.slice("/objects/".length));
  const [exists] = await file.exists();
  if (!exists) fail(404, "Private document not found.");
  return file;
}

export async function eventFlyerFile(objectPath: string): Promise<StoredFile> {
  if (!/^\/objects\/event-flyers\/[0-9a-f-]{36}$/i.test(objectPath)) fail(404, "Event image not found.");
  const file = new StoredFile(objectPath.slice("/objects/".length));
  const [exists] = await file.exists();
  if (!exists) fail(404, "Event image not found.");
  return file;
}

export async function deletePrivateObject(objectPath: string): Promise<void> {
  if (!/^\/objects\/(?:organizer-kyc|event-flyers)\/[0-9a-f-]{36}$/i.test(objectPath)) return;
  await new StoredFile(objectPath.slice("/objects/".length)).delete();
}

export async function streamPrivateFile(file: StoredFile) {
  const [metadata] = await file.getMetadata();
  return {
    stream: Readable.toWeb(file.createReadStream()) as ReadableStream,
    contentType: metadata.contentType ?? "application/octet-stream",
    size: metadata.size !== undefined ? Number(metadata.size) : undefined,
  };
}
