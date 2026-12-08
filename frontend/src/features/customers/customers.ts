import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "../../shared/api";
import { refusalOf } from "../../shared/apiRefusal";
import { requireOnline, sendQueueable } from "../../shared/offlineWrite";
import { messages } from "../../shared/messages";
import { newClientId } from "../../shared/outbox";

export interface Vehicle {
  id: string;
  plate: string;
  model: string;
  vehicleTypeId?: string | null;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  vehicles: Vehicle[];
}

const KEY = "customers";

// An empty term lists the first customers; a term searches by name, phone or plate.
export function useCustomers(term: string) {
  return useQuery({
    queryKey: [KEY, term],
    queryFn: async (): Promise<Customer[]> => {
      const query = term.trim() ? `?q=${encodeURIComponent(term.trim())}` : "";
      const res = await apiFetch(`/api/customers${query}`);
      if (!res.ok) throw await refusalOf(res);
      return ((await res.json()) as { customers: Customer[] }).customers;
    },
  });
}

export interface CustomerSale {
  id: string;
  createdAt: string;
  status: "active" | "cancelled";
  total: number;
  vehiclePlate: string | null;
  lines: { kind: "service" | "product"; name: string; quantity: number; lineTotal: number }[];
}

export interface CustomerAppointment {
  id: string;
  start: string;
  end: string;
  status: "active" | "cancelled";
  plate: string;
  model: string;
  serviceName: string;
}

export interface CustomerDetail {
  customer: Customer;
  stats: { salesCount: number; spent: number; lastVisit: string | null };
  sales: CustomerSale[];
  appointments: CustomerAppointment[];
}

// One customer with the history the staff needs before the next visit. Stays under the "customers" key, so every add refreshes it.
export function useCustomer(id: string) {
  return useQuery({
    queryKey: [KEY, "detail", id],
    queryFn: async (): Promise<CustomerDetail> => {
      const res = await apiFetch(`/api/customers/${encodeURIComponent(id)}`);
      if (!res.ok) throw await refusalOf(res);
      return (await res.json()) as CustomerDetail;
    },
  });
}

export function useAddCustomer() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { name: string; phone: string }) => {
      const clientId = newClientId();
      const body = { ...input, clientId };
      await sendQueueable(
        clientId,
        { method: "POST", path: "/api/customers", body, label: messages.outboxCustomer },
        async () => {
          const res = await apiFetch("/api/customers", {
            method: "POST",
            body: JSON.stringify(body),
          });
          if (!res.ok) throw await refusalOf(res);
          return res.json();
        },
      );
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}

export function useAddVehicle() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      customerId,
      plate,
      model,
      vehicleTypeId,
    }: {
      customerId: string;
      plate: string;
      model: string;
      vehicleTypeId?: string;
    }) => {
      const clientId = newClientId();
      const path = `/api/customers/${customerId}/vehicles`;
      // A chosen vehicle type changes stock projections, so it is not queued while offline.
      if (vehicleTypeId) requireOnline();
      const body = { plate, model, clientId, ...(vehicleTypeId ? { vehicleTypeId } : {}) };
      await sendQueueable(
        clientId,
        { method: "POST", path, body, label: messages.outboxVehicle },
        async () => {
          const res = await apiFetch(path, { method: "POST", body: JSON.stringify(body) });
          if (!res.ok) throw await refusalOf(res);
          return res.json();
        },
      );
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}
