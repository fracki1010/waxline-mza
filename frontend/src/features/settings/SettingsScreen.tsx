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
    <section>
      <h1 ref={heading} tabIndex={-1}>
        {messages.settingsTitle}
      </h1>
      <div className="profile-card">
        <span className="avatar" aria-hidden="true">
          {initialsOf(name)}
        </span>
        <div>
          <span className="record-title">{name}</span>
          <span className="record-detail">{messages.profileLabel}</span>
        </div>
      </div>
      <h2 className="settings-group">{messages.syncLabel}</h2>
      <SyncStatus />
      <button
        type="button"
        className="signout"
        disabled={signOut.isPending}
        onClick={() => signOut.mutate(undefined)}
      >
        {signOut.isPending ? messages.signingOut : messages.signOutButton}
      </button>
    </section>
  );
}
