import React from "react";
import { useRouter } from "expo-router";
import { AppButton, EmptyState, Page } from "@/components/ui";

export default function NotFoundScreen() {
  const router = useRouter();
  return (
    <Page>
      <EmptyState title="This screen isn’t available" message="The link may have changed or the page may no longer exist." action={<AppButton label="Back to ViTicket" onPress={() => router.replace("/(tabs)")} />} />
    </Page>
  );
}
