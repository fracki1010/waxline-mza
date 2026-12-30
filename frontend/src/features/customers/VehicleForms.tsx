import { useRef, useState, type FormEvent } from "react";
import { refusalMessage } from "../../shared/apiRefusal";
import { DrawerFoot } from "../../shared/Drawer";
import { ALERT } from "../../shared/formClasses";
import { messages } from "../../shared/messages";
import { newClientId } from "../../shared/outbox";
import { VehicleTypeSelect } from "../vehicleTypes/VehicleTypeSelect";
import { isOffline } from "../../shared/offlineWrite";
import { useVehicleTypes } from "../vehicleTypes/vehicleTypes";
import { useAddVehicle, useUpdateVehicle, type Vehicle } from "./customers";
import { MAX_PHOTOS, photoUrl, useDeletePhoto, vehicleErrorMessage } from "./photos";
import { PhotoField, photoAltOf } from "./VehiclePhotos";
import { usePhotoUploads, type PendingPhoto } from "./usePhotoUploads";

const PROBLEM_ID = "vehicle-problem";

// What the line under the photos says: the one on its way, or what is still missing.
function uploadStatus(items: PendingPhoto[], saved: boolean): string {
  const current = items.findIndex((p) => p.status === "uploading");
  if (current >= 0) return messages.photoProgress(String(current + 1), String(items.length));
  const failed = items.filter((p) => p.status === "failed").length;
  return saved && failed > 0 ? messages.vehicleSavedPhotosMissing(String(failed)) : "";
}

export function VehicleForm({ customerId, onDone }: { customerId: string; onDone: () => void }) {
  const [plate, setPlate] = useState("");
  const [name, setName] = useState("");
  const [model, setModel] = useState("");
  const [description, setDescription] = useState("");
  const [vehicleTypeId, setVehicleTypeId] = useState("");
  const [problem, setProblem] = useState<"plate" | "name" | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Made once: sending again after a lost answer is answered with the same vehicle, never a new one.
  const [clientId] = useState(newClientId);
  const [savedId, setSavedId] = useState<string | null>(null);
  const plateField = useRef<HTMLInputElement>(null);
  const nameField = useRef<HTMLInputElement>(null);
  const add = useAddVehicle();
  const photos = usePhotoUploads(customerId, messages.photosNeedConnection, true);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (savedId !== null) return onDone(); // saved already: only photos were left
    const missing = plate.trim() === "" ? "plate" : name.trim() === "" ? "name" : null;
    setProblem(missing);
    if (missing !== null) {
      (missing === "plate" ? plateField : nameField).current?.focus();
      return;
    }
    setError(null);
    const withPhotos = photos.items.length > 0;
    try {
      const vehicle = await add.mutateAsync({
        customerId,
        plate,
        name,
        model,
        description,
        vehicleTypeId: vehicleTypeId || undefined,
        clientId,
        withPhotos,
      });
      if (vehicle === null || !withPhotos) return onDone();
      setSavedId(vehicle.id);
      if (await photos.sendAll(vehicle.id)) onDone();
    } catch (err) {
      setError(
        withPhotos ? vehicleErrorMessage(err, messages.photosNeedConnection) : refusalMessage(err),
      );
    }
  }

  // Once the vehicle is saved a new photo goes at once, as in the edit drawer: nothing is left waiting.
  async function addPhotos(files: File[]) {
    const made = await photos.choose(files, MAX_PHOTOS - photos.items.length);
    if (savedId !== null) await photos.sendAll(savedId, made);
  }

  const invalid = (field: "plate" | "name") =>
    problem === field
      ? ({ "aria-invalid": true, "aria-describedby": PROBLEM_ID } as const)
      : undefined;

  return (
    <form className="form" onSubmit={submit} aria-label={messages.addVehicle} noValidate>
      <fieldset disabled={savedId !== null} className="contents">
        <div className="sheet-fields">
          <label>
            <span>{messages.plateLabel}</span>
            <input
              ref={plateField}
              value={plate}
              onChange={(e) => setPlate(e.target.value)}
              aria-required="true"
              {...invalid("plate")}
            />
          </label>
          <label>
            <span>{messages.vehicleNameLabel}</span>
            <input
              ref={nameField}
              value={name}
              maxLength={60}
              placeholder={messages.vehicleNamePlaceholder}
              onChange={(e) => setName(e.target.value)}
              aria-required="true"
              {...invalid("name")}
            />
          </label>
          <label>
            <span>{messages.vehicleModelLabel}</span>
            <input
              value={model}
              maxLength={100}
              placeholder={messages.vehicleModelPlaceholder}
              onChange={(e) => setModel(e.target.value)}
            />
          </label>
          <label className="sheet-fields-note">
            <span>{messages.vehicleDescriptionLabel}</span>
            <textarea
              value={description}
              maxLength={500}
              rows={2}
              placeholder={messages.vehicleDescriptionPlaceholder}
              onChange={(e) => setDescription(e.target.value)}
            />
          </label>
        </div>
        {problem !== null && (
          <p id={PROBLEM_ID} role="alert" className={`m-0 ${ALERT}`}>
            {problem === "plate" ? messages.vehiclePlateRequired : messages.vehicleNameRequired}
          </p>
        )}
        <VehicleTypeSelect value={vehicleTypeId} onChange={setVehicleTypeId} />
      </fieldset>
      <PhotoField
        pending={photos.items}
        preparing={photos.preparing}
        busy={photos.busy || add.isPending}
        notes={photos.notes}
        status={uploadStatus(photos.items, savedId !== null)}
        onChoose={(files) => void addPhotos(files)}
        onRetry={(photo) => savedId !== null && void photos.send(savedId, photo)}
        onDrop={photos.drop}
      />
      <DrawerFoot error={error ?? photos.failure}>
        <button type="submit" disabled={add.isPending || photos.busy}>
          {savedId !== null ? messages.vehicleDone : messages.addVehicle}
        </button>
      </DrawerFoot>
    </form>
  );
}

