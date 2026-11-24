import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import type { Order, Ticket } from '@workspace/api-client-react';
import { eventDate, eventTime } from './viticket';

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

  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: [210, 105] });
  const width = 210;
  const height = 105;
  pdf.setFillColor(5, 17, 11);
  pdf.rect(0, 0, width, height, 'F');
  pdf.setFillColor(10, 31, 19);
  pdf.roundedRect(4, 5, 202, 95, 5, 5, 'F');
  pdf.setDrawColor(42, 111, 65);
  pdf.setLineWidth(0.45);
  pdf.roundedRect(4, 5, 202, 95, 5, 5, 'S');

  // The event flyer is optional: remote image hosts may block PDF canvas access.
  try {
    const imageUrl = new URL(order.eventImage, window.location.origin).href;
    const response = await fetch(imageUrl);
    if (response.ok) {
      const blob = await response.blob();
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const bitmapUrl = URL.createObjectURL(blob);
        const image = new Image();
        image.onload = () => {
          const canvas = document.createElement('canvas');
          canvas.width = image.naturalWidth;
          canvas.height = image.naturalHeight;
          canvas.getContext('2d')?.drawImage(image, 0, 0);
          URL.revokeObjectURL(bitmapUrl);
          try {
            resolve(canvas.toDataURL('image/png'));
          } catch (error) {
            reject(error);
          }
        };
        image.onerror = () => {
          URL.revokeObjectURL(bitmapUrl);
          reject(new Error('Could not read event flyer'));
        };
        image.src = bitmapUrl;
      });
      pdf.addImage(dataUrl, 'PNG', 10, 22, 38, 43, undefined, 'FAST');
    }
  } catch {
    // Continue with a clean branded ticket if the event image cannot be embedded.
  }

  // Perforated-style divider and scan stub.
  pdf.setDrawColor(67, 104, 77);
  pdf.setLineWidth(0.45);
  pdf.setLineDashPattern([1.5, 1.5], 0);
  pdf.line(158, 6, 158, 99);
  pdf.setLineDashPattern([], 0);

  pdf.setTextColor(48, 215, 105);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.text('ViTicket', 11, 15);
  pdf.setTextColor(164, 188, 171);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7);
  pdf.text('BOOK  ·  PAY  ·  ATTEND', 39, 15);
  pdf.setDrawColor(64, 94, 70);
  pdf.line(34, 9, 34, 17);
  pdf.setTextColor(48, 215, 105);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7);
  pdf.roundedRect(119, 9, 31, 9, 4, 4, 'S');
  pdf.text('ONLINE TICKET', 134.5, 14.7, { align: 'center' });

  pdf.setTextColor(48, 215, 105);
  pdf.setFontSize(8);
  pdf.text('EVENT', 52, 25);
  pdf.setTextColor(245, 249, 246);
  pdf.setFontSize(16);
  const titleLines = pdf.splitTextToSize(ticket.eventTitle, 98) as string[];
  pdf.text(titleLines.slice(0, 2), 52, 33);

  pdf.setTextColor(48, 215, 105);
  pdf.setFontSize(7);
  pdf.text('DATE & TIME', 52, 46);
  pdf.setTextColor(232, 241, 235);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  const dateLabel = `${eventDate(ticket.eventDate, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}  ·  ${eventTime(ticket.eventDate)}`;
  pdf.text(dateLabel, 52, 52);
  pdf.setTextColor(48, 215, 105);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7);
  pdf.text('VENUE', 52, 61);
  pdf.setTextColor(232, 241, 235);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  pdf.text(pdf.splitTextToSize(ticket.venue, 96).slice(0, 1), 52, 67);

  pdf.setDrawColor(53, 85, 60);
  pdf.line(10, 72, 153, 72);
  pdf.setTextColor(48, 215, 105);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7);
  pdf.text('ATTENDEE', 11, 80);
  pdf.text('TICKET TYPE', 72, 80);
  if (ticket.seat && ticket.seat !== 'General admission') pdf.text('SEAT / ZONE', 121, 80);
  pdf.setTextColor(245, 249, 246);
  pdf.setFontSize(10);
  pdf.text(pdf.splitTextToSize(ticket.attendeeName, 55).slice(0, 1), 11, 87);
  pdf.text(pdf.splitTextToSize(ticket.tier, 43).slice(0, 1), 72, 87);
  if (ticket.seat && ticket.seat !== 'General admission') {
    pdf.text(pdf.splitTextToSize(ticket.seat, 31).slice(0, 1), 121, 87);
  }
  pdf.setTextColor(157, 184, 165);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6.5);
  pdf.text('Present this ticket at the entrance', 11, 95);
  pdf.setTextColor(48, 215, 105);
  pdf.setFont('helvetica', 'bold');
  pdf.text('Powered by ViTicket', 148, 95, { align: 'right' });

  pdf.setTextColor(48, 215, 105);
  pdf.setFontSize(9);
  pdf.text('ViTicket', 182, 15, { align: 'center' });
  pdf.setFillColor(255, 255, 255);
  pdf.roundedRect(167, 20, 30, 30, 2, 2, 'F');
  pdf.addImage(qr, 'PNG', 168.5, 21.5, 27, 27);
  pdf.setTextColor(157, 184, 165);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7);
  pdf.text('TICKET NO.', 182, 58, { align: 'center' });
  pdf.setTextColor(245, 249, 246);
  pdf.setFont('courier', 'bold');
  pdf.setFontSize(7.5);
  pdf.text(ticket.code, 182, 64, { align: 'center', maxWidth: 42 });
  pdf.setFillColor(23, 132, 66);
  pdf.roundedRect(168, 71, 28, 10, 5, 5, 'F');
  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.text(ticket.checkedIn ? 'CHECKED IN' : 'VALID TICKET', 182, 77.5, { align: 'center' });
  pdf.setTextColor(157, 184, 165);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6);
  pdf.text('One scan per ticket', 182, 89, { align: 'center' });
  pdf.save(`${safeName(ticket.eventTitle)}-${safeName(ticket.code)}.pdf`);
}
