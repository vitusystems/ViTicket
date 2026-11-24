import React, { useEffect, useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, TextInput, View } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Feather } from "@expo/vector-icons";
import { useGetDiscovery, useListEvents } from "@workspace/api-client-react";
import type { Event } from "@workspace/api-client-react";
import { EventCard } from "@/components/EventCard";
import { AppButton, BodyText, BrandHeader, Chip, ChipRow, EmptyState, ErrorState, Eyebrow, Heading, LoadingState, Notice, Page, SectionHeading } from "@/components/ui";
import { useColors } from "@/hooks/useColors";
import { formatDate, formatUGX, imageUrl } from "@/lib/format";
import { useRouter } from "expo-router";

function FeaturedEvent({ event, index, count }: { event: Event; index: number; count: number }) {
  const colors = useColors();
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Featured event: ${event.title}`}
      testID={`featured-event-${event.id}`}
      onPress={() => router.push({ pathname: "/event/[id]", params: { id: event.id } })}
      style={{ height: 265, overflow: "hidden", borderRadius: 7, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border }}
    >
      <Image source={imageUrl(event.image) ?? imageUrl("/images/rooftop.webp")} contentFit="cover" transition={200} style={{ width: "100%", height: "100%" }} />
      <LinearGradient colors={[colors.imageGradientStart, colors.imageGradientMid, colors.imageGradientEnd]} locations={[0, 0.4, 1]} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }} />
      <View style={{ position: "absolute", left: 16, right: 16, bottom: 16, gap: 6 }}>
        <Text style={{ color: colors.onImageAccent, fontFamily: "DMSans_700Bold", fontSize: 10, letterSpacing: 1.4, textTransform: "uppercase" }}>{formatDate(event.startsAt)} · {event.category}</Text>
        <Text numberOfLines={2} style={{ color: colors.onImage, fontFamily: "DMSans_700Bold", fontSize: 24, lineHeight: 29, letterSpacing: -0.6 }}>{event.title}</Text>
        <Text numberOfLines={1} style={{ color: colors.onImageMuted, fontFamily: "DMSans_400Regular", fontSize: 12 }}>{event.venue}, {event.city}  ·  From {formatUGX(event.price)}</Text>
        {count > 1 ? <View style={{ flexDirection: "row", gap: 5, paddingTop: 2 }}>{Array.from({ length: count }, (_, dot) => <View key={dot} style={{ width: dot === index ? 18 : 5, height: 5, borderRadius: 3, backgroundColor: dot === index ? colors.primary : colors.imagePillBorder }} />)}</View> : null}
      </View>
    </Pressable>
  );
}

export default function DiscoverScreen() {
  const colors = useColors();
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [city, setCity] = useState("");
  const [heroIndex, setHeroIndex] = useState(0);
  const discovery = useGetDiscovery({ query: { refetchInterval: 30000 } });
  const eventsQuery = useListEvents(
    { search: search.trim() || undefined, category: category || undefined, city: city || undefined },
    { query: { refetchInterval: 30000 } },
  );
  const events = eventsQuery.data ?? [];
  const featured = events.slice(0, 5);
  const categories = Array.from(new Set([...(discovery.data?.categories ?? []), ...events.map((event) => event.category)])).filter(Boolean);
  const cities = Array.from(new Set([...(discovery.data?.cities ?? []), ...events.map((event) => event.city)])).filter(Boolean);

  useEffect(() => {
    setHeroIndex((current) => Math.min(current, Math.max(0, featured.length - 1)));
  }, [featured.length]);

  useEffect(() => {
    if (featured.length < 2) return;
    const timer = setInterval(() => setHeroIndex((current) => (current + 1) % featured.length), 5000);
    return () => clearInterval(timer);
  }, [featured.length]);

  return (
    <Page tabs>
      <BrandHeader />
      <View style={{ gap: 4 }}>
        <Eyebrow>Uganda · Live events</Eyebrow>
        <Heading title="Find your next night out" subtitle="Discover events, reserve your spot, and carry your ticket with you." />
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderRadius: 6, borderColor: colors.border, backgroundColor: colors.muted, paddingHorizontal: 13 }}>
        <Feather name="search" size={17} color={colors.mutedForeground} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search events, venues, or cities"
          placeholderTextColor={colors.mutedForeground}
          autoCapitalize="none"
          returnKeyType="search"
          testID="input-event-search"
          style={{ minHeight: 48, flex: 1, color: colors.foreground, fontFamily: "DMSans_400Regular", fontSize: 14 }}
        />
        {search ? <Pressable accessibilityLabel="Clear search" onPress={() => setSearch("")}><Feather name="x" size={17} color={colors.mutedForeground} /></Pressable> : null}
      </View>
      {eventsQuery.isLoading && !eventsQuery.data ? <LoadingState label="Finding live events…" /> : null}
      {eventsQuery.isError && !eventsQuery.data ? <ErrorState error={eventsQuery.error} onRetry={() => void eventsQuery.refetch()} /> : null}
      {featured.length > 0 ? <FeaturedEvent event={featured[heroIndex] ?? featured[0]} index={heroIndex} count={featured.length} /> : null}

      <View style={{ gap: 8 }}>
        <SectionHeading title="Categories" />
        <ChipRow>
          <Chip label="All" selected={!category} onPress={() => setCategory("")} />
          {categories.map((item) => <Chip key={item} label={item} selected={category === item} onPress={() => setCategory(category === item ? "" : item)} />)}
        </ChipRow>
      </View>
      {cities.length > 0 ? (
        <View style={{ gap: 8 }}>
          <SectionHeading title="Cities" />
          <ChipRow>
            <Chip label="All Uganda" selected={!city} onPress={() => setCity("")} />
            {cities.map((item) => <Chip key={item} label={item} selected={city === item} onPress={() => setCity(city === item ? "" : item)} />)}
          </ChipRow>
        </View>
      ) : null}

      <View style={{ gap: 12 }}>
        <SectionHeading title={search || category || city ? "Matching events" : "All events"} />
        {eventsQuery.isLoading && !eventsQuery.data ? <LoadingState /> : null}
        {eventsQuery.isError && !eventsQuery.data ? <ErrorState error={eventsQuery.error} onRetry={() => void eventsQuery.refetch()} /> : null}
        {!eventsQuery.isLoading && !eventsQuery.isError && events.length === 0 ? (
          <EmptyState
            icon="calendar"
            title={search || category || city ? "No events match those filters" : "No live events right now"}
            message={search || category || city ? "Try a different keyword, category, or city." : "New events will appear here when organizers publish them."}
            action={search || category || city ? <AppButton label="Clear filters" secondary onPress={() => { setSearch(""); setCategory(""); setCity(""); }} /> : undefined}
          />
        ) : null}
        {events.map((event) => <EventCard key={event.id} event={event} />)}
        {eventsQuery.isFetching && eventsQuery.data?.length ? <LoadingState label="Updating event listings…" /> : null}
      </View>

      <Notice>Travel &amp; tours booking is coming soon. Event discovery and ticket checkout are available now.</Notice>
      {discovery.isError ? <BodyText style={{ color: colors.mutedForeground, fontSize: 11 }}>Discovery suggestions are unavailable; the event list is still shown.</BodyText> : null}
    </Page>
  );
}