// Texts are saved with the button. Photos are not: each one is sent or deleted as soon as it is chosen.
export function VehicleEditor({
  customerId,
  vehicle,
  onDone,
}: {
  customerId: string;
  vehicle: Vehicle;
  onDone: () => void;
}) {
  const types = useVehicleTypes();
  const [name, setName] = useState(vehicle.name ?? "");
  const [model, setModel] = useState(vehicle.model);
  const [description, setDescription] = useState(vehicle.description ?? "");
  const [missingName, setMissingName] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nameField = useRef<HTMLInputElement>(null);
  const update = useUpdateVehicle(customerId, vehicle.id);
  const remove = useDeletePhoto(customerId, vehicle.id);
  const photos = usePhotoUploads(customerId, messages.vehicleNeedsConnection);
  const saved = vehicle.photos ?? [];
  const typeName = types.data?.find((t) => t.id === vehicle.vehicleTypeId)?.name;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setMissingName(name.trim() === "");
    if (name.trim() === "") return nameField.current?.focus();
    setError(null);
    try {
      await update.mutateAsync({ name, model, description });
      onDone();
    } catch (err) {
      setError(vehicleErrorMessage(err, messages.vehicleNeedsConnection));
    }
  }

  async function add(files: File[]) {
    setError(null);
    if (isOffline()) return setError(messages.vehicleNeedsConnection);
    const made = await photos.choose(files, MAX_PHOTOS - saved.length - photos.items.length);
    await photos.sendAll(vehicle.id, made);
  }

  function erase(photoId: string) {
    setError(null);
    if (isOffline()) return setError(messages.vehicleNeedsConnection);
    if (!window.confirm(messages.deletePhotoConfirm)) return;
    remove.mutate(photoId, {
      onError: (err) => setError(vehicleErrorMessage(err, messages.vehicleNeedsConnection)),
    });
  }

  return (
    <form className="form" onSubmit={submit} aria-label={messages.editVehicle} noValidate>
      <div className="sheet-fields">
        <div className="sheet-fixed">
          <span>{messages.vehicleFixedLabel}</span>
          <span>{typeName ? `${vehicle.plate} · ${typeName}` : vehicle.plate}</span>
        </div>
        <label>
          <span>{messages.vehicleNameLabel}</span>
          <input
            ref={nameField}
            value={name}
            maxLength={60}
            placeholder={messages.vehicleNamePlaceholder}
            onChange={(e) => setName(e.target.value)}
            aria-required="true"
            {...(missingName ? { "aria-invalid": true, "aria-describedby": PROBLEM_ID } : {})}
          />
        </label>
        <label>
          <span>{messages.vehicleModelLabel}</span>
          <input
            value={model}
            maxLength={100}
            placeholder={messages.vehicleModelPlaceholder}
            onChange={(e) => setModel(e.target.value)}
          />
        </label>
        <label className="sheet-fields-note">
          <span>{messages.vehicleDescriptionLabel}</span>
          <textarea
            value={description}
            maxLength={500}
            rows={2}
            placeholder={messages.vehicleDescriptionPlaceholder}
            onChange={(e) => setDescription(e.target.value)}
          />
        </label>
      </div>
      {missingName && (
        <p id={PROBLEM_ID} role="alert" className={`m-0 ${ALERT}`}>
          {messages.vehicleNameRequired}
        </p>
      )}
      <PhotoField
        saved={saved.map((photo, index) => ({
          id: photo.id,
          src: photoUrl(customerId, vehicle.id, photo.id),
          alt: photoAltOf(vehicle, index + 1, saved.length),
        }))}
        pending={photos.items}
        preparing={photos.preparing}
        busy={photos.busy || update.isPending}
        notes={photos.notes}
        status={uploadStatus(photos.items, false)}
        onChoose={(files) => void add(files)}
        onRetry={(photo) => void photos.send(vehicle.id, photo)}
        onDrop={photos.drop}
        onDelete={erase}
      />
      <DrawerFoot error={error ?? photos.failure}>
        <button type="submit" disabled={update.isPending || photos.busy}>
          {messages.saveVehicle}
        </button>
      </DrawerFoot>
    </form>
  );
}
