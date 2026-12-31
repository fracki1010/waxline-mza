import { useEffect, useState } from "react";

export const UPDATE_CHECK_MS = 30 * 60_000;

// The start page names files with their content in the name. When the server's page names one that
// this page did not load, a newer version was released.
export async function isNewVersionOut(): Promise<boolean> {
  try {
    const res = await fetch("/", { cache: "no-store" });
    if (!res.ok) return false;
    const files = (await res.text()).match(/\/assets\/[^"']+/g) ?? [];
    return files.some((file) => !document.querySelector(`[src="${file}"], [href="${file}"]`));
  } catch {
    return false; // no connection: asked again later
  }
}

// Asks on opening, on coming back to the app and on a slow timer, until there is something new.
export function useNewVersion(): boolean {
  const [found, setFound] = useState(false);
  useEffect(() => {
    if (found) return;
    let left = false;
    const check = async () => {
      if (document.visibilityState !== "visible") return;
      if ((await isNewVersionOut()) && !left) setFound(true);
    };
    void check();
    const timer = setInterval(check, UPDATE_CHECK_MS);
    document.addEventListener("visibilitychange", check);
    return () => {
      left = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [found]);
  return found;
}
