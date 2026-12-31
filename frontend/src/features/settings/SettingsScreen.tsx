import { version } from "../../../package.json";
import logo from "../../shared/logo.svg";
import { messages } from "../../shared/messages";
import { initialsOf } from "../../shared/initials";
import { useScreenFocus } from "../../shared/useScreenFocus";
import { useSession, useSignOut } from "../auth/session";
import { SyncStatus } from "../queue/SyncStatus";

// Only what the app really knows: the signed-in staff member, the sync state and sign-out.
export function SettingsScreen() {
  const heading = useScreenFocus();
  const { data } = useSession();
  const signOut = useSignOut();
  const name = data?.displayName ?? "";
  return (
    <section className="flex flex-col gap-space-md pb-6">
      <h1 ref={heading} tabIndex={-1} className="font-headline-md text-headline-md text-on-surface">
        {messages.settingsTitle}
      </h1>
      <div className="flex items-center gap-space-md rounded-xl bg-surface-container-lowest p-space-md shadow-sm">
        <span
          aria-hidden="true"
          className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-primary font-title-md text-title-md text-on-primary"
        >
          {initialsOf(name)}
        </span>
        <div className="flex min-w-0 flex-col">
          <span className="truncate font-title-md text-title-md text-on-surface">{name}</span>
          <span className="font-body-sm text-body-sm text-on-surface-variant">
            {messages.profileLabel}
          </span>
        </div>
      </div>
      <section className="flex flex-col gap-space-sm rounded-xl bg-surface-container-lowest p-space-md shadow-sm">
        <h2 className="font-title-md text-title-md text-on-surface">{messages.syncLabel}</h2>
        <SyncStatus />
      </section>
      <button
        type="button"
        disabled={signOut.isPending}
        onClick={() => signOut.mutate(undefined)}
        className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-error-container/60 font-label-lg text-label-lg text-on-error-container transition hover:bg-error-container disabled:opacity-60"
      >
        <span aria-hidden="true" className="material-symbols-outlined text-[20px]">
          logout
        </span>
        {signOut.isPending ? messages.signingOut : messages.signOutButton}
      </button>
      <div className="flex flex-col items-center gap-space-sm pt-space-lg">
        <img src={logo} alt="" className="h-20 w-20" />
        <span className="app-brand">{messages.appName}</span>
        <span className="font-body-sm text-body-sm text-on-surface-variant">
          {messages.version(version)}
        </span>
      </div>
    </section>
  );
}
