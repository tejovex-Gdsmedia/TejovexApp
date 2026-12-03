import { Href, router } from "expo-router";

/** Goes back, or to `fallback` when the page was opened directly or reloaded. */
export function goBack(fallback: Href) {
  if (router.canGoBack()) router.back();
  else router.replace(fallback);
}
