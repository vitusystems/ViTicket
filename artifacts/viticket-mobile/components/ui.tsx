import React from "react";
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useColors } from "@/hooks/useColors";
import { errorMessage } from "@/lib/format";

type TextProps = React.PropsWithChildren<{
  style?: object;
  numberOfLines?: number;
  testID?: string;
}>;

export function BodyText({ children, style, numberOfLines, testID }: TextProps) {
  const colors = useColors();
  return (
    <Text numberOfLines={numberOfLines} testID={testID} style={[styles.body, { color: colors.foreground }, style]}>
      {children}
    </Text>
  );
}

export function Eyebrow({ children, style }: TextProps) {
  const colors = useColors();
  return <Text style={[styles.eyebrow, { color: colors.primary }, style]}>{children}</Text>;
}

export function Page({ children, tabs = false, contentStyle, scroll = true }: React.PropsWithChildren<{
  tabs?: boolean;
  contentStyle?: object;
  scroll?: boolean;
}>) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const top = Platform.OS === "web" ? 78 : Math.max(insets.top, 12) + 18;
  const bottom = Platform.OS === "web" ? (tabs ? 116 : 28) : Math.max(insets.bottom, 18) + 20;
  const content = <View style={[styles.pageContent, { paddingTop: top, paddingBottom: bottom }, contentStyle]}>{children}</View>;
  return scroll
    ? <ScrollView
        style={{ flex: 1, backgroundColor: colors.background }}
        contentContainerStyle={{ flexGrow: 1 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >{content}</ScrollView>
    : <View style={{ flex: 1, backgroundColor: colors.background }}>{content}</View>;
}

export function BrandHeader({ right }: { right?: React.ReactNode }) {
  const colors = useColors();
  return (
    <View style={styles.brandHeader}>
      <View style={styles.brandLeft}>
        <Image source={require("../assets/images/icon.png")} style={styles.brandIcon} />
        <Text style={[styles.brandName, { color: colors.foreground }]}>ViTicket</Text>
      </View>
      {right ?? <View style={styles.headerMark}><Feather name="map-pin" size={15} color={colors.primary} /><BodyText style={styles.headerLocation}>UG</BodyText></View>}
    </View>
  );
}

export function Heading({ eyebrow, title, subtitle }: { eyebrow?: string; title: string; subtitle?: string }) {
  const colors = useColors();
  return (
    <View style={styles.heading}>
      {eyebrow ? <Eyebrow>{eyebrow}</Eyebrow> : null}
      <BodyText style={styles.title}>{title}</BodyText>
      {subtitle ? <BodyText style={[styles.subtitle, { color: colors.mutedForeground }]}>{subtitle}</BodyText> : null}
    </View>
  );
}

export function Panel({ children, style }: React.PropsWithChildren<{ style?: object }>) {
  const colors = useColors();
  return <View style={[styles.panel, { backgroundColor: colors.card, borderColor: colors.border }, style]}>{children}</View>;
}

export function AppButton({
  label,
  onPress,
  disabled = false,
  secondary = false,
  destructive = false,
  icon,
  testID,
  loading = false,
  style,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  secondary?: boolean;
  destructive?: boolean;
  icon?: React.ReactNode;
  testID?: string;
  loading?: boolean;
  style?: object;
}) {
  const colors = useColors();
  const backgroundColor = destructive ? colors.destructive : secondary ? colors.secondary : colors.primary;
  const foregroundColor = destructive ? colors.destructiveForeground : secondary ? colors.foreground : colors.primaryForeground;
  return (
    <Pressable
      accessibilityRole="button"
      testID={testID}
      disabled={disabled || loading}
      onPress={() => {
        void Haptics.selectionAsync();
        onPress();
      }}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor, opacity: disabled || loading ? 0.48 : pressed ? 0.82 : 1 },
        secondary && { borderWidth: 1, borderColor: colors.border },
        style,
      ]}
    >
      {loading ? <ActivityIndicator size="small" color={foregroundColor} /> : icon}
      <Text style={[styles.buttonText, { color: foregroundColor }]}>{label}</Text>
    </Pressable>
  );
}

export function IconButton({ icon, label, onPress, active = false, testID }: {
  icon: keyof typeof Feather.glyphMap;
  label: string;
  onPress: () => void;
  active?: boolean;
  testID?: string;
}) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
      onPress={() => {
        void Haptics.selectionAsync();
        onPress();
      }}
      style={[styles.iconButton, { backgroundColor: active ? colors.primary : colors.muted, borderColor: colors.border }]}
    >
      <Feather name={icon} size={17} color={active ? colors.primaryForeground : colors.foreground} />
    </Pressable>
  );
}

export function Field({ label, inputStyle, ...props }: TextInputProps & { label?: string; inputStyle?: object }) {
  const colors = useColors();
  return (
    <View style={styles.fieldWrap}>
      {label ? <BodyText style={styles.fieldLabel}>{label}</BodyText> : null}
      <TextInput
        placeholderTextColor={colors.mutedForeground}
        {...props}
        style={[styles.field, { backgroundColor: colors.muted, borderColor: colors.border, color: colors.foreground }, inputStyle]}
      />
    </View>
  );
}

