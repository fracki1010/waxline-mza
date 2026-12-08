import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "../../shared/api";
import { refusalOf } from "../../shared/apiRefusal";
import { requireOnline } from "../../shared/offlineWrite";

export interface Product {
  id: string;
  name: string;
  unit: string;
  price: number;
  quantity: number | string; // the server sends a 3-decimal string
  unitCost: number | null; // whole pesos; null until known
  yieldAutos: string | null; // autos one unit covers; null when the product has no yield
  active: boolean;
}

export interface ProductInput {
  name: string;
  unit: string;
  price: number;
  quantity: number;
  unitCost?: number;
  yieldAutos?: number;
}

const KEY = "products";

export function useProducts() {
  return useQuery({
    queryKey: [KEY],
    queryFn: async (): Promise<Product[]> => {
      const res = await apiFetch("/api/products");
      if (!res.ok) throw await refusalOf(res);
      return ((await res.json()) as { products: Product[] }).products;
    },
  });
}

export function useAddProduct() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: ProductInput) => {
      requireOnline();
      const res = await apiFetch("/api/products", { method: "POST", body: JSON.stringify(input) });
      if (!res.ok) throw await refusalOf(res);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}

// A positive delta adds stock; a negative one takes it out and is refused when there is not enough.
export function useAdjustStock() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, delta, reason }: { id: string; delta: number; reason?: string }) => {
      requireOnline();
      const res = await apiFetch(`/api/products/${id}/adjust`, {
        method: "POST",
        body: JSON.stringify({ delta, reason }),
      });
      if (!res.ok) throw await refusalOf(res);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}

export function useSetProductActive() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, active }: { id: string; active: boolean }) => {
      requireOnline();
      const res = await apiFetch(`/api/products/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ active }),
      });
      if (!res.ok) throw await refusalOf(res);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}

// Archiving is one-way: the product leaves the list and old sales keep it.
export function useArchiveProduct() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      requireOnline();
      const res = await apiFetch(`/api/products/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ archived: true }),
      });
      if (!res.ok) throw await refusalOf(res);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}
