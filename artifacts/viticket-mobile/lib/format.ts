export function formatUGX(value: number | null | undefined): string {
  return `UGX ${Math.round(value ?? 0).toLocaleString("en-UG")}`;
}

export function formatDate(value: string | Date, options: Intl.DateTimeFormatOptions = {
  weekday: "short",
  day: "numeric",
  month: "short",
}): string {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime())
    ? "Date to be announced"
    : date.toLocaleDateString("en-UG", options);
}

export function formatTime(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleTimeString("en-UG", { hour: "2-digit", minute: "2-digit" });
}

export function imageUrl(source?: string | null): string | undefined {
  if (!source) return undefined;
  if (/^https?:\/\//i.test(source)) return source;
  const domain = process.env.EXPO_PUBLIC_DOMAIN?.replace(/^https?:\/\//i, "").replace(/\/+$/, "");
  if (!domain) return undefined;
  return `https://${domain}${source.startsWith("/") ? "" : "/"}${source}`;
}

export function errorMessage(error: unknown, fallback = "Something went wrong. Please try again."): string {
  const body = (error as { data?: { error?: unknown; detail?: unknown } } | null)?.data;
  if (typeof body?.error === "string") return body.error;
  if (typeof body?.detail === "string") return body.detail;
  if (error instanceof Error && error.message) {
    return error.message.replace(/^HTTP \d+[^:]*:\s*/, "");
  }
  return fallback;
}

export function safeReturnTo(value: string | string[] | undefined, fallback = "/(tabs)"): string {
  const candidate = Array.isArray(value) ? value[0] : value;
  return candidate?.startsWith("/") && !candidate.startsWith("//") ? candidate : fallback;
}
