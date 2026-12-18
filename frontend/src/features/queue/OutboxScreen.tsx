import { useState } from "react";
import { messages } from "../../shared/messages";
import { flushOutbox } from "../../shared/syncWorker";
import { outbox } from "../../shared/outbox";
import { useScreenFocus } from "../../shared/useScreenFocus";
import { useOutbox } from "../../shared/useOutbox";
import { summarize } from "./useQueue";
import { refusalText } from "../../shared/refusalText";

// Pending and refused changes made on this device. A refused change stays until staff resend or discard it.
export function OutboxScreen() {
  const heading = useScreenFocus();
  const entries = useOutbox();
  const [busy, setBusy] = useState(false);

  async function retry() {
    setBusy(true);
    try {
      await flushOutbox();
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="flex flex-col gap-space-md pb-6">
      <h1 ref={heading} tabIndex={-1} className="font-headline-md text-headline-md text-on-surface">
        {messages.queueTitle}
      </h1>
      {entries.length === 0 && (
        <p className="font-body-md text-body-md text-on-surface-variant">{messages.queueEmpty}</p>
      )}
      {entries.length > 0 && (
        <button
          type="button"
          onClick={retry}
          aria-disabled={busy}
          className="h-12 self-start rounded-xl bg-primary px-space-md font-label-lg text-label-lg text-on-primary"
        >
          {messages.queueRetry}
        </button>
      )}
      <ul className="flex flex-col gap-space-sm">
        {entries.map((entry) => {
          const refused = entry.status === "rejected";
          return (
            <li
              key={entry.clientId}
              className={`flex flex-col gap-space-sm rounded-xl bg-surface-container-lowest p-space-md shadow-sm ${refused ? "border border-error/40" : ""}`}
            >
              <span className="font-title-md text-title-md text-on-surface">
                {summarize(entry)}
              </span>
              <span
                className={`font-body-sm text-body-sm ${refused ? "text-error" : "text-on-surface-variant"}`}
              >
                {refused
                  ? `${messages.queueRejected}: ${refusalText(entry.rejectionCode) ?? messages.queueRejectedFallback}`
                  : messages.queuePending}
              </span>
              <div className="flex justify-end">
                <button
                  type="button"
                  className="h-10 rounded-lg px-space-md font-label-lg text-label-lg text-error"
                  onClick={() => {
                    if (window.confirm(messages.queueDiscardConfirm)) {
                      void outbox.remove(entry.clientId);
                    }
                  }}
                >
                  {messages.queueDiscard}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
