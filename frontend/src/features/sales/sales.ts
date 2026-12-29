import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiRefusal } from "../../shared/apiRefusal";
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

export const PAYMENT_CHANNELS = [
  "mercado-pago",
  "naranja-x",
  "uala",
  "cuenta-dni",
  "personal-pay",
  "modo",
  "brubank",
  "bank",
  "other",
] as const;
export type PaymentChannel = (typeof PAYMENT_CHANNELS)[number];
export type SalePayment = { method: "cash" } | { method: "transfer"; channel: PaymentChannel };

export interface Sale {
  id: string;
  customerId: string;
  vehicleId: string;
  lines: SaleLine[];
  total: number;
  cost?: number | null;
  costKnown?: boolean;
  margin?: { pesos: number; percent: number | null } | null; // null while the cost is unknown
  payment?: SalePayment | null; // null: recorded before the payment was asked
  status: "active" | "cancelled";
  createdAt: string;
}

export interface SaleInput {
  customerId: string;
  vehicleId: string;
  lines: { kind: "service" | "product"; refId: string; quantity: number }[];
  payment: SalePayment;
}

const KEY = "sales";

export const money = (pesos: number) => `$${pesos.toLocaleString("es-AR")}`;

const REFUSALS: Record<string, string> = {
  INSUFFICIENT_STOCK: messages.insufficientStockError,
  INACTIVE_PRODUCT: messages.inactiveProductError,
  INACTIVE_SERVICE: messages.inactiveServiceError,
  ALREADY_CANCELLED: messages.alreadyCancelledError,
  VALIDATION_ERROR: messages.validationError,
  OFFLINE_BLOCKED: messages.offlineBlocked,
};

export function refusalMessage(err: unknown): string {
  return (err instanceof ApiRefusal && REFUSALS[err.code]) || messages.genericError;
}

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

// One sale. While it loads, or if the server cannot answer, the one in the day's list stands in.
export function useSale(id: string) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: [KEY, "detail", id],
    queryFn: async (): Promise<Sale> => {
      const res = await apiFetch(`/api/sales/${encodeURIComponent(id)}`);
      if (!res.ok) throw await refusalOf(res);
      return (await res.json()) as Sale;
    },
  });
  const notFound = query.error instanceof ApiRefusal && query.error.code === "NOT_FOUND";
  const listed = queryClient
    .getQueriesData<Sale[]>({ queryKey: [KEY] })
    .flatMap(([, data]) => (Array.isArray(data) ? data : []))
    .find((sale) => sale.id === id);
  return { sale: notFound ? undefined : (query.data ?? listed), notFound, isError: query.isError };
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
