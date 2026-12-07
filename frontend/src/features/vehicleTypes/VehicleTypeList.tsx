import { useState, type FormEvent } from "react";
import { ApiRefusal } from "../../shared/apiRefusal";
import { messages } from "../../shared/messages";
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
    <li className="record">
      <span className="record-title">{type.name}</span>
      <span className="record-detail">
        {messages.weightLabel}: {type.weight}
      </span>
      {editing ? (
        <form onSubmit={submit} aria-label={`${messages.changeWeight}: ${type.name}`}>
          <label>
            {messages.weightLabel}
            <input
              type="number"
              inputMode="decimal"
              step="0.001"
              min="0.001"
              value={weight}
              onChange={(e) => setWeight(e.target.value)}
              required
            />
          </label>
          <button type="submit" disabled={save.isPending}>
            {messages.saveWeight}
          </button>
          <button type="button" onClick={() => setEditing(false)}>
            {messages.cancelForm}
          </button>
        </form>
      ) : (
        <div className="record-actions">
          <button
            type="button"
            aria-label={`${messages.changeWeight}: ${type.name}`}
            onClick={() => setEditing(true)}
          >
            {messages.changeWeight}
          </button>
        </div>
      )}
      {error !== null && <p role="alert">{error}</p>}
    </li>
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
    <section>
      <h1 ref={heading} tabIndex={-1}>
        {messages.vehicleTypesTitle}
      </h1>
      {types.isPending && <p role="status">{messages.loading}</p>}
      {types.isError && <p role="alert">{messages.genericError}</p>}
      <ul className="record-list">
        {types.data?.map((type) => (
          <WeightRow key={type.id} type={type} />
        ))}
      </ul>
      <form className="form" onSubmit={submit} aria-label={messages.addVehicleType}>
        <label>
          {messages.vehicleTypeNameLabel}
          <input value={name} onChange={(e) => setName(e.target.value)} required />
        </label>
        <label>
          {messages.weightLabel}
          <input
            type="number"
            inputMode="decimal"
            step="0.001"
            min="0.001"
            value={weight}
            onChange={(e) => setWeight(e.target.value)}
            required
          />
        </label>
        {error !== null && <p role="alert">{error}</p>}
        <div className="form-actions">
          <button type="submit" disabled={add.isPending}>
            {messages.addVehicleType}
          </button>
        </div>
      </form>
    </section>
  );
}