export function Chip({ label, selected, onPress, disabled = false }: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  disabled?: boolean;
}) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[styles.chip, { backgroundColor: selected ? colors.primary : colors.muted, borderColor: selected ? colors.primary : colors.border }]}
    >
      <Text style={[styles.chipText, { color: selected ? colors.primaryForeground : colors.foreground }]}>{label}</Text>
    </Pressable>
  );
}

export function ChipRow({ children }: React.PropsWithChildren) {
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>{children}</ScrollView>;
}

export function Notice({ children, tone = "muted" }: React.PropsWithChildren<{ tone?: "muted" | "warning" | "success" }>) {
  const colors = useColors();
  const color = tone === "warning" ? colors.warning : tone === "success" ? colors.primary : colors.mutedForeground;
  return <View style={[styles.notice, { borderColor: colors.border, backgroundColor: colors.muted }]}><BodyText style={{ color, fontSize: 13, lineHeight: 19 }}>{children}</BodyText></View>;
}

export function SectionHeading({ title, action }: { title: string; action?: React.ReactNode }) {
  return <View style={styles.sectionRow}><BodyText style={styles.sectionTitle}>{title}</BodyText>{action}</View>;
}

export function LoadingState({ label = "Loading…" }: { label?: string }) {
  const colors = useColors();
  return <View style={styles.state}><ActivityIndicator color={colors.primary} /><BodyText style={styles.stateText}>{label}</BodyText></View>;
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const colors = useColors();
  return (
    <Panel style={styles.statePanel}>
      <Feather name="alert-circle" size={22} color={colors.destructive} />
      <BodyText style={styles.stateTitle}>That didn’t load</BodyText>
      <BodyText style={styles.stateText}>{errorMessage(error)}</BodyText>
      <AppButton label="Try again" onPress={onRetry} secondary style={styles.retryButton} />
    </Panel>
  );
}

export function EmptyState({ icon = "calendar", title, message, action }: {
  icon?: keyof typeof Feather.glyphMap;
  title: string;
  message: string;
  action?: React.ReactNode;
}) {
  const colors = useColors();
  return (
    <Panel style={styles.empty}>
      <Feather name={icon} size={24} color={colors.mutedForeground} />
      <BodyText style={styles.stateTitle}>{title}</BodyText>
      <BodyText style={[styles.stateText, { color: colors.mutedForeground }]}>{message}</BodyText>
      {action}
    </Panel>
  );
}

export function InlineLink({ label, onPress }: { label: string; onPress: () => void }) {
  const colors = useColors();
  return <Pressable accessibilityRole="link" onPress={onPress}><Text style={[styles.inlineLink, { color: colors.primary }]}>{label}</Text></Pressable>;
}

const styles = StyleSheet.create({
  pageContent: { paddingHorizontal: 18, gap: 18 },
  brandHeader: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  brandLeft: { flexDirection: "row", alignItems: "center", gap: 9 },
  brandIcon: { width: 32, height: 32, borderRadius: 4 },
  brandName: { fontFamily: "DMSans_700Bold", fontSize: 17, letterSpacing: -0.4 },
  headerMark: { flexDirection: "row", alignItems: "center", gap: 5 },
  headerLocation: { fontFamily: "DMSans_600SemiBold", fontSize: 12 },
  heading: { gap: 4 },
  eyebrow: { fontFamily: "DMSans_700Bold", fontSize: 10, letterSpacing: 1.5, textTransform: "uppercase" },
  body: { fontFamily: "DMSans_400Regular", fontSize: 14 },
  title: { fontFamily: "DMSans_700Bold", fontSize: 26, letterSpacing: -0.7, lineHeight: 32 },
  subtitle: { fontSize: 13, lineHeight: 19 },
  panel: { borderWidth: 1, borderRadius: 7, padding: 15, gap: 10 },
  button: { minHeight: 46, paddingHorizontal: 16, borderRadius: 6, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 9 },
  buttonText: { fontFamily: "DMSans_700Bold", fontSize: 14 },
  iconButton: { width: 39, height: 39, borderWidth: 1, borderRadius: 6, alignItems: "center", justifyContent: "center" },
  fieldWrap: { gap: 7 },
  fieldLabel: { fontFamily: "DMSans_600SemiBold", fontSize: 13 },
  field: { minHeight: 48, borderWidth: 1, borderRadius: 6, paddingHorizontal: 13, fontFamily: "DMSans_400Regular", fontSize: 15 },
  chipRow: { gap: 8, paddingRight: 18 },
  chip: { minHeight: 34, borderWidth: 1, borderRadius: 6, paddingHorizontal: 12, justifyContent: "center" },
  chipText: { fontFamily: "DMSans_600SemiBold", fontSize: 12 },
  notice: { borderWidth: 1, borderRadius: 6, padding: 12 },
  sectionRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  sectionTitle: { fontFamily: "DMSans_700Bold", fontSize: 18 },
  state: { paddingVertical: 34, alignItems: "center", justifyContent: "center", gap: 12 },
  statePanel: { alignItems: "center", paddingVertical: 26 },
  stateTitle: { fontFamily: "DMSans_700Bold", fontSize: 17, textAlign: "center" },
  stateText: { fontSize: 13, textAlign: "center", lineHeight: 19 },
  retryButton: { minWidth: 132, marginTop: 4 },
  empty: { alignItems: "center", paddingVertical: 28 },
  inlineLink: { fontFamily: "DMSans_700Bold", fontSize: 13 },
});
