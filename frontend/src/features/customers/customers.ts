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
  // Optional because a phone that cached its customers before these existed does not carry them.
  name?: string | null;
  description?: string;
  photos?: { id: string }[];
}

// A vehicle without a name shows its model where the name goes.
export const vehicleName = (vehicle: Vehicle) => vehicle.name || vehicle.model;

// Name and model on one line, as the agenda and the sale show them: "Fiat Cronos 2022".
export const vehicleLabel = (vehicle: Vehicle) =>
  vehicle.name ? `${vehicle.name} ${vehicle.model}`.trim() : vehicle.model;

export interface Customer {
  id: string;
  name: string;
  phone: string;
  vehicles: Vehicle[];
}

export const KEY = "customers";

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
      name,
      model,
      description,
      vehicleTypeId,
      clientId = newClientId(),
      withPhotos = false,
    }: {
      customerId: string;
      plate: string;
      name: string;
      model: string;
      description: string;
      vehicleTypeId?: string;
      // The form makes it once, so sending again after a lost answer never adds a second vehicle.
      clientId?: string;
      withPhotos?: boolean;
    }): Promise<Vehicle | null> => {
      const path = `/api/customers/${customerId}/vehicles`;
      const body = {
        plate,
        name,
        model,
        description,
        clientId,
        ...(vehicleTypeId ? { vehicleTypeId } : {}),
      };
      const send = async () => {
        const res = await apiFetch(path, { method: "POST", body: JSON.stringify(body) });
        if (!res.ok) throw await refusalOf(res);
        return (await res.json()) as Vehicle;
      };
      // Photos cannot wait in the queue, and a chosen vehicle type changes stock projections.
      if (withPhotos) {
        requireOnline();
        return send();
      }
      if (vehicleTypeId) requireOnline();
      return sendQueueable(
        clientId,
        { method: "POST", path, body, label: messages.outboxVehicle },
        send,
      );
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}

// Texts only: the plate and the type stay as they were loaded.
export function useUpdateVehicle(customerId: string, vehicleId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { name: string; model: string; description: string }) => {
      requireOnline();
      const res = await apiFetch(
        `/api/customers/${encodeURIComponent(customerId)}/vehicles/${encodeURIComponent(vehicleId)}`,
        { method: "PATCH", body: JSON.stringify(input) },
      );
      if (!res.ok) throw await refusalOf(res);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}
