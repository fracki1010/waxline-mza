type Timed = { id: string; start: string; end: string; status: "active" | "cancelled" };

// The appointment in progress at `now` (start included, end excluded), or else the next active one
// that has not started yet. `state` says which of the two it is.
export function currentAppointment(
  items: readonly Timed[],
  now: number,
): { id: string; state: "running" | "upcoming" } | undefined {
  const active = items
    .filter((item) => item.status === "active")
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  const running = active.find(
    (item) => Date.parse(item.start) <= now && now < Date.parse(item.end),
  );
  if (running) return { id: running.id, state: "running" };
  const upcoming = active.find((item) => Date.parse(item.start) > now);
  return upcoming && { id: upcoming.id, state: "upcoming" };
}
