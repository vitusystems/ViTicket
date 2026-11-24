import React, { useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Feather } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useAuth } from "@clerk/expo";
import { useGetEvent, useReserveTickets } from "@workspace/api-client-react";
import type { ReservationInputTier, TicketType } from "@workspace/api-client-react";
import { AppButton, BodyText, Chip, ChipRow, ErrorState, Heading, LoadingState, Notice, Page, Panel } from "@/components/ui";
import { useColors } from "@/hooks/useColors";
import { errorMessage, formatDate, formatTime, formatUGX, imageUrl } from "@/lib/format";

const seatNames = Array.from({ length: 80 }, (_, index) => `${String.fromCharCode(65 + Math.floor(index / 10))}${(index % 10) + 1}`);

export default function EventDetailScreen() {
  const { id: rawId } = useLocalSearchParams<{ id: string }>();
  const id = Array.isArray(rawId) ? rawId[0] : rawId;
  const router = useRouter();
  const { isSignedIn } = useAuth();
  const colors = useColors();
  const eventQuery = useGetEvent(id ?? "", { query: { enabled: Boolean(id), refetchInterval: 20000 } });
  const reserve = useReserveTickets();
  const [tier, setTier] = useState<ReservationInputTier>("Regular");
  const [quantity, setQuantity] = useState(1);
  const [selectedSeats, setSelectedSeats] = useState<string[]>([]);
  const [bookingError, setBookingError] = useState("");
  const event = eventQuery.data;
  const tiers = useMemo<TicketType[]>(() => {
    if (event?.ticketTypes?.length) return event.ticketTypes;
    if (!event) return [];
    return [
      { name: "Regular", price: event.price },
      ...(event.vipPrice > 0 ? [{ name: "VIP" as const, price: event.vipPrice }] : []),
    ];
  }, [event]);

  const selectedType = tiers.find((item) => item.name === tier) ?? tiers[0];
  const subtotal = (selectedType?.price ?? 0) * quantity;
  const fee = Math.round(subtotal * (event?.serviceFeePercent ?? 0) / 100);
  const availableSeats = seatNames.slice(0, Math.min(80, event?.capacity ?? 80));
  const seatSelectionValid = !event?.seated || selectedSeats.length === quantity;
  const soldOut = (event?.remaining ?? 0) <= 0;

  const chooseTier = (name: string) => {
    setTier(name as ReservationInputTier);
    setBookingError("");
  };

  const toggleSeat = (seat: string) => {
    const taken = event?.reservedSeats?.includes(seat);
    if (taken) return;
    setSelectedSeats((current) => {
      if (current.includes(seat)) return current.filter((item) => item !== seat);
      if (current.length >= quantity) return current;
      return [...current, seat];
    });
  };

  const changeQuantity = (next: number) => {
    const value = Math.min(8, Math.max(1, next));
    setQuantity(value);
    setSelectedSeats((current) => current.slice(0, value));
  };

  const handleReserve = async () => {
    if (!event) return;
    setBookingError("");
    if (!isSignedIn) {
      router.push({ pathname: "/auth/sign-in", params: { returnTo: `/event/${event.id}` } });
      return;
    }
    if (!seatSelectionValid) {
      setBookingError(`Select ${quantity} available seat${quantity === 1 ? "" : "s"} to continue.`);
      return;
    }
    try {
      const order = await reserve.mutateAsync({
        data: {
          eventId: event.id,
          tier,
          quantity,
          ...(event.seated ? { seats: selectedSeats } : {}),
        },
      });
      router.push({ pathname: "/checkout/[id]", params: { id: order.id } });
    } catch (error) {
      setBookingError(errorMessage(error, "Your tickets could not be reserved. Please try again."));
    }
  };

  return (
    <Page>
      {eventQuery.isLoading ? <LoadingState label="Loading event details…" /> : null}
      {eventQuery.isError ? <ErrorState error={eventQuery.error} onRetry={() => void eventQuery.refetch()} /> : null}
      {event ? (
        <>
          <View style={{ height: 280, borderRadius: 7, overflow: "hidden", backgroundColor: colors.card }}>
            <Image source={imageUrl(event.image) ?? imageUrl("/images/rooftop.webp")} contentFit="cover" transition={180} style={{ width: "100%", height: "100%" }} />
            <LinearGradient colors={[colors.imageGradientStart, colors.imageGradientDetailEnd]} style={StyleSheet.absoluteFill} />
            <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Go back" style={{ position: "absolute", top: 14, left: 14, width: 40, height: 40, borderRadius: 6, backgroundColor: colors.overlay, alignItems: "center", justifyContent: "center" }}>
              <Feather name="arrow-left" size={18} color={colors.onImage} />
            </Pressable>
            <View style={{ position: "absolute", left: 17, right: 17, bottom: 17, gap: 5 }}>
              <BodyText style={{ color: colors.onImageAccent, fontFamily: "DMSans_700Bold", fontSize: 10, letterSpacing: 1.4, textTransform: "uppercase" }}>{event.category}</BodyText>
              <BodyText style={{ color: colors.onImage, fontFamily: "DMSans_700Bold", fontSize: 25, lineHeight: 30 }}>{event.title}</BodyText>
              <BodyText style={{ color: colors.onImageMuted, fontSize: 13 }}>{formatDate(event.startsAt)} · {formatTime(event.startsAt)}</BodyText>
            </View>
          </View>
          <View style={{ gap: 5 }}>
            <Heading eyebrow="Event details" title={event.venue} subtitle={`${event.city}${event.seated ? " · Assigned seating" : " · General admission"}`} />
          </View>
          <Panel>
            <BodyText style={{ lineHeight: 21 }}>{event.description}</BodyText>
            <BodyText style={{ color: colors.mutedForeground, fontSize: 12 }}>{event.remaining > 0 ? `${event.remaining.toLocaleString()} tickets available` : "Tickets are sold out"}</BodyText>
          </Panel>

          <Panel>
            <BodyText style={{ fontFamily: "DMSans_700Bold", fontSize: 17 }}>Choose your ticket</BodyText>
            <ChipRow>
              {tiers.map((item) => <Chip key={item.name} label={`${item.name} · ${formatUGX(item.price)}`} selected={selectedType?.name === item.name} onPress={() => chooseTier(item.name)} />)}
            </ChipRow>
            {!event.seated ? (
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: 4 }}>
                <BodyText style={{ fontFamily: "DMSans_600SemiBold" }}>Quantity</BodyText>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
                  <Pressable testID="button-quantity-minus" accessibilityRole="button" accessibilityLabel="Remove one ticket" disabled={quantity <= 1} onPress={() => changeQuantity(quantity - 1)} style={{ width: 36, height: 36, borderRadius: 5, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" }}><Feather name="minus" size={16} color={colors.foreground} /></Pressable>
                  <BodyText style={{ fontFamily: "DMSans_700Bold", fontSize: 16 }}>{quantity}</BodyText>
                  <Pressable testID="button-quantity-plus" accessibilityRole="button" accessibilityLabel="Add one ticket" disabled={quantity >= 8} onPress={() => changeQuantity(quantity + 1)} style={{ width: 36, height: 36, borderRadius: 5, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" }}><Feather name="plus" size={16} color={colors.foreground} /></Pressable>
                </View>
              </View>
            ) : (
              <View style={{ gap: 10 }}>
                <BodyText style={{ color: colors.mutedForeground, fontSize: 12 }}>Select {quantity} available seat{quantity === 1 ? "" : "s"} (A1–H10).</BodyText>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, justifyContent: "center" }}>
                  {availableSeats.map((seat) => {
                    const taken = event.reservedSeats?.includes(seat);
                    const active = selectedSeats.includes(seat);
                    return (
                      <Pressable
                        key={seat}
                        testID={`seat-${seat}`}
                        accessibilityRole="button"
                        accessibilityLabel={`${seat}${taken ? ", unavailable" : active ? ", selected" : ", available"}`}
                        accessibilityState={{ selected: active, disabled: Boolean(taken) }}
                        disabled={Boolean(taken)}
                        onPress={() => toggleSeat(seat)}
                        style={{ width: "8.2%", aspectRatio: 1, borderRadius: 4, alignItems: "center", justifyContent: "center", backgroundColor: active ? colors.primary : taken ? colors.secondary : colors.muted, borderWidth: 1, borderColor: active ? colors.primary : colors.border, opacity: taken ? 0.45 : 1 }}
                      >
                        <BodyText style={{ color: active ? colors.primaryForeground : colors.foreground, fontSize: 9, fontFamily: "DMSans_600SemiBold" }}>{seat}</BodyText>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            )}
          </Panel>

          <Panel>
            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
              <BodyText>{quantity} × {selectedType?.name ?? tier}</BodyText>
              <BodyText style={{ fontFamily: "DMSans_600SemiBold" }}>{formatUGX(subtotal)}</BodyText>
            </View>
            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
              <BodyText style={{ color: colors.mutedForeground }}>ViTicket service fee ({event.serviceFeePercent}%)</BodyText>
              <BodyText style={{ color: colors.mutedForeground }}>{formatUGX(fee)}</BodyText>
            </View>
            <Notice>The service fee comes from the ticket proceeds; it is not added to your ticket total. The organizer receives the remaining share.</Notice>
            <View style={{ flexDirection: "row", justifyContent: "space-between", paddingTop: 3 }}>
              <BodyText style={{ fontFamily: "DMSans_700Bold", fontSize: 16 }}>Total due</BodyText>
              <BodyText style={{ fontFamily: "DMSans_700Bold", fontSize: 16 }}>{formatUGX(subtotal)}</BodyText>
            </View>
          </Panel>

          {bookingError ? <Notice tone="warning">{bookingError}</Notice> : null}
          <AppButton
            label={isSignedIn ? soldOut ? "Sold out" : `Reserve · ${formatUGX(subtotal)}` : "Sign in to reserve"}
            onPress={() => void handleReserve()}
            loading={reserve.isPending}
            disabled={soldOut || (event.seated && !seatSelectionValid)}
            testID="button-reserve-tickets"
            icon={<Feather name={isSignedIn ? "arrow-right" : "log-in"} size={16} color={colors.primaryForeground} />}
          />
          <BodyText style={{ color: colors.mutedForeground, textAlign: "center", fontSize: 11, lineHeight: 17 }}>Your reservation is held for a limited time. Tickets are issued after Nylon Pay confirms payment.</BodyText>
        </>
      ) : null}
    </Page>
  );
}
