import { StrictMode, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { App } from "./App";
import { messages } from "./shared/messages";
import { CACHE_BUSTER, CACHE_MAX_AGE, persister, requestDurableStorage } from "./shared/persist";
import { SESSION_KEY, createQueryClient, recheckSession } from "./shared/queryClient";
import { LoadError, Loading } from "./shared/StartScreens";
import { startSyncWorker } from "./shared/syncWorker";

// One page runs one app. The panel never starts the staff app's offline cache, its queue or its
// session, and the staff app never downloads the panel.
export function start(pathname: string, container: HTMLElement): Root {
  const root = createRoot(container);
  const render = (app: ReactNode) => root.render(<StrictMode>{app}</StrictMode>);
  if (/^\/admin(\/|$)/.test(pathname)) {
    render(<Loading focus={false} panel />);
    import("./features/admin/PanelApp").then(
      ({ PanelApp }) => render(<PanelApp />),
      // Offline on a first visit, or a version that a new deploy replaced.
      () => render(<LoadError text={messages.offline} onRetry={() => location.reload()} />),
    );
    return root;
  }
  const queryClient = createQueryClient();
  requestDurableStorage();
  startSyncWorker(
    () => void queryClient.invalidateQueries(),
    () => recheckSession(queryClient),
  );
  render(
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={{ persister, maxAge: CACHE_MAX_AGE, buster: CACHE_BUSTER }}
      // A saved "signed out" is not trusted: a super admin may have signed in here since.
      onSuccess={() => {
        if (queryClient.getQueryData(SESSION_KEY) === null) {
          void queryClient.refetchQueries({ queryKey: SESSION_KEY });
        }
      }}
    >
      <App />
    </PersistQueryClientProvider>,
  );
  return root;
}
