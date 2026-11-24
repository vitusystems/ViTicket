import { Platform } from "react-native";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import QRCode from "qrcode";
import type { Ticket } from "@workspace/api-client-react";
import { formatDate, formatTime, imageUrl } from "@/lib/format";
import colors from "@/constants/colors";

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;",
  })[character] ?? character);
}

export async function shareTicketPdf(ticket: Ticket, eventImage?: string): Promise<void> {
  const palette = colors.dark;
  const qr = await QRCode.toString(ticket.code, {
    type: "svg",
    width: 210,
    margin: 2,
    color: { dark: palette.ticketQrInk, light: palette.ticketQrSurface },
  });
  const safeEventImage = eventImage ? escapeHtml(imageUrl(eventImage) ?? "") : "";
  const html = `<!doctype html>
  <html><head><meta charset="utf-8"><style>
    * { box-sizing: border-box } @page { size: A4 landscape; margin: 12mm; }
    body { margin: 0; padding: 0; font-family: Arial, sans-serif; color: #eff7f1; background: #06130b; }
    .ticket { width: 100%; min-height: 175mm; display: grid; grid-template-columns: 1fr 78mm; border: 1px solid #28573a; background: #0a1f13; }
    .main { display: grid; grid-template-columns: 48mm 1fr; padding: 8mm; gap: 7mm; }
    .art { width: 48mm; height: 72mm; object-fit: cover; align-self: center; background: #14261a; }
    .info { display: flex; flex-direction: column; }
    .brand { color: #26d76c; font-weight: 800; font-size: 18px; }.tag { color: #9bb39f; font-size: 9px; margin-left: 10px; }
    .eyebrow, .label { display:block; color: #27d66b; font-size: 9px; font-weight: 800; letter-spacing: .12em; margin-top: 13px; }
    h1 { font-size: 25px; line-height: 1.1; margin: 6px 0 0; color: #f5f9f6; }
    .value { color: #eff7f1; font-size: 13px; margin-top: 4px; }
    .person { display:flex; gap: 24px; border-top: 1px solid #294332; padding-top: 12px; margin-top: auto; }
    .stub { display:flex; flex-direction:column; align-items:center; justify-content:center; gap: 7px; border-left: 1px dashed #65816b; padding: 12px; text-align:center; }
    .qr { width: 55mm; height:55mm; display:grid; place-items:center; background:#fff; padding:2mm; }.qr svg { width:100%; height:100%; }
    .code { font-family: monospace; letter-spacing: .06em; font-size: 12px; overflow-wrap:anywhere; }
    .valid { color:white; background:#15924c; padding:7px 18px; border-radius:20px; font-weight:800; font-size:12px; }
    .muted { color: ${palette.pdfMuted}; font-size: 10px; }
  </style></head><body><main class="ticket">
    <section class="main">${safeEventImage ? `<img class="art" src="${safeEventImage}" />` : `<div class="art"></div>`}
      <div class="info"><div><span class="brand">ViTicket</span><span class="tag">BOOK · PAY · ATTEND</span></div>
        <span class="eyebrow">EVENT</span><h1>${escapeHtml(ticket.eventTitle)}</h1>
        <span class="label">DATE & TIME</span><div class="value">${escapeHtml(formatDate(ticket.eventDate))} · ${escapeHtml(formatTime(ticket.eventDate))}</div>
        <span class="label">${ticket.travel ? "ROUTE" : "VENUE"}</span><div class="value">${escapeHtml(ticket.travel ? `${ticket.travel.origin} → ${ticket.travel.destination}` : ticket.venue)}</div>
        <div class="person"><div><span class="label">ATTENDEE</span><div class="value">${escapeHtml(ticket.attendeeName)}</div></div>
        <div><span class="label">TICKET TYPE</span><div class="value">${escapeHtml(ticket.tier)}</div></div>
        ${ticket.seat && ticket.seat !== "General admission" ? `<div><span class="label">SEAT</span><div class="value">${escapeHtml(ticket.seat)}</div></div>` : ""}</div>
      </div>
    </section>
    <aside class="stub"><span class="brand">ViTicket</span><div class="qr">${qr}</div><span class="muted">TICKET NO.</span><strong class="code">${escapeHtml(ticket.code)}</strong><span class="valid">${ticket.checkedIn ? (ticket.travel ? "BOARDED" : "USED") : "VALID TICKET"}</span><span class="muted">Present at the entrance</span></aside>
  </main></body></html>`;

  if (Platform.OS === "web") {
    await Print.printAsync({ html });
    return;
  }

  const file = await Print.printToFileAsync({ html });
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(file.uri, {
      mimeType: "application/pdf",
      UTI: "com.adobe.pdf",
      dialogTitle: `ViTicket · ${ticket.eventTitle}`,
    });
    return;
  }
  await Print.printAsync({ html });
}
