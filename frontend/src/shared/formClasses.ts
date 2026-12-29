// Stitch form field classes: a labelled column with a token-styled control.
export const FIELD = "flex flex-col gap-1.5 font-label-md text-label-md text-on-surface-variant";
export const INPUT =
  "h-12 w-full rounded-lg border border-outline bg-surface-container-lowest px-3 font-body-lg text-body-lg text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30 transition-[border-color,box-shadow] duration-150 ease-out";

// Sign-in screens: a boxed field on the card, its label and the refusal message.
export const SIGN_IN_INPUT =
  "w-full h-12 bg-surface-container-lowest border border-outline-variant rounded-lg font-body-lg text-body-lg text-on-surface placeholder:text-outline focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 transition-[border-color,box-shadow] duration-150 ease-out";
export const SIGN_IN_LABEL = "block font-label-md text-label-md text-on-surface mb-1.5";
export const ALERT =
  "flex items-center gap-2.5 rounded-xl bg-error-container text-on-error-container px-3.5 py-3 font-body-sm text-body-sm font-medium";
