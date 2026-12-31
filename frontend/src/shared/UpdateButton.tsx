import { useIsMutating } from "@tanstack/react-query";
import { useNewVersion } from "./appUpdate";
import { messages } from "./messages";
import { goTo } from "./navigate";

// Only offers: reloading by itself could throw away a form that is being filled in.
export function UpdateButton({ className = "" }: { className?: string }) {
  const found = useNewVersion();
  const saving = useIsMutating() > 0;
  if (!found) return null;
  return (
    <div role="status" className={className}>
      <span className="sr-only">{messages.updateAvailable}</span>
      <button
        type="button"
        className="flex min-h-11 items-center gap-1 rounded-full border-0 bg-primary-fixed px-3 font-label-lg text-label-lg text-on-primary-fixed"
        aria-disabled={saving}
        onClick={() => {
          if (!saving) goTo(location.pathname);
        }}
      >
        <span className="material-symbols-outlined text-[18px]!" aria-hidden="true">
          refresh
        </span>
        {messages.updateButton}
      </button>
    </div>
  );
}
