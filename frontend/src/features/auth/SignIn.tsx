import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { messages } from "../../shared/messages";
import { ALERT, SIGN_IN_INPUT, SIGN_IN_LABEL } from "../../shared/formClasses";
import { PasswordInput } from "../../shared/PasswordInput";
import { useSignOutPending } from "../../shared/pendingSignOut";
import { useScreenFocus } from "../../shared/useScreenFocus";
import { readCompanyCode } from "../../shared/companyCode";
import { OfflineBanner } from "./OfflineBanner";
import { Suspended } from "./Suspended";
import { useSignIn } from "./session";

export function SignIn() {
  const [companyCode, setCompanyCode] = useState(readCompanyCode);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const busy = useRef(false); // same-tick guard: isPending only updates after a render
  const notice = useSignOutPending();
  const { mutate, isPending, error, reset } = useSignIn();
  const suspended = error?.messageId === "suspendedText";

  // Enabled again when the form returns, so focus does not drop to <body>.
  const heading = useScreenFocus(!suspended);
  const alertId = useId();
  const companyCodeRef = useRef<HTMLInputElement>(null);
  const usernameRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const alertRef = useRef<HTMLParagraphElement>(null);
  const missing = error?.messageId === "validationRequired";
  const blank = {
    companyCode: companyCode.trim() === "",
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
    const empty = [companyCodeRef.current, usernameRef.current, passwordRef.current].find(
      (input) => input && (input.name === "password" ? input.value : input.value.trim()) === "",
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
      { companyCode, username, password },
      {
        onError: (err) => {
          if (["wrongCredentials", "locked", "suspendedText"].includes(err.messageId))
            setPassword("");
        },
        onSettled: () => {
          busy.current = false;
        },
      },
    );
  };

  if (suspended) return <Suspended onSignOut={reset} />;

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
              <label className={SIGN_IN_LABEL} htmlFor="companyCode">
                {messages.companyCodeLabel}
              </label>
              <input
                id="companyCode"
                name="companyCode"
                className={SIGN_IN_INPUT + " px-3.5"}
                value={companyCode}
                onChange={(e) => setCompanyCode(e.target.value)}
                ref={companyCodeRef}
                aria-invalid={invalidFor(blank.companyCode)}
                aria-describedby={describedBy(blank.companyCode)}
                autoComplete="off"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
              />
            </div>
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
                aria-invalid={invalidFor(blank.username)}
                aria-describedby={describedBy(blank.username)}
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
                aria-invalid={invalidFor(blank.password)}
                aria-describedby={describedBy(blank.password)}
                autoComplete="current-password"
              />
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
