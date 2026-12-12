import { messages } from "../../shared/messages";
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
    <fieldset className="m-0 flex min-w-0 flex-col gap-1.5 border-0 p-0">
      <legend className="mb-1.5 font-label-md text-label-md text-on-surface-variant">
        {messages.vehicleTypeLabel}
      </legend>
      <div className="grid grid-cols-4 gap-2">
        {active.map((type) => {
          const chosen = selected === type.id;
          return (
            <label
              key={type.id}
              className={`flex min-h-[44px] cursor-pointer flex-col items-center justify-center gap-1 rounded-xl px-1 py-2 transition-all active:scale-95 ${chosen ? "bg-primary text-on-primary shadow-sm" : "bg-surface-container-low text-on-surface-variant"}`}
            >
              <input
                type="radio"
                name="vehicleType"
                value={type.id}
                checked={chosen}
                onChange={() => onChange(type.id)}
                className="sr-only"
              />
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                {ICON[type.name] ?? "directions_car"}
              </span>
              <span className="w-full truncate text-center font-label-sm text-label-sm">
                {type.name}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
