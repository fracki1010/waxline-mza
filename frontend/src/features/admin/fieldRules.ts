import { panelMessages } from "./messages";

// The server's own rules, so that a mistake is shown next to its field.
export const requiredProblem = (value: string) =>
  value.trim() === "" ? panelMessages.required : undefined;

export const passwordProblem = (value: string) =>
  value.normalize("NFKC").length < 10 ? panelMessages.passwordTooShort : undefined;
