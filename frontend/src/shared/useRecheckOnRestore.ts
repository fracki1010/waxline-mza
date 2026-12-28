import { useQueryClient, type QueryKey } from "@tanstack/react-query";
import { useEffect } from "react";

// A page restored from the back/forward cache may show a session that ended meanwhile.
// `sessionKey` must be a constant, not an array built on each render.
export function useRecheckOnRestore(sessionKey: QueryKey): void {
  const client = useQueryClient();
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) void client.invalidateQueries({ queryKey: sessionKey });
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, [client, sessionKey]);
}
