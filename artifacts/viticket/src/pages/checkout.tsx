import { ArrowLeft, ShieldAlert } from "lucide-react";
import { Link } from "wouter";
import { useGetPaymentConfig } from "@workspace/api-client-react";
import { usePageMeta } from "@/lib/viticket";

export default function Checkout() {
  usePageMeta("Checkout", "Secure ticket checkout status.");
  const payment = useGetPaymentConfig();

  return (
    <main className="mx-auto max-w-3xl px-4 md:px-8 py-16">
      <Link href="/events" className="inline-flex items-center gap-2 text-sm text-[#B9CCBF] hover:text-white">
        <ArrowLeft className="h-4 w-4" /> Back to events
      </Link>
      <section className="vt-surface mt-8 p-6 md:p-10">
        <div className="grid h-12 w-12 place-items-center rounded-full border border-amber-300/20 bg-amber-300/[.07] text-amber-200">
          <ShieldAlert className="h-6 w-6" />
        </div>
        <p className="vt-eyebrow mt-6">Secure checkout</p>
        <h1 className="mt-2 text-3xl font-bold text-[#E7EFE9]">Ticket checkout is temporarily unavailable</h1>
        <p className="mt-4 max-w-xl leading-relaxed text-[#B9CCBF]">
          We can’t verify live payment processing yet. No ticket will be issued and no payment has been taken.
          Please return when checkout is available.
        </p>
        {payment.isError && (
          <p className="mt-4 text-sm text-amber-200" role="status">
            Payment status could not be checked. Please try again later.
          </p>
        )}
        <Link href="/events" className="vt-btn vt-primary mt-7">Browse events</Link>
      </section>
    </main>
  );
}
