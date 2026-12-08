// Floating button that opens the creation drawer of a list screen.
export function Fab({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className="fab" onClick={onClick}>
      <span aria-hidden="true">+</span>
      <span>{label}</span>
    </button>
  );
}
