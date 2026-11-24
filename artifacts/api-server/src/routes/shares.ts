import { Router, type IRouter, type Request } from "express";
import { Readable } from "node:stream";
import { getAuth } from "@clerk/express";
import { GetEventShareImageParams, GetEventSharePageParams } from "@workspace/api-zod";
import { pool } from "@workspace/db";
import { eventFlyerFile, streamPrivateFile } from "../lib/objectStorage";
import { fail, type EventData } from "../lib/ticketing";

const router: IRouter = Router();

type ShareEventRow = { id: string; owner: string; data: EventData };

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]!);
}

function requestOrigin(req: Request) {
  const host = req.get("host");
  if (!host || /[\s/\\]/.test(host)) fail(400, "Invalid share host.");
  const origin = `${req.protocol === "https" ? "https" : "http"}://${host}`;
  try {
    const parsed = new URL(origin);
    if (!["http:", "https:"].includes(parsed.protocol)) fail(400, "Invalid share host.");
    return parsed.origin;
  } catch {
    fail(400, "Invalid share host.");
  }
}

async function publicEvent(id: string, userId: string | null, allowArchived = false): Promise<ShareEventRow> {
  const result = await pool.query<ShareEventRow>(
    "SELECT e.id,e.owner,e.data FROM viticket_events e JOIN viticket_accounts a ON a.id=e.owner WHERE e.id=$1 AND e.owner IS NOT NULL",
    [id],
  );
  const event = result.rows[0];
  if (!event || (!allowArchived && event.data.archived === true) || (event.data.visibility === "hidden" && event.owner !== userId)) fail(404, "Event not found.");
  return event;
}

router.get("/share/events/:id", async (req, res): Promise<void> => {
  const { id } = GetEventSharePageParams.parse(req.params);
  const userId = getAuth(req).userId;
  const event = await publicEvent(id, userId);
  if (event.data.visibility === "hidden") {
    res.status(404).type("text/plain").send("This event is not public.");
    return;
  }

  const origin = requestOrigin(req);
  const eventUrl = `${origin}/events/${encodeURIComponent(event.id)}`;
  const imagePath = event.data.image.startsWith("/objects/event-flyers/")
    ? `/api/share/events/${encodeURIComponent(event.id)}/image`
    : event.data.image || "/images/vitickets-neon-orbit.png";
  const imageUrl = new URL(imagePath, origin).href;
  const title = `${event.data.title} · tickets on viticket`;
  const description = `${event.data.category} in ${event.data.city} at ${event.data.venue}. ${new Date(event.data.startsAt).toLocaleString("en-UG", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Kampala" })}. Find tickets on viticket.`;
  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${escapeHtml(title)}</title>
    <meta name="description" content="${escapeHtml(description)}">
    <link rel="canonical" href="${escapeHtml(eventUrl)}">
    <meta property="og:type" content="website">
    <meta property="og:site_name" content="viticket">
    <meta property="og:title" content="${escapeHtml(title)}">
    <meta property="og:description" content="${escapeHtml(description)}">
    <meta property="og:url" content="${escapeHtml(eventUrl)}">
    <meta property="og:image" content="${escapeHtml(imageUrl)}">
    <meta property="og:image:alt" content="${escapeHtml(`${event.data.title} event flyer`)}">
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="${escapeHtml(title)}">
    <meta name="twitter:description" content="${escapeHtml(description)}">
    <meta name="twitter:image" content="${escapeHtml(imageUrl)}">
    <meta http-equiv="refresh" content="1;url=${escapeHtml(eventUrl)}">
  </head>
  <body style="margin:0;background:#0b1410;color:#e7efe9;font:16px system-ui,sans-serif">
    <main style="max-width:720px;margin:8vh auto;padding:24px">
      <p style="color:#22c35d;font-weight:700;text-transform:uppercase;letter-spacing:.12em">viticket event</p>
      <h1>${escapeHtml(event.data.title)}</h1>
      <p>${escapeHtml(description)}</p>
      <a style="color:#22c35d" href="${escapeHtml(eventUrl)}">View event and tickets</a>
    </main>
    <script>window.setTimeout(() => window.location.replace(${JSON.stringify(eventUrl)}), 100);</script>
  </body>
</html>`;
  res.setHeader("Cache-Control", "public, max-age=60, stale-while-revalidate=300");
  res.type("html").send(html);
});

router.get("/share/events/:id/image", async (req, res): Promise<void> => {
  const { id } = GetEventShareImageParams.parse(req.params);
  const event = await publicEvent(id, getAuth(req).userId, true);
  if (!event.data.image.startsWith("/objects/event-flyers/")) {
    res.redirect(302, event.data.image || "/images/vitickets-neon-orbit.png");
    return;
  }
  const file = await eventFlyerFile(event.data.image);
  const asset = await streamPrivateFile(file);
  if (!["image/jpeg", "image/png", "image/webp"].includes(asset.contentType) || (asset.size ?? 0) > 10 * 1024 * 1024) {
    fail(404, "Event image not found.");
  }
  res.setHeader("Content-Type", asset.contentType);
  res.setHeader("Content-Length", String(asset.size));
  res.setHeader("Cache-Control", "public, max-age=86400, stale-while-revalidate=604800");
  res.status(200);
  Readable.fromWeb(asset.stream).pipe(res);
});

export default router;
