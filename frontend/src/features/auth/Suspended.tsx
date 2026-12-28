import { messages } from "../../shared/messages";
import { useScreenFocus } from "../../shared/useScreenFocus";

export function Suspended({ onSignOut, busy = false }: { onSignOut: () => void; busy?: boolean }) {
  const heading = useScreenFocus();
  return (
    <main className="flex min-h-[100dvh] flex-col justify-center bg-surface px-4 py-8 text-on-surface antialiased">
      <section className="mx-auto w-full max-w-sm">
        <div className="screen-enter box-border w-full rounded-2xl border border-outline-variant/60 bg-surface-container-lowest p-6 shadow-sm">
          <div className="mb-6 flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary shadow-sm">
              <span
                className="select-none font-headline-md text-headline-md font-bold text-on-primary"
                aria-hidden="true"
              >
                W
              </span>
            </div>
            <span className="font-headline-sm text-headline-sm font-bold tracking-tight text-on-surface">
              {messages.appName}
            </span>
          </div>
          <h1
            ref={heading}
            tabIndex={-1}
            className="mb-2 font-headline-md text-headline-md text-on-surface outline-none"
          >
            {messages.suspendedTitle}
          </h1>
          <p className="mb-6 font-body-md text-body-md text-on-surface-variant">
            {messages.suspendedText}
          </p>
          <button
            type="button"
            aria-disabled={busy}
            aria-busy={busy}
            onClick={onSignOut}
            className="flex h-12 min-h-[48px] w-full items-center justify-center rounded-xl bg-primary font-label-lg text-label-lg text-on-primary transition-[background-color,transform] duration-150 ease-out hover:bg-primary-container active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-75"
          >
            {messages.signOutButton}
          </button>
        </div>
      </section>
    </main>
  );
}
