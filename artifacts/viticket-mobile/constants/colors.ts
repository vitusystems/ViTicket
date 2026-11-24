/**
 * Semantic design tokens for the mobile app.
 *
 * These tokens mirror the naming conventions used in web artifacts (index.css)
 * so that multi-artifact projects share a cohesive visual identity.
 *
 * Replace the placeholder values below with values that match the project's
 * brand. If a sibling web artifact exists, read its index.css and convert the
 * HSL values to hex so both artifacts use the same palette.
 *
 * To add dark mode, add a `dark` key with the same token names.
 * The useColors() hook will automatically pick it up.
 */

const colors = {
  light: {
    text: "#E7EFE9",
    tint: "#22C35D",
    background: "#0B1410",
    foreground: "#E7EFE9",
    card: "#111D17",
    cardForeground: "#E7EFE9",
    primary: "#22C35D",
    primaryForeground: "#06110A",
    secondary: "#1E3A24",
    secondaryForeground: "#E7EFE9",
    muted: "#17251D",
    mutedForeground: "#7E9A88",
    accent: "#1E3A24",
    accentForeground: "#E7EFE9",
    destructive: "#E46E65",
    destructiveForeground: "#160A09",
    border: "#203328",
    input: "#203328",
    warning: "#E6BB69",
    onImage: "#F5F8F5",
    onImageMuted: "#C1D0C6",
    onImageAccent: "#B4E6C2",
    onImageSubtle: "#6D8474",
    imagePill: "rgba(11,20,16,0.84)",
    imagePillBorder: "rgba(255,255,255,0.16)",
    imageGradientStart: "rgba(7,15,10,0.02)",
    imageGradientMid: "rgba(7,15,10,0.2)",
    imageGradientEnd: "rgba(7,15,10,0.96)",
    imageGradientDetailEnd: "rgba(7,15,10,0.88)",
    overlay: "rgba(11,20,16,0.78)",
    overlayScrim: "rgba(0,0,0,0.5)",
    ticketQrInk: "#0B1410",
    ticketQrSurface: "#FFFFFF",
    pdfInk: "#17231b",
    pdfBorder: "#b9cbbd",
    pdfAccent: "#16843d",
    pdfMuted: "#64766a",
    pdfRule: "#d9e2dc",
  },
  dark: {
    text: "#E7EFE9",
    tint: "#22C35D",
    background: "#0B1410",
    foreground: "#E7EFE9",
    card: "#111D17",
    cardForeground: "#E7EFE9",
    primary: "#22C35D",
    primaryForeground: "#06110A",
    secondary: "#1E3A24",
    secondaryForeground: "#E7EFE9",
    muted: "#17251D",
    mutedForeground: "#7E9A88",
    accent: "#1E3A24",
    accentForeground: "#E7EFE9",
    destructive: "#E46E65",
    destructiveForeground: "#160A09",
    border: "#203328",
    input: "#203328",
    warning: "#E6BB69",
    onImage: "#F5F8F5",
    onImageMuted: "#C1D0C6",
    onImageAccent: "#B4E6C2",
    onImageSubtle: "#6D8474",
    imagePill: "rgba(11,20,16,0.84)",
    imagePillBorder: "rgba(255,255,255,0.16)",
    imageGradientStart: "rgba(7,15,10,0.02)",
    imageGradientMid: "rgba(7,15,10,0.2)",
    imageGradientEnd: "rgba(7,15,10,0.96)",
    imageGradientDetailEnd: "rgba(7,15,10,0.88)",
    overlay: "rgba(11,20,16,0.78)",
    overlayScrim: "rgba(0,0,0,0.5)",
    ticketQrInk: "#0B1410",
    ticketQrSurface: "#FFFFFF",
    pdfInk: "#17231b",
    pdfBorder: "#b9cbbd",
    pdfAccent: "#16843d",
    pdfMuted: "#64766a",
    pdfRule: "#d9e2dc",
  },

  radius: 6,
};

export default colors;
