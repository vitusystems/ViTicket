import React from "react";
import { Pressable, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useAuth } from "@clerk/expo";
import { useListOrders } from "@workspace/api-client-react";
import type { Order, Ticket } from "@workspace/api-client-react";
import { AuthRequired } from "@/components/AuthRequired";
import { AppButton, BodyText, BrandHeader, EmptyState, ErrorState, Heading, LoadingState, Page, Panel } from "@/components/ui";
import { useColors } from "@/hooks/useColors";
import { formatDate, formatUGX } from "@/lib/format";

function TicketRow({ ticket }: { ticket: Ticket }) {
  const colors = useColors();
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open ${ticket.tier} ticket for ${ticket.eventTitle}`}
      testID={`ticket-${ticket.id}`}
      onPress={() => router.push({ pathname: "/tickets/[id]", params: { id: ticket.id } })}
      style={({ pressed }) => ({
        minHeight: 72,
        padding: 11,
        borderWidth: 1,
        borderRadius: 6,
        borderColor: colors.border,
        backgroundColor: colors.muted,
        flexDirection: "row",
        alignItems: "center",
        gap: 11,
        opacity: pressed ? 0.82 : 1,
      })}
    >
      <View style={{ width: 39, height: 39, borderRadius: 5, alignItems: "center", justifyContent: "center", backgroundColor: colors.card }}>
        <Feather name="grid" size={17} color={colors.primary} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <BodyText style={{ fontFamily: "DMSans_700Bold", fontSize: 13 }}>{ticket.tier}{ticket.seat ? ` · ${ticket.seat}` : ""}</BodyText>
        <BodyText numberOfLines={1} style={{ color: colors.mutedForeground, fontSize: 12 }}>{ticket.eventTitle}</BodyText>
      </View>
      <Feather name="chevron-right" size={17} color={colors.mutedForeground} />
    </Pressable>
  );
}

function OrderCard({ order }: { order: Order }) {
  const colors = useColors();
  const router = useRouter();
  const expired = order.status === "expired" || new Date(order.expiresAt).getTime() <= Date.now();
  const hasTickets = order.tickets?.length > 0;
  return (
    <Panel>
      <View style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
        <View style={{ flex: 1, gap: 4 }}>
          <BodyText style={{ fontFamily: "DMSans_700Bold", fontSize: 16 }}>{order.eventTitle}</BodyText>
          <BodyText style={{ color: colors.mutedForeground, fontSize: 12 }}>{formatDate(order.eventDate)} · {order.venue}</BodyText>
        </View>
        <BodyText style={{ color: expired ? colors.mutedForeground : colors.primary, fontFamily: "DMSans_700Bold", fontSize: 11 }}>
          {hasTickets ? "CONFIRMED" : expired ? "EXPIRED" : order.status.toUpperCase()}
        </BodyText>
      </View>
      <BodyText style={{ color: colors.mutedForeground, fontSize: 12 }}>{order.quantity} × {order.tier} · {formatUGX(order.total)}</BodyText>
      {hasTickets ? order.tickets.map((ticket) => <TicketRow key={ticket.id} ticket={ticket} />) : expired ? (
        <BodyText style={{ color: colors.mutedForeground, fontSize: 12 }}>This ticket hold expired. No payment is due.</BodyText>
      ) : (
        <AppButton
          label="Continue to payment"
          onPress={() => router.push({ pathname: "/checkout/[id]", params: { id: order.id } })}
          icon={<Feather name="arrow-right" size={16} color={colors.primaryForeground} />}
          testID={`button-checkout-${order.id}`}
        />
      )}
    </Panel>
  );
}

export default function TicketsScreen() {
  const { isSignedIn, userId } = useAuth();
  const orders = useListOrders({ query: { enabled: Boolean(userId), refetchInterval: 30000 } });

  return (
    <Page tabs>
      <BrandHeader />
      <Heading eyebrow="Your account" title="My tickets" subtitle="Bookings, payment holds, and scannable passes." />
      {!isSignedIn ? <AuthRequired /> : null}
      {isSignedIn && orders.isLoading ? <LoadingState label="Loading your bookings…" /> : null}
      {isSignedIn && orders.isError ? <ErrorState error={orders.error} onRetry={() => void orders.refetch()} /> : null}
      {isSignedIn && !orders.isLoading && !orders.isError && (orders.data?.length ?? 0) === 0 ? (
        <EmptyState icon="tag" title="No bookings yet" message="When you reserve tickets, payment status and your verified passes will appear here." />
      ) : null}
      {isSignedIn && orders.data?.length ? <View style={{ gap: 13 }}>{orders.data.map((order) => <OrderCard key={order.id} order={order} />)}</View> : null}
    </Page>
  );
}
