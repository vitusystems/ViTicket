---
name: Expo preview API routing
description: Replit's Expo browser preview can reach the shared API on its own host, avoiding cross-origin browser requests.
---

Use `REPLIT_EXPO_DEV_DOMAIN` as the API host for the Expo browser preview. Its `/api/*` paths route to the shared API, while requests to the main web app domain are cross-origin from the Expo preview and can fail because the API does not allow that browser preflight. Keep the main app domain separately for event image URLs. For production builds, use the app's published domain as the API host.

**Why:** Expo's preview browser runs on a distinct host; sending its API calls to the web app domain caused fetch failures. Same-origin routing avoids broadening API CORS access.

**How to apply:** Set the Expo development API domain to `REPLIT_EXPO_DEV_DOMAIN`, keep `EXPO_PUBLIC_DOMAIN` for app assets, and configure production API requests to the published app domain.
