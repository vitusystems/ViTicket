import React, { forwardRef } from "react";
import { Platform } from "react-native";
import Svg, { G, Line, Path, Rect, Text as SvgText } from "react-native-svg";
import QRCode from "qrcode";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import type { Ticket } from "@workspace/api-client-react";
import colors from "@/constants/colors";
import { formatDate, formatTime } from "@/lib/format";

const WIDTH = 1600;
const HEIGHT = 800;
const QR_SIZE = 270;
const STUB_X = 1190;
const palette = colors.dark;

function safeName(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "viticket";
}

function wrapText(value: string, maxCharacters: number, maxLines: number): string[] {
  const words = value.trim().split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && candidate.length > maxCharacters) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  const shown = lines.slice(0, maxLines);
  if (lines.length > maxLines && shown.length) {
    shown[shown.length - 1] = `${shown[shown.length - 1].slice(0, maxCharacters - 1)}…`;
  }
  return shown;
}

function qrPathFor(code: string) {
  const qr = QRCode.create(code, { errorCorrectionLevel: "H" });
  const size = qr.modules.size;
  const matrix = qr.modules.data as Uint8Array;
  let path = "";
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      if (matrix[y * size + x]) path += `M${x} ${y}h1v1h-1z`;
    }
  }
  return { path, size };
}

function TicketLines({ value, x, y, maxCharacters, maxLines, fontSize, fill }: {
  value: string;
  x: number;
  y: number;
  maxCharacters: number;
  maxLines: number;
  fontSize: number;
  fill: string;
}) {
  return (
    <>
      {wrapText(value, maxCharacters, maxLines).map((line, index) => (
        <SvgText key={`${index}-${line}`} x={x} y={y + index * (fontSize + 8)} fill={fill} fontSize={fontSize} fontFamily="DMSans_700Bold">
          {line}
        </SvgText>
      ))}
    </>
  );
}

