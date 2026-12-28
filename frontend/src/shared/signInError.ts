import type { messages } from "./messages";

type TextId = {
  [K in keyof typeof messages]: (typeof messages)[K] extends string ? K : never;
}[keyof typeof messages];

export class SignInError extends Error {
  constructor(readonly messageId: TextId) {
    super(messageId);
    this.name = "SignInError";
  }
}

async function errorCode(res: Response): Promise<unknown> {
  const body: unknown = await res.json().catch(() => null);
  return (body as { error?: { code?: unknown } } | null)?.error?.code;
}

// What a refused sign-in means, the same for staff and for the panel.
export async function signInRefusal(res: Response): Promise<SignInError> {
  if (res.status === 401) return new SignInError("wrongCredentials");
  if (res.status === 400) return new SignInError("validationRequired");
  if (res.status === 429) {
    const code = await errorCode(res);
    if (code === "LOCKED") return new SignInError("locked");
    if (code === "TOO_MANY_REQUESTS") return new SignInError("serverBusy");
  }
  return new SignInError("genericError");
}
