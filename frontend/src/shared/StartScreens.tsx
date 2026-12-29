import { useEffect } from "react";
import { messages } from "./messages";
import { goTo } from "./navigate";
import { useScreenFocus } from "./useScreenFocus";

// A Retry puts the query back to pending, so this screen replaces the Retry button: focus moves
// to the heading instead of dropping to <body>. A fast cold start must not steal focus.
export function Loading({ focus }: { focus: boolean }) {
  const heading = useScreenFocus(focus);
  return (
    <main className="loading-screen">
      <div className="screen-enter flex flex-col items-center gap-4">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary shadow-sm">
          <span
            className="font-headline-md text-headline-md font-bold text-on-primary"
            aria-hidden="true"
          >
            W
          </span>
        </div>
        <h1 ref={heading} tabIndex={-1} className="mb-0 text-center outline-none">
          {messages.appName}
        </h1>
        <span
          aria-hidden="true"
          className="h-6 w-6 animate-spin rounded-full border-2 border-outline-variant border-t-primary motion-reduce:animate-none"
        />
        <p role="status" className="font-body-sm text-body-sm text-on-surface-variant">
          {messages.loading}
        </p>
      </div>
    </main>
  );
}

export function LoadError({ text, onRetry }: { text: string; onRetry: () => void }) {
  const heading = useScreenFocus();
  return (
    <main className="screen">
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
  return <Loading focus={false} />;
}