export const TicketImageArtwork = forwardRef<Svg, { ticket: Ticket }>(function TicketImageArtwork({ ticket }, ref) {
  const { path: qrPath, size: matrixSize } = qrPathFor(ticket.code);
  const route = ticket.travel;
  const date = route
    ? `${formatDate(ticket.eventDate, { weekday: "short", day: "numeric", month: "short", year: "numeric" })} · ${formatTime(ticket.eventDate)}`
    : `${formatDate(ticket.eventDate, { weekday: "short", day: "numeric", month: "short", year: "numeric" })} · ${formatTime(ticket.eventDate)}`;
  const location = route ? `${route.origin} → ${route.destination}` : ticket.venue;
  const status = ticket.settlementStatus === "refunded"
    ? "REFUNDED"
    : ticket.checkedIn
      ? (route ? "BOARDED" : "USED")
      : "VALID TICKET";

  return (
    <Svg
      ref={ref}
      width={WIDTH}
      height={HEIGHT}
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      pointerEvents="none"
      accessible={false}
    >
      <Rect width={WIDTH} height={HEIGHT} fill="#06130b" />
      <Rect x={24} y={24} width={1552} height={752} rx={24} fill="#0a1f13" stroke="#28573a" strokeWidth={3} />
      <Line x1={STUB_X} y1={32} x2={STUB_X} y2={768} stroke="#65816b" strokeWidth={2} strokeDasharray="10 10" />

      <SvgText x={88} y={108} fill={palette.primary} fontSize={44} fontFamily="DMSans_700Bold">ViTicket</SvgText>
      <Line x1={276} y1={68} x2={276} y2={116} stroke="#65816b" strokeWidth={2} />
      <SvgText x={310} y={105} fill="#a5b9aa" fontSize={20} fontFamily="DMSans_500Medium">BOOK · PAY · ATTEND</SvgText>

      <SvgText x={100} y={190} fill={palette.primary} fontSize={18} fontFamily="DMSans_700Bold">{route ? "TRAVEL PASS" : "EVENT"}</SvgText>
      <TicketLines value={ticket.eventTitle} x={100} y={258} maxCharacters={39} maxLines={2} fontSize={48} fill={palette.foreground} />

      <SvgText x={100} y={355} fill={palette.primary} fontSize={17} fontFamily="DMSans_700Bold">{route ? "DEPARTURE" : "DATE & TIME"}</SvgText>
      <TicketLines value={date} x={100} y={395} maxCharacters={48} maxLines={1} fontSize={24} fill={palette.foreground} />
      <SvgText x={100} y={455} fill={palette.primary} fontSize={17} fontFamily="DMSans_700Bold">{route ? "ROUTE" : "VENUE"}</SvgText>
      <TicketLines value={location} x={100} y={495} maxCharacters={49} maxLines={2} fontSize={24} fill={palette.foreground} />

      <Line x1={72} y1={585} x2={1150} y2={585} stroke="#36513d" strokeWidth={2} />
      <SvgText x={88} y={638} fill={palette.primary} fontSize={17} fontFamily="DMSans_700Bold">ATTENDEE</SvgText>
      <TicketLines value={ticket.attendeeName} x={88} y={682} maxCharacters={25} maxLines={1} fontSize={26} fill={palette.foreground} />
      <Line x1={475} y1={615} x2={475} y2={715} stroke="#36513d" strokeWidth={2} />
      <SvgText x={525} y={638} fill={palette.primary} fontSize={17} fontFamily="DMSans_700Bold">TICKET TYPE</SvgText>
      <TicketLines value={ticket.tier} x={525} y={682} maxCharacters={20} maxLines={1} fontSize={26} fill={palette.foreground} />
      {ticket.seat && ticket.seat !== "General admission" ? (
        <>
          <Line x1={830} y1={615} x2={830} y2={715} stroke="#36513d" strokeWidth={2} />
          <SvgText x={880} y={638} fill={palette.primary} fontSize={17} fontFamily="DMSans_700Bold">SEAT / ZONE</SvgText>
          <TicketLines value={ticket.seat} x={880} y={682} maxCharacters={18} maxLines={1} fontSize={26} fill={palette.foreground} />
        </>
      ) : null}
      <SvgText x={88} y={746} fill="#a5b9aa" fontSize={16} fontFamily="DMSans_500Medium">
        {route ? "Show this pass when boarding" : "Present this ticket at the entrance"}
      </SvgText>

      <SvgText x={1385} y={108} fill={palette.primary} fontSize={40} fontFamily="DMSans_700Bold" textAnchor="middle">ViTicket</SvgText>
      <Rect x={STUB_X + 60} y={140} width={QR_SIZE + 50} height={QR_SIZE + 50} rx={12} fill="#ffffff" />
      <G transform={`translate(${STUB_X + 85} 165) scale(${QR_SIZE / matrixSize})`}>
        <Path d={qrPath} fill="#0b1410" />
      </G>
      <SvgText x={1385} y={520} fill="#a5b9aa" fontSize={17} fontFamily="DMSans_500Medium" textAnchor="middle">TICKET NO.</SvgText>
      <SvgText x={1385} y={560} fill={palette.foreground} fontSize={25} fontFamily="DMSans_700Bold" textAnchor="middle">{ticket.code}</SvgText>
      <Rect x={1285} y={610} width={200} height={54} rx={27} fill={status === "REFUNDED" ? "#56675b" : "#15924c"} />
      <SvgText x={1385} y={645} fill="#ffffff" fontSize={18} fontFamily="DMSans_700Bold" textAnchor="middle">{status}</SvgText>
      <SvgText x={1385} y={705} fill="#a5b9aa" fontSize={15} fontFamily="DMSans_500Medium" textAnchor="middle">One scan per ticket</SvgText>
    </Svg>
  );
});

export async function shareTicketImage(svg: Svg | null, ticket: Ticket): Promise<void> {
  if (!svg) throw new Error("Ticket image is not ready.");
  const encoded = await new Promise<string>((resolve, reject) => {
    try {
      svg.toDataURL((data) => data ? resolve(data) : reject(new Error("Could not render ticket image.")));
    } catch (error) {
      reject(error);
    }
  });
  const filename = `viticket-${safeName(ticket.eventTitle)}-${safeName(ticket.code)}.png`;

  if (Platform.OS === "web") {
    const link = document.createElement("a");
    link.href = encoded.startsWith("data:") ? encoded : `data:image/png;base64,${encoded}`;
    link.download = filename;
    link.click();
    return;
  }

  const cacheDirectory = FileSystem.cacheDirectory;
  if (!cacheDirectory) throw new Error("Device storage is unavailable.");
  const fileUri = `${cacheDirectory}${filename}`;
  const base64 = encoded.replace(/^data:image\/png;base64,/, "");
  await FileSystem.writeAsStringAsync(fileUri, base64, { encoding: FileSystem.EncodingType.Base64 });
  if (!(await Sharing.isAvailableAsync())) throw new Error("Image sharing is unavailable on this device.");
  await Sharing.shareAsync(fileUri, {
    mimeType: "image/png",
    UTI: "public.png",
    dialogTitle: `ViTicket · ${ticket.eventTitle}`,
  });
}
