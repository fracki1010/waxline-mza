import { useEffect } from "react";
import { PanelSkeleton } from "../features/admin/CompaniesSkeleton";
import { HomeSkeleton } from "../features/home/HomeSkeleton";
import logo from "./logo.svg";
import { messages } from "./messages";
import { goTo } from "./navigate";
import { useScreenFocus } from "./useScreenFocus";

// A Retry puts the query back to pending, so this screen replaces the Retry button: focus moves
// to the heading instead of dropping to <body>. A fast cold start must not steal focus.
export function Loading({ focus, panel = false }: { focus: boolean; panel?: boolean }) {
  const heading = useScreenFocus(focus);
  return (
    <>
      <header className="app-top">
        <img src={logo} alt="" className="h-10 w-10 shrink-0" />
        <h1 ref={heading} tabIndex={-1} className="app-brand outline-none">
          {messages.appName}
        </h1>
      </header>
      {panel ? (
        <main className="mx-auto box-border max-w-[60rem] px-4 pt-[5.25rem] md:px-8 md:pt-24">
          <PanelSkeleton />
        </main>
      ) : (
        <main className="screen app-main">
          <HomeSkeleton />
        </main>
      )}
    </>
  );
}

export function LoadError({ text, onRetry }: { text: string; onRetry: () => void }) {
  const heading = useScreenFocus();
  return (
    <main className="screen">
      <img src={logo} alt="" className="block h-20 w-20" />
      <h1 ref={heading} tabIndex={-1}>
        {messages.appName}
      </h1>
      <p role="alert">{text}</p>
      <button type="button" onClick={onRetry}>
        {messages.retryButton}
      </button>
    </main>
  );
}

// Loading until the browser leaves for `path`. Only ever one hop: the other side never sends back
// without a session change, because both ask the server for the same answer.
export function Redirect({ path }: { path: string }) {
  useEffect(() => goTo(path), [path]);
  return <Loading focus={false} panel={path === "/admin"} />;
}
