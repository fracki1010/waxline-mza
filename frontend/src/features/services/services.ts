import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "../../shared/api";
import { refusalOf } from "../../shared/apiRefusal";
import { requireOnline } from "../../shared/offlineWrite";

export interface RecipeLineView {
  productId: string;
  mode: "direct" | "vehicles";
  amount: string | null; // product units per job; null while it cannot be computed
  counts?: Record<string, number>; // vehicle type id → count, for vehicle lines
}

export type RecipeInputLine =
  | { productId: string; mode: "direct"; amount: number }
  | { productId: string; mode: "vehicles"; counts: Record<string, number> };

export type ServiceCategory = "lavados" | "detailing";

// Only the fields the user filled in are sent; the server keeps the rest as it is.
export interface ServiceInput {
  name: string;
  price?: number;
  category?: ServiceCategory;
  durationMinutes?: number;
}

export interface Service {
  id: string;
  name: string;
  active: boolean;
  price: number | null; // null for services recorded before pricing
  category: ServiceCategory | null; // null for services recorded before categories
  durationMinutes: number | null; // null for services recorded before durations
  recipe: RecipeLineView[];
  cost: number | null; // whole pesos; null while a unit cost is unknown
  costKnown: boolean;
  margin: { pesos: number; percent: number | null } | null; // null while the cost is unknown
}

export interface StaffMember {
  id: string;
  displayName: string;
  active?: boolean; // missing in an answer from an older API: read as active
}

const KEY = "services";

export function useServices() {
  return useQuery({
    queryKey: [KEY],
    queryFn: async (): Promise<Service[]> => {
      const res = await apiFetch("/api/services");
      if (!res.ok) throw await refusalOf(res);
      return ((await res.json()) as { services: Service[] }).services;
    },
  });
}

// Changes the given fields of an existing service in one request.
export function useUpdateService(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: ServiceInput) => {
      requireOnline();
      const res = await apiFetch(`/api/services/${id}`, {
        method: "PATCH",
        body: JSON.stringify(input),
      });
      if (!res.ok) throw await refusalOf(res);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}

// Creates a service; the price is optional and a service without one cannot be sold yet.
export function useAddService() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: ServiceInput) => {
      requireOnline();
      const res = await apiFetch("/api/services", {
        method: "POST",
        body: JSON.stringify(input),
      });
      if (!res.ok) throw await refusalOf(res);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}

export function useSetServiceActive() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, active }: { id: string; active: boolean }) => {
      requireOnline();
      const res = await apiFetch(`/api/services/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ active }),
      });
      if (!res.ok) throw await refusalOf(res);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}

// Replaces the whole recipe of a service; the server answers with the service as it now reads.
export function useSaveRecipe(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (lines: RecipeInputLine[]): Promise<Service> => {
      requireOnline();
      const res = await apiFetch(`/api/services/${id}/recipe`, {
        method: "PUT",
        body: JSON.stringify({ lines }),
      });
      if (!res.ok) throw await refusalOf(res);
      return res.json();
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}

export function useStaff() {
  return useQuery({
    queryKey: ["staff"],
    queryFn: async (): Promise<StaffMember[]> => {
      const res = await apiFetch("/api/staff");
      if (!res.ok) throw await refusalOf(res);
      return ((await res.json()) as { staff: StaffMember[] }).staff;
    },
  });
}
