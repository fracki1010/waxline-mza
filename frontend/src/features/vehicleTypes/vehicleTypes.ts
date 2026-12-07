import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "../../shared/api";
import { refusalOf } from "../../shared/apiRefusal";
import { requireOnline } from "../../shared/offlineWrite";

export interface VehicleType {
  id: string;
  name: string;
  weight: string; // 3-decimal string, relative to the auto (weight 1)
  active: boolean;
}

const KEY = "vehicleTypes";

export function useVehicleTypes() {
  return useQuery({
    queryKey: [KEY],
    queryFn: async (): Promise<VehicleType[]> => {
      const res = await apiFetch("/api/vehicle-types");
      if (!res.ok) throw await refusalOf(res);
      return ((await res.json()) as { vehicleTypes: VehicleType[] }).vehicleTypes;
    },
  });
}

export function useAddVehicleType() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { name: string; weight: number }) => {
      requireOnline();
      const res = await apiFetch("/api/vehicle-types", {
        method: "POST",
        body: JSON.stringify(input),
      });
      if (!res.ok) throw await refusalOf(res);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}

export function useSetVehicleWeight() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, weight }: { id: string; weight: number }) => {
      requireOnline();
      const res = await apiFetch(`/api/vehicle-types/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ weight }),
      });
      if (!res.ok) throw await refusalOf(res);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}
