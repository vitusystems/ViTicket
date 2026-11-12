import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import type { Order, Ticket } from '@workspace/api-client-react';
import { eventDate, eventTime, ugx } from './viticket';

function safeName(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'viticket';
}

export async function downloadTicketPdf(ticket: Ticket, order: Order) {
  const qr = await QRCode.toDataURL(ticket.code, {
    errorCorrectionLevel: 'M',
    margin: 1,
    width: 720,
    color: { dark: '#0B1410', light: '#FFFFFF' },
  });

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [105, 148] });
  const width = 105;
  const height = 148;
  pdf.setFillColor(11, 20, 16);
  pdf.rect(0, 0, width, height, 'F');
  pdf.setFillColor(19, 38, 26);
  pdf.roundedRect(6, 6, width - 12, height - 12, 4, 4, 'F');
  pdf.setDrawColor(40, 83, 51);
  pdf.setLineWidth(0.5);
  pdf.roundedRect(6, 6, width - 12, height - 12, 4, 4, 'S');

  pdf.setTextColor(48, 215, 105);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9);
  pdf.text('VITICKET  /  ADMISSION PASS', 12, 17);
  pdf.setTextColor(238, 246, 240);
  pdf.setFontSize(18);
  const titleLines = pdf.splitTextToSize(ticket.eventTitle, 79) as string[];
  pdf.text(titleLines.slice(0, 2), 12, 28);

  const detailsTop = titleLines.length > 1 ? 43 : 36;
  pdf.setTextColor(154, 181, 161);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8);
  pdf.text(`${eventDate(ticket.eventDate, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}  ·  ${eventTime(ticket.eventDate)}`, 12, detailsTop);
  pdf.text(ticket.venue, 12, detailsTop + 6, { maxWidth: 78 });

  pdf.setDrawColor(55, 81, 61);
  pdf.setLineDashPattern([1.2, 1.2], 0);
  pdf.line(12, 58, 93, 58);
  pdf.setLineDashPattern([], 0);

  pdf.setTextColor(133, 163, 143);
  pdf.setFontSize(7);
  pdf.text('ADMIT', 12, 67);
  pdf.text(ticket.seat && ticket.seat !== 'General admission' ? 'SEAT' : 'TICKET TYPE', 55, 67);
  pdf.setTextColor(238, 246, 240);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(10);
  pdf.text(ticket.attendeeName.slice(0, 28), 12, 73);
  pdf.text(ticket.seat && ticket.seat !== 'General admission' ? ticket.seat : ticket.tier, 55, 73);
  pdf.setTextColor(133, 163, 143);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7);
  pdf.text(ticket.tier, 55, 79);

  pdf.setFillColor(255, 255, 255);
  pdf.roundedRect(35, 84, 35, 35, 2, 2, 'F');
  pdf.addImage(qr, 'PNG', 37, 86, 31, 31);
  pdf.setTextColor(215, 231, 218);
  pdf.setFont('courier', 'bold');
  pdf.setFontSize(8);
  pdf.text(ticket.code, width / 2, 126, { align: 'center' });
  pdf.setTextColor(132, 159, 140);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6.5);
  pdf.text(`Order ${order.id.slice(0, 12)}  ·  ${ugx(order.total)} paid`, width / 2, 133, { align: 'center' });
  pdf.text('Present this QR at the entrance. One scan per ticket.', width / 2, 139, { align: 'center' });
  pdf.save(`${safeName(ticket.eventTitle)}-${safeName(ticket.code)}.pdf`);
}
