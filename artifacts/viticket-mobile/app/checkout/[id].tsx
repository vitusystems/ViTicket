import React, { useEffect, useState } from "react";
import { View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useAuth } from "@clerk/expo";
import {
  getGetTicketPaymentStatusQueryKey,
  useGetPaymentConfig,
  useGetTicketPaymentStatus,
  useListOrders,
  useStartTicketPayment,
} from "@workspace/api-client-react";
import type { TicketPaymentStatus } from "@workspace/api-client-react";
import { AuthRequired } from "@/components/AuthRequired";
import { AppButton, BodyText, EmptyState, ErrorState, Field, Heading, LoadingState, Notice, Page, Panel } from "@/components/ui";
import { useColors } from "@/hooks/useColors";
import { errorMessage, formatDate, formatUGX } from "@/lib/format";
import { useQueryClient } from "@tanstack/react-query";

export default function CheckoutScreen() {
  const { id: rawId } = useLocalSearchParams<{ id: string }>();
  const id = Array.isArray(rawId) ? rawId[0] : rawId;
  const router = useRouter();
  const colors = useColors();
  const { userId, isSignedIn } = useAuth();
  const queryClient = useQueryClient();
  const [phoneNumber, setPhoneNumber] = useState("");
  const [paymentError, setPaymentError] = useState("");
  const orders = useListOrders({ query: { enabled: Boolean(userId) } });
  const payment = useGetPaymentConfig();
  const order = orders.data?.find((item) => item.id === id);
  const status = useGetTicketPaymentStatus(id ?? "", {
    query: {
      enabled: Boolean(id && userId && order),
      refetchInterval: 5000,
    },
  });
  const start = useStartTicketPayment();
  const expired = !order || order.status === "expired" || new Date(order.expiresAt).getTime() <= Date.now();
  const pending = status.data?.status === "initiating" || status.data?.status === "processing";
  const paid = status.data?.status === "paid";
  const failed = status.data?.status === "failed" || status.data?.status === "cancelled";
  const sanitizedPhone = phoneNumber.trim().replace(/[^\d+]/g, "");
  const digitCount = sanitizedPhone.replace(/\D/g, "").length;
  const phoneValid = digitCount >= 10 && digitCount <= 16;
  const canPay = Boolean(payment.data?.configured && payment.data.mode !== "unavailable" && order?.status === "held" && !expired && !paid && !pending);

  useEffect(() => {
    if (status.data?.status === "paid") void queryClient.invalidateQueries();
  }, [queryClient, status.data?.status]);

  const applyPaymentResult = (result: TicketPaymentStatus) => {
    queryClient.setQueryData(getGetTicketPaymentStatusQueryKey(id ?? ""), result);
    void queryClient.invalidateQueries();
  };

  const startPayment = async () => {
    setPaymentError("");
    try {
      const result = await start.mutateAsync({
        id: id ?? "",
        data: order?.total === 0 ? {} : { phoneNumber: sanitizedPhone },
      });
      applyPaymentResult(result);
    } catch (error) {
      setPaymentError(errorMessage(error, "Mobile-money payment could not be started. No payment was taken."));
    }
  };

  return (
    <Page>
      <Heading eyebrow="Secure checkout · Mobile Money" title="Complete your booking" subtitle="Your tickets are issued only after your payment is confirmed." />
      {!isSignedIn ? <AuthRequired title="Sign in to finish your booking" message="This reservation is linked to your ViTicket account. Sign in to continue checkout." /> : null}
      {isSignedIn && (orders.isLoading || (orders.isFetching && !orders.data)) ? <LoadingState label="Loading your reservation…" /> : null}
      {isSignedIn && orders.isError ? <ErrorState error={orders.error} onRetry={() => void orders.refetch()} /> : null}
      {isSignedIn && !orders.isLoading && !orders.isError && !order ? (
        <EmptyState icon="alert-circle" title="Booking not found" message="This booking is not available in your account. Check My tickets for its current status." action={<AppButton label="Open my tickets" onPress={() => router.replace("/(tabs)/tickets")} />} />
      ) : null}
      {isSignedIn && order ? (
        <>
          <Panel>
            <BodyText style={{ fontFamily: "DMSans_700Bold", fontSize: 19 }}>{order.eventTitle}</BodyText>
            <BodyText style={{ color: colors.mutedForeground }}>{formatDate(order.eventDate)} · {order.venue}</BodyText>
            <View style={{ height: 1, backgroundColor: colors.border, marginVertical: 5 }} />
            <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}>
              <BodyText>{order.quantity} × {order.tier}{order.seats?.length ? ` · ${order.seats.join(", ")}` : ""}</BodyText>
              <BodyText>{formatUGX(order.subtotal)}</BodyText>
            </View>
            {order.discount > 0 ? <View style={{ flexDirection: "row", justifyContent: "space-between" }}><BodyText>Discount</BodyText><BodyText>−{formatUGX(order.discount)}</BodyText></View> : null}
            <View style={{ flexDirection: "row", justifyContent: "space-between", paddingTop: 5 }}>
              <BodyText style={{ fontFamily: "DMSans_700Bold", fontSize: 16 }}>Total due</BodyText>
              <BodyText style={{ fontFamily: "DMSans_700Bold", fontSize: 16 }}>{formatUGX(order.total)}</BodyText>
            </View>
            <Notice>
              {order.serviceFeePercent === 0
                ? `No ViTicket service fee applies. The organizer receives ${formatUGX(order.total)}.`
                : `ViTicket retains ${order.serviceFeePercent}% (${formatUGX(order.fee)}) from the sale. It is not added to your total; the organizer receives ${formatUGX(order.total - order.fee)}.`}
            </Notice>
          </Panel>

          {status.isError ? <Notice tone="warning">{errorMessage(status.error, "Payment status could not be checked. Refresh before trying again.")}</Notice> : null}
          {paid ? (
            <Panel style={{ borderColor: colors.primary }}>
              <Feather name="check-circle" size={23} color={colors.primary} />
              <BodyText style={{ fontFamily: "DMSans_700Bold", fontSize: 17 }}>Payment verified</BodyText>
              <BodyText style={{ color: colors.mutedForeground }}>{status.data?.message}</BodyText>
              <AppButton label="View your tickets" onPress={() => router.replace("/(tabs)/tickets")} icon={<Feather name="grid" size={16} color={colors.primaryForeground} />} />
            </Panel>
          ) : pending ? (
            <Notice tone="success">Approve the payment prompt on your phone. This screen checks for confirmation every few seconds. Do not start another payment.</Notice>
          ) : expired ? (
            <Panel>
              <BodyText style={{ fontFamily: "DMSans_700Bold", fontSize: 16 }}>This ticket hold has expired</BodyText>
              <BodyText style={{ color: colors.mutedForeground, lineHeight: 19 }}>No payment is due. Return to the event and reserve your tickets again.</BodyText>
              <AppButton label="Back to events" onPress={() => router.replace("/(tabs)")} secondary />
            </Panel>
          ) : order.total === 0 ? (
            <Panel>
              <BodyText style={{ fontFamily: "DMSans_700Bold", fontSize: 16 }}>No payment required</BodyText>
              <BodyText style={{ color: colors.mutedForeground, lineHeight: 19 }}>Claim your free ticket to add it to My tickets.</BodyText>
              <AppButton label="Claim free ticket" onPress={() => void startPayment()} loading={start.isPending} testID="button-claim-free-ticket" />
            </Panel>
          ) : payment.isLoading ? (
            <LoadingState label="Checking mobile-money availability…" />
          ) : payment.isError || !payment.data?.configured ? (
            <Notice tone="warning">{payment.data?.message ?? "Mobile-money availability could not be verified. Your booking is on hold; no payment was taken."}</Notice>
          ) : (
            <Panel>
              <BodyText style={{ fontFamily: "DMSans_700Bold", fontSize: 17 }}>Pay securely with mobile money</BodyText>
              <Field
                label="MTN or Airtel phone number"
                testID="input-payment-phone"
                value={phoneNumber}
                onChangeText={setPhoneNumber}
                placeholder="Example: 0772 123 456"
                keyboardType="phone-pad"
                autoComplete="tel"
                maxLength={20}
              />
              {failed ? <Notice tone="warning">{status.data?.message ?? "The previous payment did not complete. You can try again."}</Notice> : null}
              {paymentError ? <Notice tone="warning">{paymentError}</Notice> : null}
              <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
                <Feather name="shield" size={15} color={colors.primary} />
                <BodyText style={{ flex: 1, color: colors.mutedForeground, fontSize: 12, lineHeight: 18 }}>A payment approval prompt will be sent to this phone. ViTicket never asks for your mobile-money PIN.</BodyText>
              </View>
              <AppButton label={`Pay ${formatUGX(order.total)}`} onPress={() => void startPayment()} disabled={!canPay || !phoneValid} loading={start.isPending} testID="button-pay-tickets" />
              {payment.data.mode === "test" ? <BodyText style={{ color: colors.mutedForeground, textAlign: "center", fontSize: 11 }}>Mobile-money test mode is active; no real money moves.</BodyText> : null}
            </Panel>
          )}
        </>
      ) : null}
    </Page>
  );
}
