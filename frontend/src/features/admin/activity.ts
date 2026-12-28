import { useInfiniteQuery } from "@tanstack/react-query";
import { apiFetch } from "../../shared/api";

export type ActivityEntry = {
  id: string;
  at: string;
  admin: { name: string };
  action:
    | "create-company"
    | "rename-company"
    | "suspend-company"
    | "reactivate-company"
    | "add-staff"
    | "disable-staff"
    | "enable-staff"
    | "reset-password";
  company: { name: string };
  account?: { username: string };
  confirmed: boolean; // false when nobody can say whether the change was made
};

type Page = { entries: ActivityEntry[]; next: string | null };

export function useActivity() {
  return useInfiniteQuery({
    queryKey: ["activity"],
    gcTime: 0, // read again on every visit
    initialPageParam: null as string | null,
    getNextPageParam: (last: Page) => last.next,
    queryFn: async ({ pageParam }): Promise<Page> => {
      const older = pageParam === null ? "" : `?before=${encodeURIComponent(pageParam)}`;
      const res = await apiFetch(`/api/admin/activity${older}`);
      if (!res.ok) throw new Error(`activity ${res.status}`);
      const page = (await res.json()) as Page;
      if (!Array.isArray(page.entries)) throw new Error("unexpected response");
      return page;
    },
  });
}
