import React, { useRef, useState } from "react";
import { Image, Platform, View } from "react-native";
import QRCode from "react-native-qrcode-svg";
import type Svg from "react-native-svg";
import { Feather } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useAuth } from "@clerk/expo";
import { useListOrders } from "@workspace/api-client-react";
import type { Ticket } from "@workspace/api-client-react";
import { AuthRequired } from "@/components/AuthRequired";
import { AppButton, BodyText, EmptyState, ErrorState, Heading, LoadingState, Notice, Page, Panel } from "@/components/ui";
import { useColors } from "@/hooks/useColors";
import { formatDate } from "@/lib/format";
import { shareTicketPdf } from "@/lib/ticket-pdf";
import { shareTicketImage, TicketImageArtwork } from "@/lib/ticket-image";

export default function TicketDetailScreen() {
  const { id: rawId } = useLocalSearchParams<{ id: string }>();
  const id = Array.isArray(rawId) ? rawId[0] : rawId;
  const { userId, isSignedIn } = useAuth();
  const router = useRouter();
  const colors = useColors();
  const orders = useListOrders({ query: { enabled: Boolean(userId) } });
  const ticketOrder = orders.data?.find((order) => order.tickets?.some((item) => item.id === id));
  const ticket = ticketOrder?.tickets.find((item) => item.id === id);
  const [sharing, setSharing] = useState(false);
  const [sharingImage, setSharingImage] = useState(false);
  const [shareError, setShareError] = useState("");
  const imageSvg = useRef<Svg>(null);

  const shareTicket = async (value: Ticket) => {
    setSharing(true);
    setShareError("");
    try {
      await shareTicketPdf(value, ticketOrder?.eventImage);
    } catch {
      setShareError("The PDF could not be created or shared on this device. Try again or use the print option.");
    } finally {
      setSharing(false);
    }
  };
  const saveTicketImage = async (value: Ticket) => {
    setSharingImage(true);
    setShareError("");
    try {
      await shareTicketImage(imageSvg.current, value);
    } catch {
      setShareError("The ticket image could not be saved or shared. Please try again.");
    } finally {
      setSharingImage(false);
    }
  };

  return (
    <Page>
      <Heading eyebrow="Verified ticket" title="Your pass" subtitle="Keep this QR code ready for scanning at the event." />
      {!isSignedIn ? <AuthRequired /> : null}
      {isSignedIn && orders.isLoading ? <LoadingState label="Loading your ticket…" /> : null}
      {isSignedIn && orders.isError ? <ErrorState error={orders.error} onRetry={() => void orders.refetch()} /> : null}
      {isSignedIn && !orders.isLoading && !orders.isError && !ticket ? (
        <EmptyState icon="alert-circle" title="Ticket not found" message="Only tickets attached to this signed-in account can be opened here." action={<AppButton label="Back to tickets" onPress={() => router.replace("/(tabs)/tickets")} />} />
      ) : null}
      {ticket ? (
        <>
          <Panel style={{ padding: 0, overflow: "hidden", borderColor: "#28573a", backgroundColor: "#0a1f13" }}>
            {ticketOrder?.eventImage ? <Image source={{ uri: ticketOrder.eventImage }} resizeMode="cover" style={{ width: "100%", height: 150 }} /> : null}
            <View style={{ padding: 16, gap: 12 }}>
              <BodyText style={{ color: colors.primary, fontFamily: "DMSans_700Bold", fontSize: 12, letterSpacing: 1.4 }}>VITICKET · EVENT</BodyText>
              <BodyText style={{ fontFamily: "DMSans_700Bold", fontSize: 23, lineHeight: 29 }}>{ticket.eventTitle}</BodyText>
              <View style={{ gap: 8, borderBottomWidth: 1, borderBottomColor: colors.border, paddingBottom: 13 }}>
                <View><BodyText style={{ color: colors.primary, fontSize: 10, fontFamily: "DMSans_700Bold", letterSpacing: 1 }}>DATE & TIME</BodyText><BodyText style={{ fontSize: 13 }}>{formatDate(ticket.eventDate)}</BodyText></View>
                <View><BodyText style={{ color: colors.primary, fontSize: 10, fontFamily: "DMSans_700Bold", letterSpacing: 1 }}>{ticket.travel ? "ROUTE" : "VENUE"}</BodyText><BodyText style={{ fontSize: 13 }}>{ticket.travel ? `${ticket.travel.origin} → ${ticket.travel.destination}` : ticket.venue}</BodyText></View>
              </View>
              <View style={{ flexDirection: "row", gap: 18, flexWrap: "wrap" }}>
                <View style={{ flex: 1, minWidth: 120 }}><BodyText style={{ color: colors.primary, fontSize: 10, fontFamily: "DMSans_700Bold", letterSpacing: 1 }}>ATTENDEE</BodyText><BodyText numberOfLines={1} style={{ fontFamily: "DMSans_700Bold" }}>{ticket.attendeeName}</BodyText></View>
                <View style={{ flex: 1, minWidth: 90 }}><BodyText style={{ color: colors.primary, fontSize: 10, fontFamily: "DMSans_700Bold", letterSpacing: 1 }}>TICKET TYPE</BodyText><BodyText style={{ fontFamily: "DMSans_700Bold" }}>{ticket.tier}</BodyText></View>
                {ticket.seat && ticket.seat !== "General admission" ? <View style={{ minWidth: 70 }}><BodyText style={{ color: colors.primary, fontSize: 10, fontFamily: "DMSans_700Bold", letterSpacing: 1 }}>SEAT</BodyText><BodyText style={{ fontFamily: "DMSans_700Bold" }}>{ticket.seat}</BodyText></View> : null}
              </View>
            </View>
            <View style={{ alignItems: "center", gap: 7, borderTopWidth: 1, borderStyle: "dashed", borderColor: "#65816b", paddingVertical: 16, backgroundColor: "#07130c" }}>
              <View style={{ padding: 8, backgroundColor: colors.ticketQrSurface, borderRadius: 3 }}>
                <QRCode value={ticket.code} size={220} color={colors.ticketQrInk} backgroundColor={colors.ticketQrSurface} />
              </View>
              <BodyText style={{ color: colors.mutedForeground, fontSize: 10, letterSpacing: 1 }}>TICKET NO.</BodyText>
              <BodyText style={{ fontFamily: "DMSans_700Bold", letterSpacing: 1 }}>{ticket.code}</BodyText>
              <View style={{ paddingHorizontal: 18, paddingVertical: 6, borderRadius: 30, backgroundColor: ticket.checkedIn ? "#34463a" : "#15924c" }}>
                <BodyText style={{ color: "#fff", fontFamily: "DMSans_700Bold", fontSize: 12 }}>{ticket.checkedIn ? (ticket.travel ? "BOARDED" : "USED") : "VALID TICKET"}</BodyText>
              </View>
            </View>
          </Panel>
          <View
            pointerEvents="none"
            importantForAccessibility="no-hide-descendants"
            style={{ position: "absolute", left: 0, top: 0, zIndex: -1, opacity: 0, width: 1600, height: 800 }}
          >
            <TicketImageArtwork ref={imageSvg} ticket={ticket} />
          </View>
          <Notice>Show the QR code at the entrance. A ticket can only be scanned once. Do not share your ticket code publicly.</Notice>
          {shareError ? <Notice tone="warning">{shareError}</Notice> : null}
          <AppButton
            label={sharingImage ? "Preparing image…" : Platform.OS === "web" ? "Download ticket image" : "Save or share ticket image"}
            onPress={() => void saveTicketImage(ticket)}
            loading={sharingImage}
            icon={<Feather name="image" size={16} color={colors.primaryForeground} />}
            testID={`button-download-ticket-image-${ticket.id}`}
          />
          <AppButton
            label={sharing ? "Preparing PDF…" : "Download or share PDF"}
            onPress={() => void shareTicket(ticket)}
            loading={sharing}
            icon={<Feather name="download" size={16} color={colors.primaryForeground} />}
            testID={`button-download-ticket-${ticket.id}`}
          />
        </>
      ) : null}
    </Page>
  );
}
