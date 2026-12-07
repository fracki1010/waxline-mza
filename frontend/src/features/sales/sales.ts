import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "../../shared/api";
import { refusalOf } from "../../shared/apiRefusal";
import { messages } from "../../shared/messages";
import { newClientId } from "../../shared/outbox";
import { requireOnline, sendQueueable } from "../../shared/offlineWrite";
import { dayRange } from "../appointments/slots";

export interface SaleLine {
  kind: "service" | "product";
  refId: string;
  name: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface Sale {
  id: string;
  customerId: string;
  vehicleId: string;
  lines: SaleLine[];
  total: number;
  cost?: number | null;
  costKnown?: boolean;
  margin?: { pesos: number; percent: number | null } | null; // null while the cost is unknown
  status: "active" | "cancelled";
  createdAt: string;
}

export interface SaleInput {
  customerId: string;
  vehicleId: string;
  lines: { kind: "service" | "product"; refId: string; quantity: number }[];
}

const KEY = "sales";

// Sales whose creation time falls on the chosen local day.
export function useSales(day: string) {
  return useQuery({
    queryKey: [KEY, day],
    queryFn: async (): Promise<Sale[]> => {
      const { from, to } = dayRange(day);
      const query = `?from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`;
      const res = await apiFetch(`/api/sales${query}`);
      if (!res.ok) throw await refusalOf(res);
      return ((await res.json()) as { sales: Sale[] }).sales;
    },
  });
}

export function useRecordSale() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: SaleInput) => {
      // A service consumes its recipe from stock, so a sale with a service is not queued while offline.
      if (input.lines.some((line) => line.kind === "service")) requireOnline();
      // Stock is taken on the server when the sale is replayed; the clientId keeps a retry from taking it twice.
      const clientId = newClientId();
      const body = { ...input, clientId };
      await sendQueueable(
        clientId,
        { method: "POST", path: "/api/sales", body, label: messages.outboxSale },
        async () => {
          const res = await apiFetch("/api/sales", { method: "POST", body: JSON.stringify(body) });
          if (!res.ok) throw await refusalOf(res);
          return res.json();
        },
      );
    },
    onSettled: () => {
      // Stock changes too, so the product list must be refreshed with the sale.
      void queryClient.invalidateQueries({ queryKey: [KEY] });
      void queryClient.invalidateQueries({ queryKey: ["products"] });
    },
  });
}

export function useCancelSale() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      requireOnline();
      const res = await apiFetch(`/api/sales/${id}/cancel`, { method: "POST" });
      if (!res.ok) throw await refusalOf(res);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: [KEY] });
      void queryClient.invalidateQueries({ queryKey: ["products"] });
    },
  });
}
