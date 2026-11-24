import { useEffect } from "react";
import { Link, useParams } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, CheckCircle2, Clock3, LoaderCircle, ShieldCheck, Smartphone, TriangleAlert } from "lucide-react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import {
  getGetTicketPaymentStatusQueryKey,
  useGetPaymentConfig,
  useGetTicketPaymentStatus,
  useListOrders,
  useStartTicketPayment,
} from "@workspace/api-client-react";
import type { TicketPaymentStatus } from "@workspace/api-client-react";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { EmptyState, ErrorState, Sk } from "@/components/layout";
import { errMsg, refreshAll, ugx, usePageMeta } from "@/lib/viticket";

const phoneSchema = z.object({
  phoneNumber: z.string().trim().min(10, "Enter your Ugandan mobile money number.").max(16, "Enter a valid phone number."),
});
type PhoneValues = z.infer<typeof phoneSchema>;

export default function Checkout() {
  const { id = "" } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const orders = useListOrders();
  const payment = useGetPaymentConfig();
  const status = useGetTicketPaymentStatus(id, {
    query: {
      enabled: !!id,
      queryKey: getGetTicketPaymentStatusQueryKey(id),
      refetchInterval: 5000,
    },
  });
  const start = useStartTicketPayment();
  const form = useForm<PhoneValues>({
    resolver: zodResolver(phoneSchema),
    defaultValues: { phoneNumber: "" },
  });
  const order = orders.data?.find(item => item.id === id);
  usePageMeta("Secure checkout", order ? `Pay ${ugx(order.total)} for ${order.eventTitle}.` : "Secure ticket checkout.");

  useEffect(() => {
    if (status.data?.status === "paid") void refreshAll(qc);
  }, [status.data?.status, qc]);

  const afterStart = (result: TicketPaymentStatus) => {
    qc.setQueryData(getGetTicketPaymentStatusQueryKey(id), result);
    void refreshAll(qc);
  };
  const onSubmit = (values: PhoneValues) => {
    start.mutate({ id, data: values }, { onSuccess: afterStart });
  };
  const claimFree = () => start.mutate({ id, data: {} }, { onSuccess: afterStart });

  const pending = status.data?.status === "initiating" || status.data?.status === "processing";
  const failed = status.data?.status === "failed" || status.data?.status === "cancelled";
  const expired = !order || order.status === "expired" || new Date(order.expiresAt).getTime() <= Date.now();
  const canPay = payment.data?.configured && payment.data.mode !== "unavailable" && !expired && order?.status === "held" &&
    status.data?.status !== "paid" && !pending;

  return (
    <main className="mx-auto max-w-3xl px-4 md:px-8 py-10 md:py-16">
      <Link href="/tickets" className="inline-flex items-center gap-2 text-sm text-[#B9CCBF] hover:text-white" data-testid="link-back-tickets">
        <ArrowLeft className="h-4 w-4" /> My tickets
      </Link>

      {orders.isLoading ? (
        <div className="mt-8 space-y-4"><Sk className="h-20 w-full rounded-xl" /><Sk className="h-80 w-full rounded-xl" /></div>
      ) : orders.isError ? (
        <div className="mt-8"><ErrorState message={errMsg(orders.error, "Your booking could not be loaded.")} onRetry={() => void orders.refetch()} /></div>
      ) : !order ? (
        <div className="mt-8">
          <EmptyState icon={<TriangleAlert className="h-6 w-6" />} title="Booking not found" body="This booking is not available in your account. Check My tickets for its latest status." action={<Link href="/tickets" className="vt-btn vt-primary">Open My tickets</Link>} />
        </div>
      ) : (
        <>
          <section className="vt-surface mt-7 overflow-hidden">
            <div className="border-b border-[#203328] p-6 md:p-8">
              <p className="vt-eyebrow">Secure checkout · Mobile Money</p>
              <h1 className="mt-2 text-3xl font-bold text-[#E7EFE9]" data-testid="text-checkout-title">{order.eventTitle}</h1>
              <p className="mt-2 text-sm text-[#9db4a4]">{order.travel ? `${order.travel.origin} → ${order.travel.destination}` : order.venue}</p>
              <div className="mt-6 grid gap-3 text-sm">
                <div className="flex justify-between gap-4 text-[#B9CCBF]"><span>{order.quantity} × {order.tier} ticket{order.quantity === 1 ? "" : "s"}</span><span>{ugx(order.subtotal)}</span></div>
                {order.discount > 0 && <div className="flex justify-between gap-4 text-[#B9CCBF]"><span>Discount</span><span>−{ugx(order.discount)}</span></div>}
                <div className="mt-2 flex justify-between border-t border-[#203328] pt-4 text-base font-bold text-[#E7EFE9]" data-testid="text-checkout-total">
                  <span>Total due</span><span>{ugx(order.total)}</span>
                </div>
                <p className="mt-2 rounded-lg border border-[#294333] bg-[#0b1510] p-3 text-xs leading-relaxed text-[#9db4a4]" data-testid="text-fee-allocation">
                  {order.serviceFeePercent === 0
                    ? `No ViTicket service fee applies. The organizer receives ${ugx(order.total)} from this sale.`
                    : `ViTicket retains ${order.serviceFeePercent}% (${ugx(order.fee)}) from this sale. It is not added to your total; the organizer receives ${ugx(order.total - order.fee)}.`}
                </p>
              </div>
            </div>

            <div className="p-6 md:p-8">
              {status.isError && (
                <div className="mb-5 rounded-lg border border-amber-300/25 bg-amber-300/[.06] p-4 text-sm text-amber-100" role="alert" data-testid="status-payment-error">
                  {errMsg(status.error, "Payment status could not be checked. Refresh before trying again.")}
                </div>
              )}

              {status.data?.status === "paid" ? (
                <div className="rounded-xl border border-[#22C35D]/30 bg-[#22C35D]/[.07] p-5" role="status" data-testid="status-payment-paid">
                  <div className="flex items-center gap-3 text-[#baf2c7]"><CheckCircle2 className="h-6 w-6" /><h2 className="text-lg font-bold">Payment verified</h2></div>
                  <p className="mt-2 text-sm leading-relaxed text-[#B9CCBF]">{status.data.message}</p>
                  <Link href="/tickets" className="vt-btn vt-primary mt-5">View and download tickets</Link>
                </div>
              ) : pending ? (
                <div className="rounded-xl border border-[#22C35D]/25 bg-[#22C35D]/[.05] p-5" role="status" data-testid="status-payment-pending">
                  <div className="flex items-center gap-3 text-[#baf2c7]"><LoaderCircle className="h-5 w-5 animate-spin" /><h2 className="text-lg font-bold">Approve on your phone</h2></div>
                  <p className="mt-2 text-sm leading-relaxed text-[#B9CCBF]">{status.data?.message}</p>
                  <p className="mt-3 text-xs text-[#7E9A88]">This page checks for confirmation automatically. Do not submit another payment.</p>
                </div>
              ) : expired ? (
                <div className="rounded-xl border border-amber-300/25 bg-amber-300/[.06] p-5 text-amber-100" role="status" data-testid="status-booking-expired">
                  <div className="flex items-center gap-3"><Clock3 className="h-5 w-5" /><h2 className="font-bold">This ticket hold has expired</h2></div>
                  <p className="mt-2 text-sm text-[#d2c9ad]">Reserve your tickets again before making a payment. No payment was started from this page.</p>
                  <Link href={order.travel ? `/travel/${order.eventId}` : `/events/${order.eventId}`} className="vt-btn vt-ghost mt-5">Reserve again</Link>
                </div>
              ) : order.total === 0 ? (
                <div className="rounded-xl border border-[#22C35D]/25 bg-[#22C35D]/[.05] p-5" data-testid="panel-free-ticket">
                  <div className="flex items-center gap-3 text-[#baf2c7]"><CheckCircle2 className="h-5 w-5" /><h2 className="font-bold">No payment required</h2></div>
                  <p className="mt-2 text-sm text-[#B9CCBF]">Claim your free ticket. It will be linked to your verified account email.</p>
                  {start.isError && <p className="mt-3 text-sm text-amber-200" role="alert">{errMsg(start.error)}</p>}
                  <button type="button" className="vt-btn vt-primary mt-5 w-full justify-center" onClick={claimFree} disabled={start.isPending} data-testid="button-claim-free-ticket">
                    {start.isPending ? <><LoaderCircle className="h-4 w-4 animate-spin" />Claiming ticket…</> : "Claim free ticket"}
                  </button>
                </div>
              ) : (
                <>
                  {failed && (
                    <div className="mb-5 rounded-lg border border-amber-300/25 bg-amber-300/[.06] p-4 text-sm text-amber-100" role="status" data-testid="status-payment-failed">
                      {status.data?.message}
                    </div>
                  )}
                  {payment.isLoading ? (
                    <div className="rounded-lg border border-[#203328] p-4 text-sm text-[#B9CCBF]" role="status">Checking mobile-money availability…</div>
                  ) : !payment.data?.configured || payment.isError ? (
                    <div className="rounded-lg border border-amber-300/25 bg-amber-300/[.06] p-5" role="status" data-testid="status-payment-unavailable">
                      <div className="flex items-center gap-3 text-amber-100"><TriangleAlert className="h-5 w-5" /><h2 className="font-bold">Mobile money checkout is unavailable</h2></div>
                      <p className="mt-2 text-sm leading-relaxed text-[#d2c9ad]">{payment.data?.message ?? "We could not verify the mobile-money service. Your booking is still on hold; no payment was taken."}</p>
                    </div>
                  ) : (
                    <Form {...form}>
                      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5">
                        <FormField
                          control={form.control}
                          name="phoneNumber"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel className="text-[#E7EFE9]">MTN or Airtel mobile money number</FormLabel>
                              <FormControl>
                                <div className="relative">
                                  <Smartphone className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7E9A88]" />
                                  <Input {...field} type="tel" autoComplete="tel" placeholder="e.g. 0772 123 456" className="h-12 border-[#294333] bg-[#0b1510] pl-10 text-[#E7EFE9] placeholder:text-[#617768]" data-testid="input-payment-phone" />
                                </div>
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                        <div className="flex items-start gap-2 text-xs leading-relaxed text-[#7E9A88]">
                          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#22C35D]" />
                          A payment approval prompt will be sent to your phone. Your tickets are issued only after the full UGX amount is confirmed.
                        </div>
                        {start.isError && <p className="text-sm text-amber-200" role="alert" data-testid="status-payment-start-error">{errMsg(start.error)}</p>}
                        <button type="submit" className="vt-btn vt-primary w-full justify-center" disabled={!canPay || start.isPending} data-testid="button-pay-tickets">
                          {start.isPending ? <><LoaderCircle className="h-4 w-4 animate-spin" />Starting secure payment…</> : `Pay ${ugx(order.total)}`}
                        </button>
                      </form>
                    </Form>
                  )}
                </>
              )}
            </div>
          </section>
          <p className="mt-4 text-center text-xs text-[#657c6c]">Pay with MTN Mobile Money or Airtel Money. We never ask for your mobile-money PIN. {payment.data?.mode === "test" ? "Mobile-money test mode is active; no real money moves." : ""}</p>
        </>
      )}
    </main>
  );
}
