import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { SIGN_IN_INPUT, SIGN_IN_LABEL } from "../../shared/formClasses";
import { messages } from "../../shared/messages";
import { PasswordInput } from "../../shared/PasswordInput";
import type { SignInError } from "../../shared/signInError";
import { useScreenFocus } from "../../shared/useScreenFocus";
import { AreaBadge } from "./AreaBadge";
import { PanelAlert } from "./PanelAlert";
import { panelMessages } from "./messages";
import { usePanelSignIn } from "./session";

export function PanelSignIn() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const busy = useRef(false); // same-tick guard: isPending only updates after a render
  const { mutate, isPending, error } = usePanelSignIn();
  const heading = useScreenFocus();
  const alertId = useId();
  const usernameRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const alertRef = useRef<HTMLParagraphElement>(null);
  const missing = error?.messageId === "validationRequired";
  // Wrong credentials concern both fields; "required" only the empty ones.
  const refused = (value: string) => {
    const concerned = error?.messageId === "wrongCredentials" || (missing && value.trim() === "");
    return concerned ? { "aria-invalid": true, "aria-describedby": alertId } : {};
  };
  // The panel's own wording where it differs from the staff app's.
  const textOf = (id: SignInError["messageId"]) =>
    id in panelMessages ? panelMessages[id as "wrongCredentials"] : messages[id];

  // After a refusal, focus what it is about: the password, the first empty field or the message.
  useEffect(() => {
    if (!error) return;
    const empty = [usernameRef.current, passwordRef.current].find((i) => i?.value.trim() === "");
    const target =
      error.messageId === "wrongCredentials"
        ? passwordRef.current
        : error.messageId === "validationRequired"
          ? empty
          : null;
    (target ?? alertRef.current)?.focus();
  }, [error]);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (busy.current) return;
    busy.current = true;
    mutate(
      { username, password },
      {
        onError: ({ messageId }) => {
          if (messageId === "wrongCredentials" || messageId === "locked") setPassword("");
        },
        onSettled: () => {
          busy.current = false;
        },
      },
    );
  };

  return (
    <main className="flex min-h-[100dvh] flex-col justify-center bg-surface px-4 py-8 text-on-surface antialiased">
      <div className="screen-enter mx-auto box-border w-full max-w-sm rounded-2xl border border-outline-variant/60 bg-surface-container-lowest p-6 shadow-sm">
        <div className="mb-6 flex items-center gap-3">
          <span
            className="flex h-11 w-11 shrink-0 select-none items-center justify-center rounded-xl bg-primary font-headline-md text-headline-md font-bold text-on-primary shadow-sm"
            aria-hidden="true"
          >
            W
          </span>
          <span className="font-headline-sm text-headline-sm font-bold tracking-tight">
            {messages.appName}
          </span>
          <AreaBadge />
        </div>
        <h1
          ref={heading}
          tabIndex={-1}
          className="mt-0 mb-1 font-headline-md text-headline-md outline-none"
        >
          {panelMessages.signInTitle}
        </h1>
        <p className="mb-6 font-body-md text-body-md text-on-surface-variant">
          {panelMessages.signInSubtitle}
        </p>
        <form onSubmit={onSubmit} className="grid gap-4" noValidate>
          {error && (
            <PanelAlert id={alertId} ref={alertRef} tabIndex={-1}>
              {textOf(error.messageId)}
            </PanelAlert>
          )}
          <div>
            <label className={SIGN_IN_LABEL} htmlFor="username">
              {messages.usernameLabel}
            </label>
            <input
              id="username"
              name="username"
              className={SIGN_IN_INPUT + " px-3.5"}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              ref={usernameRef}
              {...refused(username)}
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
            />
          </div>
          <div>
            <label className={SIGN_IN_LABEL} htmlFor="password">
              {messages.passwordLabel}
            </label>
            <PasswordInput
              id="password"
              name="password"
              className={SIGN_IN_INPUT}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              ref={passwordRef}
              {...refused(password)}
              autoComplete="current-password"
            />
          </div>
          <button
            type="submit"
            aria-disabled={isPending}
            aria-busy={isPending}
            className="mt-2 flex h-12 min-h-[48px] w-full items-center justify-center rounded-xl bg-primary font-label-lg text-label-lg text-on-primary transition-[background-color,transform] duration-150 ease-out active:scale-[0.97]"
          >
            {isPending ? messages.signingIn : messages.signInButton}
          </button>
        </form>
      </div>
    </main>
  );
}
