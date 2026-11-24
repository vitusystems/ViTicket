import React from "react";
import { View } from "react-native";
import { useListEvents } from "@workspace/api-client-react";
import { useAuth } from "@clerk/expo";
import { useSavedEvents } from "@/lib/saved-events";
import { AppButton, BrandHeader, EmptyState, ErrorState, Heading, LoadingState, Page, Notice } from "@/components/ui";
import { EventCard } from "@/components/EventCard";
import { AuthRequired } from "@/components/AuthRequired";
import { useRouter } from "expo-router";

export default function SavedScreen() {
  const { isSignedIn } = useAuth();
  const saved = useSavedEvents();
  const router = useRouter();
  const eventsQuery = useListEvents(undefined, { query: { enabled: Boolean(isSignedIn) } });
  const savedEvents = eventsQuery.data?.filter((event) => saved.savedIds.includes(event.id)) ?? [];

  return (
    <Page tabs>
      <BrandHeader />
      <Heading eyebrow="Your shortlist" title="Saved events" subtitle="Keep the nights you’re considering close by." />
      {!isSignedIn ? <AuthRequired title="Save events to your account" message="Sign in to keep your shortlist available with your ViTicket account." /> : null}
      {saved.error ? <Notice tone="warning">{saved.error}</Notice> : null}
      {isSignedIn && eventsQuery.isLoading ? <LoadingState label="Loading your saved events…" /> : null}
      {isSignedIn && eventsQuery.isError ? <ErrorState error={eventsQuery.error} onRetry={() => void eventsQuery.refetch()} /> : null}
      {isSignedIn && !eventsQuery.isLoading && !eventsQuery.isError && savedEvents.length === 0 ? (
        <EmptyState
          icon="heart"
          title="No saved events yet"
          message="Tap the heart on any listing to add it here. Your saved list stays on this device and is linked to your signed-in account."
          action={<AppButton label="Explore events" onPress={() => router.replace("/(tabs)")} />}
        />
      ) : null}
      {isSignedIn ? <View style={{ gap: 14 }}>{savedEvents.map((event) => <EventCard key={event.id} event={event} />)}</View> : null}
    </Page>
  );
}
