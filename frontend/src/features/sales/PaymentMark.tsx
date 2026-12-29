import { messages, paymentChannelNames } from "../../shared/messages";
import type { PaymentChannel, SalePayment } from "./sales";

// Our own round badges: a brand-like colour and the initials, never an official logo. Text colours
// are picked for a contrast of at least 4.5:1 (checked in PaymentMark.test.tsx).
export const BADGES: Partial<Record<PaymentChannel, { initials: string; bg: string; fg: string }>> =
  {
    "mercado-pago": { initials: "MP", bg: "#009EE3", fg: "#00131C" },
    "naranja-x": { initials: "NX", bg: "#FF6A13", fg: "#1F0A00" },
    uala: { initials: "UA", bg: "#3E4095", fg: "#FFFFFF" },
    "cuenta-dni": { initials: "CD", bg: "#00A651", fg: "#00140A" },
    "personal-pay": { initials: "PP", bg: "#0A4DA2", fg: "#FFFFFF" },
    modo: { initials: "MO", bg: "#00C2B2", fg: "#00201D" },
    brubank: { initials: "BR", bg: "#5B2EFF", fg: "#FFFFFF" },
  };

// Material Symbols names; the font is loaded whole (see index.html), so every one of them renders.
const GLYPHS: Record<string, string> = {
  cash: "payments",
  transfer: "swap_horiz",
  bank: "account_balance",
  other: "more_horiz",
  missing: "help",
};

export type PaymentIconId = "cash" | "transfer" | "missing" | PaymentChannel;

export function iconOf(payment: SalePayment | null | undefined): PaymentIconId {
  if (!payment) return "missing";
  return payment.method === "cash" ? "cash" : payment.channel;
}

export function paymentText(payment: SalePayment | null | undefined): string {
  if (!payment) return messages.paymentMissing;
  if (payment.method === "cash") return messages.paymentCash;
  return `${messages.paymentTransfer} · ${paymentChannelNames[payment.channel]}`;
}

// Decorative: the name is always written next to it.
export function PaymentIcon({ id }: { id: PaymentIconId }) {
  const badge = id in BADGES ? BADGES[id as PaymentChannel] : undefined;
  if (badge) {
    return (
      <span
        aria-hidden="true"
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-label-sm text-[11px] font-bold leading-none"
        style={{ backgroundColor: badge.bg, color: badge.fg }}
      >
        {badge.initials}
      </span>
    );
  }
  return (
    <span
      aria-hidden="true"
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-container text-on-surface-variant"
    >
      <span className="material-symbols-outlined text-[20px]">{GLYPHS[id]}</span>
    </span>
  );
}

export function PaymentMark({ payment }: { payment: SalePayment | null | undefined }) {
  return (
    <span className="inline-flex items-center gap-space-xs">
      <PaymentIcon id={iconOf(payment)} />
      <span>{paymentText(payment)}</span>
    </span>
  );
}
