import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { messages } from "../../shared/messages";
import { useSignOutPending } from "../../shared/pendingSignOut";
import { useScreenFocus } from "../../shared/useScreenFocus";
import { OfflineBanner } from "./OfflineBanner";
import { useSignIn } from "./session";

const INPUT =
  "w-full h-12 bg-surface-container-lowest border border-outline-variant rounded-lg font-body-lg text-body-lg text-on-surface placeholder:text-outline focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 transition-[border-color,box-shadow] duration-150 ease-out";
const LABEL = "block font-label-md text-label-md text-on-surface mb-1.5";
const ALERT =
  "flex items-center gap-2.5 rounded-xl bg-error-container text-on-error-container px-3.5 py-3 font-body-sm text-body-sm font-medium";

export function SignIn() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const busy = useRef(false); // same-tick guard: isPending only updates after a render
  const notice = useSignOutPending();
  const { mutate, isPending, error } = useSignIn();

  const heading = useScreenFocus();
  const alertId = useId();
  const usernameRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const alertRef = useRef<HTMLParagraphElement>(null);
  const missing = error?.messageId === "validationRequired";
  const blank = {
    username: username.trim() === "",
    password: password === "",
  };
  // Per field: wrong credentials concern both; "required" only the empty ones.
  const invalidFor = (empty: boolean) =>
    error?.messageId === "wrongCredentials" || (missing && empty) || undefined;
  const describedBy = (empty: boolean) => (error && (!missing || empty) ? alertId : undefined);

  // After a failed attempt focus what the message is about: the password, the first empty field,
  // or else the message itself.
  useEffect(() => {
    if (!error) return;
    const empty = [usernameRef.current, passwordRef.current].find(
      (input) => input && (input.name === "username" ? input.value.trim() : input.value) === "",
    );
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
    if (busy.current || isPending) return;
    busy.current = true;
    mutate(
      { username, password },
      {
        onError: (err) => {
          if (err.messageId === "wrongCredentials" || err.messageId === "locked") setPassword("");
        },
        onSettled: () => {
          busy.current = false;
        },
      },
    );
  };

  return (
    <main className="flex min-h-[100dvh] flex-col justify-between bg-surface px-4 py-8 text-on-surface antialiased">
      <section className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center">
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
          <div className="mb-6">
            <h1
              ref={heading}
              tabIndex={-1}
              className="mb-1 font-headline-md text-headline-md text-on-surface outline-none"
            >
              {messages.signInTitle}
            </h1>
            <p className="font-body-md text-body-md text-on-surface-variant">
              {messages.signInSubtitle}
            </p>
          </div>
          <form onSubmit={onSubmit} className="space-y-4" noValidate>
            <div>
              <label className={LABEL} htmlFor="username">
                {messages.usernameLabel}
              </label>
              <input
                id="username"
                name="username"
                className={INPUT + " px-3.5"}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                ref={usernameRef}
                aria-invalid={invalidFor(blank.username)}
                aria-describedby={describedBy(blank.username)}
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
              />
            </div>
            <div>
              <label className={LABEL} htmlFor="password">
                {messages.passwordLabel}
              </label>
              <div className="relative flex items-center">
                <input
                  id="password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  className={INPUT + " pl-3.5 pr-12"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  ref={passwordRef}
                  aria-invalid={invalidFor(blank.password)}
                  aria-describedby={describedBy(blank.password)}
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  aria-label={showPassword ? messages.hidePassword : messages.showPassword}
                  className="absolute right-0.5 flex h-11 min-h-[44px] w-11 min-w-[44px] items-center justify-center p-0 rounded-lg text-on-surface-variant transition-[background-color,transform] duration-150 ease-out hover:bg-surface-container active:scale-95"
                  onClick={() => setShowPassword((shown) => !shown)}
                >
                  <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
                    {showPassword ? "visibility_off" : "visibility"}
                  </span>
                </button>
              </div>
            </div>
            {notice && !error && (
              <p role="alert" className={ALERT}>
                {messages.signOutNotConfirmed}
              </p>
            )}
            <div className="pt-2">
              <button
                type="submit"
                aria-disabled={isPending}
                aria-busy={isPending}
                className="flex h-12 min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-primary font-label-lg text-label-lg text-on-primary transition-[background-color,transform] duration-150 ease-out hover:bg-primary-container active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-75"
              >
                {isPending ? messages.signingIn : messages.signInButton}
              </button>
            </div>
            {error && (
              <p
                role="alert"
                id={alertId}
                ref={alertRef}
                tabIndex={-1}
                className={ALERT + " outline-none"}
              >
                {messages[error.messageId]}
              </p>
            )}
          </form>
        </div>
      </section>
      <footer className="mx-auto flex w-full max-w-sm items-center justify-center gap-1.5 pb-2 pt-6 text-on-surface-variant/80">
        <OfflineBanner />
      </footer>
    </main>
  );
}
