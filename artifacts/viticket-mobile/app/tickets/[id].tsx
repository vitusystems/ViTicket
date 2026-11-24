import React, { useState } from "react";
import { View } from "react-native";
import QRCode from "react-native-qrcode-svg";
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

export default function TicketDetailScreen() {
  const { id: rawId } = useLocalSearchParams<{ id: string }>();
  const id = Array.isArray(rawId) ? rawId[0] : rawId;
  const { userId, isSignedIn } = useAuth();
  const router = useRouter();
  const colors = useColors();
  const orders = useListOrders({ query: { enabled: Boolean(userId) } });
  const ticket = orders.data?.flatMap((order) => order.tickets ?? []).find((item) => item.id === id);
  const [sharing, setSharing] = useState(false);
  const [shareError, setShareError] = useState("");

  const shareTicket = async (value: Ticket) => {
    setSharing(true);
    setShareError("");
    try {
      await shareTicketPdf(value);
    } catch {
      setShareError("The PDF could not be created or shared on this device. Try again or use the print option.");
    } finally {
      setSharing(false);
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
          <Panel style={{ alignItems: "center", paddingVertical: 24 }}>
            <View style={{ padding: 16, backgroundColor: colors.ticketQrSurface, borderRadius: 6 }}>
              <QRCode value={ticket.code} size={210} color={colors.ticketQrInk} backgroundColor={colors.ticketQrSurface} />
            </View>
            <BodyText style={{ fontFamily: "DMSans_700Bold", fontSize: 22, textAlign: "center" }}>{ticket.eventTitle}</BodyText>
            <BodyText style={{ color: colors.mutedForeground, textAlign: "center" }}>{formatDate(ticket.eventDate)} · {ticket.venue}</BodyText>
          </Panel>
          <Panel>
            <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}><BodyText style={{ color: colors.mutedForeground }}>Ticket type</BodyText><BodyText style={{ fontFamily: "DMSans_700Bold" }}>{ticket.tier}</BodyText></View>
            <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}><BodyText style={{ color: colors.mutedForeground }}>Attendee</BodyText><BodyText style={{ fontFamily: "DMSans_600SemiBold", flexShrink: 1 }}>{ticket.attendeeName}</BodyText></View>
            {ticket.seat ? <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}><BodyText style={{ color: colors.mutedForeground }}>Seat</BodyText><BodyText style={{ fontFamily: "DMSans_700Bold" }}>{ticket.seat}</BodyText></View> : null}
            <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}><BodyText style={{ color: colors.mutedForeground }}>Ticket code</BodyText><BodyText style={{ fontFamily: "DMSans_600SemiBold", letterSpacing: 1 }}>{ticket.code}</BodyText></View>
            <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}><BodyText style={{ color: colors.mutedForeground }}>Status</BodyText><BodyText style={{ color: ticket.checkedIn ? colors.mutedForeground : colors.primary, fontFamily: "DMSans_700Bold" }}>{ticket.checkedIn ? "CHECKED IN" : ticket.status.toUpperCase()}</BodyText></View>
          </Panel>
          <Notice>Show the QR code at the entrance. A ticket can only be scanned once. Do not share your ticket code publicly.</Notice>
          {shareError ? <Notice tone="warning">{shareError}</Notice> : null}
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
