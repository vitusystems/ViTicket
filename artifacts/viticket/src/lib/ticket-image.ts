import QRCode from 'qrcode';
import type { Order, Ticket } from '@workspace/api-client-react';
import { eventDate, eventTime } from './viticket';
import { ugDate, ugTime } from './travel';

const WIDTH = 900;
const HEIGHT = 450;
const COLORS = {
  background: '#06130b',
  surface: '#0a1f13',
  border: '#28573a',
  line: '#36513d',
  green: '#22d76b',
  white: '#f5f9f6',
  muted: '#a5b9aa',
};

function safeName(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'viticket';
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, radius);
}

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines: number,
) {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(candidate).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  const visibleLines = lines.slice(0, maxLines);
  if (lines.length > maxLines && visibleLines.length) {
    let lastLine = visibleLines[visibleLines.length - 1];
    while (lastLine.length > 1 && ctx.measureText(`${lastLine}…`).width > maxWidth) {
      lastLine = lastLine.slice(0, -1);
    }
    visibleLines[visibleLines.length - 1] = `${lastLine}…`;
  }
  visibleLines.forEach((value, index) => ctx.fillText(value, x, y + index * lineHeight));
}

function loadEventImage(source: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!source) return resolve(null);
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = new URL(source, window.location.href).href;
  });
}

