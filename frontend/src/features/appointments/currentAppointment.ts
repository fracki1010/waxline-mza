type Timed = { id: string; start: string; end: string; status: "active" | "cancelled" };

// The appointment in progress at `now`, or else the next active one that has not started yet.
export function currentAppointmentId(items: readonly Timed[], now: number): string | undefined {
  const active = items
    .filter((item) => item.status === "active")
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  const running = active.find(
    (item) => Date.parse(item.start) <= now && now < Date.parse(item.end),
  );
  if (running) return running.id;
  return active.find((item) => Date.parse(item.start) > now)?.id;
}
