import { messages } from "./messages";

// Spanish text for the refusal codes an outbox entry can carry. The server's own message is English
// and is never shown to staff; an unknown code gets the generic fallback from the caller.
const REFUSAL_TEXT: Record<string, string> = {
  APPOINTMENT_OVERLAP: messages.overlapError,
  CHANGED_ELSEWHERE: messages.changedElsewhereError,
  INSUFFICIENT_STOCK: messages.insufficientStockError,
  INACTIVE_PRODUCT: messages.inactiveProductError,
  INACTIVE_SERVICE: messages.inactiveServiceError,
  ALREADY_CANCELLED: messages.alreadyCancelledError,
  NOT_FOUND: messages.notFoundError,
  VALIDATION_ERROR: messages.validationError,
};

export function refusalText(code: string | undefined): string | null {
  return code !== undefined && Object.hasOwn(REFUSAL_TEXT, code) ? REFUSAL_TEXT[code]! : null;
}
