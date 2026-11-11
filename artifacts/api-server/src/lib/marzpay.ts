export function paymentConfig() {
  return {
    provider: "MarzPay",
    configured: false,
    mode: "unavailable" as const,
    message: "Live MarzPay checkout is not available yet. No payment has been taken.",
  };
}
