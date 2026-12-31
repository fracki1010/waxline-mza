import {
  MutationCache,
  QueryCache,
  QueryClient,
  QueryClientProvider,
  useIsMutating,
} from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { NetworkError, SessionLostError } from "../../shared/api";
import logo from "../../shared/logo.svg";
import { UpdateButton } from "../../shared/UpdateButton";
import { messages } from "../../shared/messages";
import { LoadError, Loading, Redirect } from "../../shared/StartScreens";
import { useRecheckOnRestore } from "../../shared/useRecheckOnRestore";
import { AreaBadge } from "./AreaBadge";
import { Activity } from "./Activity";
import { CREATE_COMPANY, type Company } from "./companies";
import { Companies } from "./Companies";
import { CompanyDetail } from "./CompanyDetail";
import { NewCompany } from "./NewCompany";
import { PanelAlert } from "./PanelAlert";
import { panelMessages } from "./messages";
import { PANEL_SESSION, usePanelSession, usePanelSignOut } from "./session";

// Its own client, in memory only: nothing of the panel is kept on the device.
// networkMode "always" makes a request without connection fail at once instead of waiting silently.
// gcTime 0 drops what a form sent (the password) as soon as nothing shows it.
// Any request that finds the session ended closes the panel.
function createPanelClient(): QueryClient {
  const onError = (error: Error) => {
    if (error instanceof SessionLostError) client.setQueryData(PANEL_SESSION, null);
  };
  const client = new QueryClient({
    queryCache: new QueryCache({ onError }),
    mutationCache: new MutationCache({ onError }),
    defaultOptions: {
      queries: { retry: false, networkMode: "always" },
      mutations: { retry: false, networkMode: "always", gcTime: 0 },
    },
  });
  return client;
}

const TABS = [
  { screen: "companies", icon: "domain", label: panelMessages.companiesTitle },
  { screen: "activity", icon: "history", label: panelMessages.activityTitle },
] as const;

function PanelHome() {
  const [screen, setScreen] = useState<"companies" | "new-company" | "activity" | Company>(
    "companies",
  );
  // Leaving then would hide how the creation ended.
  const creating = useIsMutating({ mutationKey: CREATE_COMPANY }) > 0;
  const { mutate, isPending, isError } = usePanelSignOut();
  return (
    <div className="flex min-h-[100dvh] flex-col bg-surface text-on-surface">
      <header className="flex h-16 items-center gap-2 bg-surface-container-lowest px-4 shadow-sm md:px-8">
        <img src={logo} alt="" className="h-10 w-10 shrink-0" />
        <span className="app-brand">{messages.appName}</span>
        <AreaBadge />
        {/* At the bottom on a phone, in the header on a computer. */}
        <nav
          aria-label={panelMessages.area}
          className="panel-nav fixed inset-x-0 bottom-0 z-10 grid box-border h-[calc(4rem+env(safe-area-inset-bottom,0px))] grid-cols-2 bg-surface-container-lowest pb-[env(safe-area-inset-bottom,0px)] shadow-[0_-1px_8px_rgb(0_0_0/0.04)] md:static md:ml-4 md:h-auto md:flex md:gap-1 md:pb-0 md:shadow-none"
        >
          {TABS.map((tab) => (
            <button
              key={tab.screen}
              type="button"
              className="app-nav-item md:self-center md:px-4 md:font-label-lg md:text-label-lg md:font-semibold! md:aria-[current=page]:bg-primary-fixed! md:aria-[current=page]:text-on-primary-fixed!"
              aria-current={
                (tab.screen === "activity") === (screen === "activity") ? "page" : undefined
              }
              aria-disabled={creating}
              onClick={() => {
                if (!creating) setScreen(tab.screen);
              }}
            >
              <span className="material-symbols-outlined md:hidden!" aria-hidden="true">
                {tab.icon}
              </span>
              {tab.label}
            </button>
          ))}
        </nav>
        <button
          type="button"
          className="ml-auto border-0 bg-transparent px-2 font-label-lg text-label-lg text-primary"
          aria-disabled={isPending}
          onClick={() => {
            if (!isPending) mutate();
          }}
        >
          {isPending ? messages.signingOut : messages.signOutButton}
        </button>
      </header>
      <main className="mx-auto box-border flex w-full max-w-[60rem] flex-1 flex-col gap-4 px-4 pt-5 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] md:gap-5 md:p-8">
        <UpdateButton className="self-end" />
        {isError && (
          <div>
            <PanelAlert>{panelMessages.signOutFailed}</PanelAlert>
          </div>
        )}
        {screen === "companies" ? (
          <Companies onNew={() => setScreen("new-company")} onOpen={setScreen} />
        ) : screen === "activity" ? (
          <Activity />
        ) : typeof screen === "object" ? (
          <CompanyDetail company={screen} onBack={() => setScreen("companies")} />
        ) : (
          <NewCompany onDone={() => setScreen("companies")} />
        )}
      </main>
    </div>
  );
}

function PanelGate() {
  const { data, error, isPending, refetch } = usePanelSession();
  const [retried, setRetried] = useState(false);
  useRecheckOnRestore(PANEL_SESSION);
  if (isPending) return <Loading focus={retried} panel />;
  // A failed background check keeps the panel: data is only missing on a failed first load.
  if (error && data === undefined) {
    return (
      <LoadError
        text={error instanceof NetworkError ? panelMessages.offline : messages.genericError}
        onRetry={() => {
          setRetried(true);
          void refetch();
        }}
      />
    );
  }
  // The one sign-in is at "/", which sends staff on to their company.
  return data ? <PanelHome key={data.id} /> : <Redirect path="/" />;
}

export function PanelApp() {
  const [client] = useState(createPanelClient);
  useEffect(() => {
    document.title = panelMessages.documentTitle;
  }, []);
  return (
    <QueryClientProvider client={client}>
      <PanelGate />
    </QueryClientProvider>
  );
}
