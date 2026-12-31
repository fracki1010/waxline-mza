import { useState, type FormEvent } from "react";
import { FIELD, INPUT } from "../../shared/formClasses";
import { ApiRefusal } from "../../shared/apiRefusal";
import { messages } from "../../shared/messages";
import { Bar, Skeleton, times } from "../../shared/Skeleton";
import { useScreenFocus } from "../../shared/useScreenFocus";
import {
  useAddVehicleType,
  useSetVehicleWeight,
  useVehicleTypes,
  type VehicleType,
} from "./vehicleTypes";

const REFUSALS: Record<string, string> = {
  INVALID_WEIGHT: messages.invalidWeightError,
  VALIDATION_ERROR: messages.validationError,
  OFFLINE_BLOCKED: messages.offlineBlocked,
};

const CARD =
  "flex flex-col gap-space-sm rounded-xl bg-surface-container-lowest p-space-md shadow-sm";
const SECONDARY_BUTTON =
  "h-10 self-start rounded-lg px-space-md font-label-lg text-label-lg text-primary";
const PRIMARY_BUTTON =
  "h-12 self-start rounded-xl bg-primary px-space-md font-label-lg text-label-lg text-on-primary disabled:opacity-60";

function refusalMessage(err: unknown): string {
  return (err instanceof ApiRefusal && REFUSALS[err.code]) || messages.genericError;
}

function WeightRow({ type }: { type: VehicleType }) {
  const [editing, setEditing] = useState(false);
  const [weight, setWeight] = useState(type.weight);
  const [error, setError] = useState<string | null>(null);
  const save = useSetVehicleWeight();

  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate(
      { id: type.id, weight: Number(weight) },
      {
        onSuccess: () => {
          setEditing(false);
          setError(null);
        },
        onError: (err) => setError(refusalMessage(err)),
      },
    );
  }

  return (
    <li className={CARD}>
      <span className="font-title-md text-title-md text-on-surface">{type.name}</span>
      <span className="font-body-sm text-body-sm text-on-surface-variant">
        {messages.weightLabel}: {type.weight}
      </span>
      {editing ? (
        <form
          onSubmit={submit}
          aria-label={`${messages.changeWeight}: ${type.name}`}
          className="flex flex-col gap-space-sm"
        >
          <label className={FIELD}>
            {messages.weightLabel}
            <input
              className={INPUT}
              type="number"
              inputMode="decimal"
              step="0.001"
              min="0.001"
              value={weight}
              onChange={(e) => setWeight(e.target.value)}
              required
            />
          </label>
          <div className="flex flex-wrap gap-space-sm">
            <button type="submit" disabled={save.isPending} className={PRIMARY_BUTTON}>
              {messages.saveWeight}
            </button>
            <button type="button" onClick={() => setEditing(false)} className={SECONDARY_BUTTON}>
              {messages.cancelForm}
            </button>
          </div>
        </form>
      ) : (
        <div className="flex">
          <button
            type="button"
            aria-label={`${messages.changeWeight}: ${type.name}`}
            onClick={() => setEditing(true)}
            className={SECONDARY_BUTTON}
          >
            {messages.changeWeight}
          </button>
        </div>
      )}
      {error !== null && (
        <p role="alert" className="font-body-sm text-body-sm text-error">
          {error}
        </p>
      )}
    </li>
  );
}

function VehicleTypesSkeleton() {
  return (
    <Skeleton>
      {times(3, () => (
        <div className={CARD}>
          <Bar text="text-title-md" className="w-1/3" />
          <Bar text="text-body-sm" className="w-1/4" />
          <Bar className="h-10 w-32 rounded-lg" />
        </div>
      ))}
    </Skeleton>
  );
}

export function VehicleTypeList() {
  const heading = useScreenFocus();
  const types = useVehicleTypes();
  const add = useAddVehicleType();
  const [name, setName] = useState("");
  const [weight, setWeight] = useState("1");
  const [error, setError] = useState<string | null>(null);

  function submit(event: FormEvent) {
    event.preventDefault();
    add.mutate(
      { name, weight: Number(weight) },
      {
        onSuccess: () => {
          setName("");
          setWeight("1");
          setError(null);
        },
        onError: (err) => setError(refusalMessage(err)),
      },
    );
  }

  return (
    <section className="flex flex-col gap-space-md pb-6">
      <h1 ref={heading} tabIndex={-1} className="font-headline-md text-headline-md text-on-surface">
        {messages.vehicleTypesTitle}
      </h1>
      {types.isPending && <VehicleTypesSkeleton />}
      {types.isError && (
        <p role="alert" className="font-body-md text-body-md text-error">
          {messages.genericError}
        </p>
      )}
      <ul className="flex flex-col gap-space-sm">
        {types.data?.map((type) => (
          <WeightRow key={type.id} type={type} />
        ))}
      </ul>
      <form
        onSubmit={submit}
        aria-label={messages.addVehicleType}
        className="flex flex-col gap-space-md rounded-xl bg-surface-container-lowest p-space-md shadow-sm"
      >
        <label className={FIELD}>
          {messages.vehicleTypeNameLabel}
          <input
            className={INPUT}
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </label>
        <label className={FIELD}>
          {messages.weightLabel}
          <input
            className={INPUT}
            type="number"
            inputMode="decimal"
            step="0.001"
            min="0.001"
            value={weight}
            onChange={(e) => setWeight(e.target.value)}
            required
          />
        </label>
        {error !== null && (
          <p role="alert" className="font-body-sm text-body-sm text-error">
            {error}
          </p>
        )}
        <div className="flex">
          <button type="submit" disabled={add.isPending} className={PRIMARY_BUTTON}>
            {messages.addVehicleType}
          </button>
        </div>
      </form>
    </section>
  );
}
