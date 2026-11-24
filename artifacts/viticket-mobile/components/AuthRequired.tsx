import React from "react";
import { useRouter } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { AppButton, BodyText, EmptyState } from "@/components/ui";
import { useColors } from "@/hooks/useColors";

export function AuthRequired({ title = "Your tickets, in one place", message = "Sign in to reserve tickets, view your purchases, and keep events saved to your account." }: {
  title?: string;
  message?: string;
}) {
  const router = useRouter();
  const colors = useColors();
  return (
    <EmptyState
      icon="user"
      title={title}
      message={message}
      action={
        <>
          <AppButton label="Sign in" onPress={() => router.push("/auth/sign-in")} icon={<Feather name="log-in" size={16} color={colors.primaryForeground} />} />
          <BodyText style={{ color: colors.mutedForeground, textAlign: "center", fontSize: 12 }}>New to ViTicket? Create an account from the sign-in screen.</BodyText>
        </>
      }
    />
  );
}
