import { useEffect, type ReactNode } from "react";
import { messages } from "./messages";

// Bottom sheet that holds a creation or edit form. Closes on Escape, the close button or a tap on the backdrop.
export function Drawer({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <section
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="drawer"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="drawer-head">
          <h2>{title}</h2>
          <button type="button" className="drawer-close" onClick={onClose}>
            <span aria-hidden="true">×</span>
            <span className="sr-only">{messages.closeDrawer}</span>
          </button>
        </header>
        {children}
      </section>
    </div>
  );
}
