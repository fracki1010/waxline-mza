import { useQueryClient } from "@tanstack/react-query";
import { Fragment, useRef, useState, type ReactNode } from "react";
import { CompanySuspendedError, NetworkError, PanelSessionError } from "../../shared/api";
import { SESSION_KEY, suspendedClients } from "../../shared/queryClient";
import { messages } from "../../shared/messages";
import { LoadError, Loading, Redirect } from "../../shared/StartScreens";
import { useRecheckOnRestore } from "../../shared/useRecheckOnRestore";
import { SignIn } from "./SignIn";
import { Suspended } from "./Suspended";
import { useSession, useSignOut } from "./session";

function SuspendedSession() {
  const { mutate, isPending } = useSignOut();
  const busy = useRef(false); // same-tick guard: isPending only updates after a render
  return (
    <Suspended
      busy={isPending}
      onSignOut={() => {
        if (busy.current) return;
        busy.current = true;
        mutate();
      }}
    />
  );
}

export function RequireStaff({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const { data, error, isPending, refetch } = useSession();
  const [retried, setRetried] = useState(false);
  useRecheckOnRestore(SESSION_KEY);
  if (error instanceof PanelSessionError) return <Redirect path="/admin" />;
  // A cold start without data drops the error while it re-reads /me, so the remembered flag covers that gap.
  if (error instanceof CompanySuspendedError || (isPending && suspendedClients.has(client))) {
    return <SuspendedSession />;
  }
  if (isPending) {
    return <Loading focus={retried} />;
  }
  // A failed background refetch keeps the children: data is only missing on a failed first load.
  if (error && data === undefined) {
    return (
      <LoadError
        text={error instanceof NetworkError ? messages.offline : messages.genericError}
        onRetry={() => {
          setRetried(true);
          void refetch();
        }}
      />
    );
  }
  // Keyed by company, so another company's session remounts the app and nothing open survives.
  return data ? <Fragment key={data.company.id}>{children}</Fragment> : <SignIn />;
}
