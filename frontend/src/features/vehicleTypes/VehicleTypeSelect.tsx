import { messages } from "../../shared/messages";
import { Bar, Skeleton, times } from "../../shared/Skeleton";
import { useVehicleTypes } from "./vehicleTypes";

// The icon follows the type's name; a type without a known name gets the car icon.
const ICON: Record<string, string> = {
  auto: "directions_car",
  camioneta: "local_shipping",
};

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
  const selected = value || defaultId;
  return (
    <fieldset>
      <legend className="sheet-legend">{messages.vehicleTypeLabel}</legend>
      {types.isPending && (
        <Skeleton className="grid grid-cols-3 gap-2">
          {times(3, () => (
            <Bar className="h-[58px] rounded-[0.875rem]" />
          ))}
        </Skeleton>
      )}
      <div className="grid grid-cols-3 gap-2">
        {active.map((type) => {
          const chosen = selected === type.id;
          return (
            <label key={type.id} className="sheet-tile">
              <input
                type="radio"
                name="vehicleType"
                value={type.id}
                checked={chosen}
                onChange={() => onChange(type.id)}
                className="sr-only"
              />
              <span className="material-symbols-outlined text-[24px]" aria-hidden="true">
                {ICON[type.name] ?? "directions_car"}
              </span>
              <span className="w-full truncate">{type.name}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
