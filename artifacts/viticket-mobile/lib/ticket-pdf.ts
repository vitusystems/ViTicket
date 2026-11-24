import { Platform } from "react-native";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import QRCode from "qrcode";
import type { Ticket } from "@workspace/api-client-react";
import { formatDate } from "@/lib/format";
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

export async function shareTicketPdf(ticket: Ticket): Promise<void> {
  const palette = colors.dark;
  const qr = await QRCode.toString(ticket.code, {
    type: "svg",
    width: 210,
    margin: 2,
    color: { dark: palette.ticketQrInk, light: palette.ticketQrSurface },
  });
  const html = `<!doctype html>
  <html><head><meta charset="utf-8"><style>
    * { box-sizing: border-box } body { margin: 0; padding: 34px; font-family: Arial, sans-serif; color: ${palette.pdfInk}; }
    .ticket { max-width: 640px; margin: 0 auto; border: 1px solid ${palette.pdfBorder}; padding: 28px; }
    .brand { color: ${palette.pdfAccent}; font-weight: 800; letter-spacing: .14em; text-transform: uppercase; font-size: 12px; }
    h1 { font-size: 27px; margin: 18px 0 8px; } .muted { color: ${palette.pdfMuted}; line-height: 1.55; }
    .row { margin-top: 22px; padding-top: 18px; border-top: 1px solid ${palette.pdfRule}; }
    .qr { text-align: center; margin-top: 22px; } .code { font-family: monospace; letter-spacing: .16em; margin-top: 8px; }
  </style></head><body><main class="ticket">
    <div class="brand">ViTicket · Verified admission</div>
    <h1>${escapeHtml(ticket.eventTitle)}</h1>
    <p class="muted">${escapeHtml(formatDate(ticket.eventDate))} · ${escapeHtml(ticket.venue)}</p>
    <div class="row"><strong>${escapeHtml(ticket.tier)} ticket</strong><p class="muted">${ticket.seat ? `Seat ${escapeHtml(ticket.seat)}` : "General admission"}<br>Attendee: ${escapeHtml(ticket.attendeeName)}</p></div>
    <div class="qr">${qr}<div class="code">${escapeHtml(ticket.code)}</div></div>
    <p class="muted" style="text-align:center;font-size:12px">Present this QR code at the event entrance. Keep your ticket code private.</p>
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
