// Exact decimal arithmetic in thousandths (3 places), so 1.4 never becomes 1.3999999.
const SCALE = 1000n;

export class UnknownVehicleType extends Error {
  constructor(type: string) {
    super(`UnknownVehicleType: ${type}`);
  }
}

export class NoYield extends Error {
  constructor() {
    super("NoYield: a yield must be greater than zero");
  }
}

export function toMilli(value: string): bigint {
  const match = /^(\d+)(?:\.(\d{1,3}))?$/.exec(value);
  if (!match) throw new Error(`Not a decimal with up to 3 places: ${value}`);
  return BigInt(match[1] ?? 0) * SCALE + BigInt((match[2] ?? "").padEnd(3, "0"));
}

export function fromMilli(milli: bigint): string {
  const whole = milli / SCALE;
  const fraction = (milli % SCALE).toString().padStart(3, "0");
  return `${whole}.${fraction}`;
}

// Sum of count × weight over every vehicle type in the job (spec: conversion formula).
export function autoEquivalents(
  counts: Record<string, number>,
  weights: Record<string, string>,
): string {
  let total = 0n;
  for (const [type, count] of Object.entries(counts)) {
    const weight = weights[type];
    if (weight === undefined) throw new UnknownVehicleType(type);
    total += BigInt(count) * toMilli(weight);
  }
  return fromMilli(total);
}

// Product units = auto-equivalents ÷ yield, rounded half-up to 3 decimals.
export function unitsFor(autoEq: string, yieldAutos: string): string {
  const yieldMilli = toMilli(yieldAutos);
  if (yieldMilli <= 0n) throw new NoYield();
  const autoMilli = toMilli(autoEq);
  return fromMilli((autoMilli * SCALE + yieldMilli / 2n) / yieldMilli);
}
