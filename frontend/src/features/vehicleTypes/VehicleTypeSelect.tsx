import { messages } from "../../shared/messages";
import { useVehicleTypes } from "./vehicleTypes";

// Empty value means "the default type" (auto); the server applies the same default when the field is omitted.
export function VehicleTypeSelect({
  value,
  onChange,
}: {
  value: string;
  onChange: (typeId: string) => void;
}) {
  const types = useVehicleTypes();
  const active = types.data?.filter((t) => t.active) ?? [];
  const defaultId = active.find((t) => t.name === "auto")?.id ?? "";
  return (
    <label>
      {messages.vehicleTypeLabel}
      <select value={value || defaultId} onChange={(e) => onChange(e.target.value)}>
        {active.map((type) => (
          <option key={type.id} value={type.id}>
            {type.name}
          </option>
        ))}
      </select>
    </label>
  );
}
