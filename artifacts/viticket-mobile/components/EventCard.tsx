import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import type { Event } from "@workspace/api-client-react";
import { useColors } from "@/hooks/useColors";
import { formatDate, formatTime, formatUGX, imageUrl } from "@/lib/format";
import { useSavedEvents } from "@/lib/saved-events";
import { BodyText } from "@/components/ui";

export function EventCard({ event }: { event: Event }) {
  const colors = useColors();
  const router = useRouter();
  const saved = useSavedEvents();
  const low = event.remaining > 0 && event.remaining <= Math.max(10, event.capacity * 0.1);
  const soldOut = event.remaining <= 0;

  return (
    <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Open ${event.title}`}
        testID={`card-event-${event.id}`}
        onPress={() => router.push({ pathname: "/event/[id]", params: { id: event.id } })}
        style={({ pressed }) => [{ opacity: pressed ? 0.9 : 1 }]}
      >
        <View style={styles.imageFrame}>
          <Image
            source={imageUrl(event.image) ?? imageUrl("/images/rooftop.webp")}
            contentFit="cover"
            transition={180}
            style={StyleSheet.absoluteFill}
            accessibilityLabel={event.title}
          />
          <LinearGradient
            colors={[colors.imageGradientStart, colors.imageGradientMid, colors.imageGradientEnd]}
            locations={[0, 0.42, 1]}
            style={StyleSheet.absoluteFill}
          />
          <View style={styles.imageTop}>
            <View style={[styles.datePill, { backgroundColor: colors.imagePill, borderColor: colors.imagePillBorder }]}>
              <Text style={[styles.month, { color: colors.primary }]}>{formatDate(event.startsAt, { month: "short" }).toUpperCase()}</Text>
              <Text style={[styles.day, { color: colors.onImage }]}>{formatDate(event.startsAt, { day: "numeric" })}</Text>
            </View>
          </View>
          <View style={styles.imageDetails}>
            <Text style={[styles.category, { color: colors.onImageAccent }]}>{event.category}{event.seated ? "  ·  SEATED" : ""}</Text>
            <Text style={[styles.title, { color: colors.onImage }]} numberOfLines={2}>{event.title}</Text>
            <View style={styles.meta}>
              <Feather name="map-pin" size={13} color={colors.onImageMuted} />
              <BodyText numberOfLines={1} style={styles.metaText}>{event.venue}, {event.city}</BodyText>
              <Text style={[styles.dot, { color: colors.onImageSubtle }]}>·</Text>
              <BodyText style={styles.metaText}>{formatTime(event.startsAt)}</BodyText>
            </View>
            <View style={styles.bottomRow}>
              <Text style={[styles.price, { color: colors.onImage }]}><Text style={[styles.from, { color: colors.onImageMuted }]}>from </Text>{formatUGX(event.price)}</Text>
              {soldOut ? <Text style={[styles.soldOut, { color: colors.destructive }]}>Sold out</Text> : low ? <Text style={[styles.lowStock, { color: colors.warning }]}>{event.remaining} left</Text> : null}
            </View>
          </View>
        </View>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={saved.isSaved(event.id) ? "Remove saved event" : "Save event"}
        testID={`button-save-${event.id}`}
        onPress={() => void saved.toggle(event.id)}
        style={[styles.saveButton, { borderColor: saved.isSaved(event.id) ? colors.primary : colors.imagePillBorder, backgroundColor: saved.isSaved(event.id) ? colors.primary : colors.imagePill }]}
      >
        <Feather name="heart" size={17} color={saved.isSaved(event.id) ? colors.primaryForeground : colors.onImage} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 7, overflow: "hidden", position: "relative" },
  imageFrame: { height: 278, position: "relative" },
  imageTop: { position: "absolute", top: 12, left: 12 },
  saveButton: { position: "absolute", top: 12, right: 12, width: 39, height: 39, alignItems: "center", justifyContent: "center", borderRadius: 6, borderWidth: 1 },
  datePill: { alignItems: "center", minWidth: 48, paddingVertical: 6, paddingHorizontal: 8, borderWidth: 1, borderRadius: 5 },
  month: { fontFamily: "DMSans_700Bold", fontSize: 10, letterSpacing: 1 },
  day: { fontFamily: "DMSans_700Bold", fontSize: 18, lineHeight: 22 },
  imageDetails: { position: "absolute", left: 14, right: 14, bottom: 13, gap: 5 },
  category: { fontFamily: "DMSans_700Bold", fontSize: 10, letterSpacing: 1.2, textTransform: "uppercase" },
  title: { fontFamily: "DMSans_700Bold", fontSize: 20, letterSpacing: -0.35, lineHeight: 25 },
  meta: { flexDirection: "row", alignItems: "center", gap: 5 },
  metaText: { fontSize: 12, flexShrink: 1 },
  dot: {},
  bottomRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 5 },
  price: { fontFamily: "DMSans_700Bold", fontSize: 13 },
  from: { fontFamily: "DMSans_400Regular" },
  soldOut: { fontFamily: "DMSans_600SemiBold", fontSize: 11 },
  lowStock: { fontFamily: "DMSans_600SemiBold", fontSize: 11 },
});
