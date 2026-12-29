import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { paymentChannelNames } from "../../shared/messages";
import { BADGES, PaymentMark, paymentText } from "./PaymentMark";
import { PAYMENT_CHANNELS } from "./sales";

// WCAG relative luminance and contrast ratio of two #rrggbb colours.
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
}

describe("PaymentMark", () => {
  it("names every channel in the messages", () => {
    for (const id of PAYMENT_CHANNELS) {
      expect(paymentChannelNames[id], id).toBeTruthy();
    }
  });

  it("gives every wallet badge a text colour with contrast of at least 4.5:1", () => {
    const wallets = Object.entries(BADGES);
    expect(wallets).toHaveLength(7);
    for (const [id, { bg, fg }] of wallets) {
      expect(contrast(bg, fg), id).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("reads cash, a transfer with its channel, and a missing payment", () => {
    expect(paymentText({ method: "cash" })).toBe("Efectivo");
    expect(paymentText({ method: "transfer", channel: "mercado-pago" })).toBe(
      "Transferencia · Mercado Pago",
    );
    expect(paymentText(null)).toBe("Sin registrar");
    expect(paymentText(undefined)).toBe("Sin registrar");
  });

  it("hides the icon from assistive technology because the name is always next to it", () => {
    const { container } = render(
      <PaymentMark payment={{ method: "transfer", channel: "naranja-x" }} />,
    );
    expect(screen.getByText("Transferencia · Naranja X")).toBeInTheDocument();
    const icon = container.querySelector("[aria-hidden='true']");
    expect(icon).not.toBeNull();
    expect(icon).toHaveTextContent("NX");
  });
});