export async function downloadTicketImage(ticket: Ticket, order: Order) {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH * 2;
  canvas.height = HEIGHT * 2;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Ticket image is unavailable in this browser.');
  ctx.scale(2, 2);

  ctx.fillStyle = COLORS.background;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.fillStyle = COLORS.surface;
  roundRect(ctx, 14, 12, 872, 426, 14);
  ctx.fill();
  ctx.strokeStyle = COLORS.border;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const splitX = 680;
  ctx.save();
  ctx.setLineDash([6, 6]);
  ctx.strokeStyle = '#65816b';
  ctx.beginPath();
  ctx.moveTo(splitX, 20);
  ctx.lineTo(splitX, 430);
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = COLORS.green;
  ctx.font = '700 20px "DM Sans", Arial, sans-serif';
  ctx.fillText('ViTicket', 38, 52);
  ctx.fillStyle = COLORS.muted;
  ctx.font = '500 10px "DM Sans", Arial, sans-serif';
  ctx.fillText('BOOK  ·  PAY  ·  ATTEND', 112, 51);
  ctx.fillStyle = COLORS.green;
  ctx.font = '700 10px "DM Sans", Arial, sans-serif';
  roundRect(ctx, 557, 31, 98, 27, 14);
  ctx.strokeStyle = COLORS.green;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillText('ONLINE TICKET', 606, 48);
  ctx.textAlign = 'left';

  const image = await loadEventImage(order.eventImage);
  ctx.fillStyle = '#14261a';
  roundRect(ctx, 38, 84, 128, 226, 8);
  ctx.fill();
  if (image) {
    ctx.save();
    roundRect(ctx, 38, 84, 128, 226, 8);
    ctx.clip();
    const scale = Math.max(128 / image.naturalWidth, 226 / image.naturalHeight);
    const imageWidth = image.naturalWidth * scale;
    const imageHeight = image.naturalHeight * scale;
    ctx.drawImage(image, 38 + (128 - imageWidth) / 2, 84 + (226 - imageHeight) / 2, imageWidth, imageHeight);
    ctx.restore();
  } else {
    ctx.fillStyle = '#1e3a24';
    ctx.font = '700 11px "DM Sans", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('EVENT PASS', 102, 202);
    ctx.textAlign = 'left';
  }
  ctx.strokeStyle = '#496f50';
  ctx.lineWidth = 1;
  roundRect(ctx, 38, 84, 128, 226, 8);
  ctx.stroke();

  const infoX = 190;
  const infoWidth = 465;
  ctx.fillStyle = COLORS.green;
  ctx.font = '700 11px "DM Sans", Arial, sans-serif';
  ctx.fillText(ticket.travel || order.travel ? 'TRAVEL PASS' : 'EVENT', infoX, 94);
  ctx.fillStyle = COLORS.white;
  ctx.font = '700 26px "DM Sans", Arial, sans-serif';
  drawWrappedText(ctx, ticket.eventTitle, infoX, 128, infoWidth, 31, 2);

  const travel = ticket.travel ?? order.travel;
  const dateLabel = travel
    ? `${ugDate(ticket.eventDate, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })} · ${ugTime(ticket.eventDate)}`
    : `${eventDate(ticket.eventDate, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })} · ${eventTime(ticket.eventDate)}`;
  const venueLabel = travel ? `${travel.origin} → ${travel.destination}` : ticket.venue;
  ctx.fillStyle = COLORS.green;
  ctx.font = '700 9px "DM Sans", Arial, sans-serif';
  ctx.fillText(travel ? 'DEPARTURE' : 'DATE & TIME', infoX, 191);
  ctx.fillStyle = COLORS.white;
  ctx.font = '500 13px "DM Sans", Arial, sans-serif';
  drawWrappedText(ctx, dateLabel, infoX, 210, infoWidth, 17, 1);
  ctx.fillStyle = COLORS.green;
  ctx.font = '700 9px "DM Sans", Arial, sans-serif';
  ctx.fillText(travel ? 'ROUTE' : 'VENUE', infoX, 242);
  ctx.fillStyle = COLORS.white;
  ctx.font = '500 13px "DM Sans", Arial, sans-serif';
  drawWrappedText(ctx, venueLabel, infoX, 261, infoWidth, 17, 2);

  ctx.strokeStyle = COLORS.line;
  ctx.beginPath();
  ctx.moveTo(38, 328);
  ctx.lineTo(655, 328);
  ctx.stroke();
  const fields = [
    { x: 40, label: 'ATTENDEE', value: ticket.attendeeName, width: 190 },
    { x: 265, label: 'TICKET TYPE', value: ticket.tier, width: 150 },
    ...(ticket.seat && ticket.seat !== 'General admission' ? [{ x: 445, label: 'SEAT / ZONE', value: ticket.seat, width: 190 }] : []),
  ];
  fields.forEach(({ x, label, value, width }) => {
    ctx.fillStyle = COLORS.green;
    ctx.font = '700 9px "DM Sans", Arial, sans-serif';
    ctx.fillText(label, x, 350);
    ctx.fillStyle = COLORS.white;
    ctx.font = '700 14px "DM Sans", Arial, sans-serif';
    drawWrappedText(ctx, value, x, 373, width, 18, 1);
  });
  ctx.fillStyle = COLORS.muted;
  ctx.font = '500 9px "DM Sans", Arial, sans-serif';
  ctx.fillText(travel ? 'Show this pass when boarding' : 'Present this ticket at the entrance', 40, 414);

  ctx.fillStyle = COLORS.green;
  ctx.font = '700 18px "DM Sans", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('ViTicket', 783, 60);
  ctx.fillStyle = '#fff';
  roundRect(ctx, 716, 77, 134, 134, 5);
  ctx.fill();
  const qr = await QRCode.toDataURL(ticket.code, {
    errorCorrectionLevel: 'H',
    margin: 2,
    width: 900,
    color: { dark: '#0b1410', light: '#ffffff' },
  });
  const qrImage = new Image();
  qrImage.src = qr;
  await new Promise<void>((resolve, reject) => {
    qrImage.onload = () => resolve();
    qrImage.onerror = () => reject(new Error('Could not create the ticket QR code.'));
  });
  ctx.drawImage(qrImage, 724, 85, 118, 118);
  ctx.fillStyle = COLORS.muted;
  ctx.font = '500 10px "DM Sans", Arial, sans-serif';
  ctx.fillText('TICKET NO.', 783, 238);
  ctx.fillStyle = COLORS.white;
  ctx.font = '700 14px "IBM Plex Mono", monospace';
  ctx.fillText(ticket.code, 783, 262);
  ctx.fillStyle = ticket.settlementStatus === 'refunded' ? '#56675b' : '#15924c';
  roundRect(ctx, 722, 286, 122, 34, 18);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = '700 11px "DM Sans", Arial, sans-serif';
  const status = ticket.settlementStatus === 'refunded'
    ? 'REFUNDED'
    : ticket.checkedIn
      ? (travel ? 'BOARDED' : 'USED')
      : 'VALID TICKET';
  ctx.fillText(status, 783, 307);
  ctx.fillStyle = COLORS.muted;
  ctx.font = '500 9px "DM Sans", Arial, sans-serif';
  ctx.fillText('One scan per ticket', 783, 352);
  ctx.textAlign = 'left';

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Could not create the ticket image.');
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `viticket-${safeName(ticket.eventTitle)}-${safeName(ticket.code)}.png`;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
