/**
 * All internal calculations use paise (1/100 of a rupee) as integers
 * to avoid floating-point errors. Convert at system boundaries only.
 */

export function toPaise(rupees: number): number {
  return Math.round(rupees * 100);
}

export function toRupees(paise: number): number {
  return Math.round(paise) / 100;
}

export function roundPaise(paise: number): number {
  return Math.round(paise);
}

export function applyPercentage(
  amountPaise: number,
  percent: number,
  maxDiscountPaise?: number
): number {
  let discount = roundPaise((amountPaise * percent) / 100);
  if (maxDiscountPaise !== undefined && discount > maxDiscountPaise) {
    discount = maxDiscountPaise;
  }
  return Math.max(0, discount);
}

export function applyFlat(amountPaise: number, discountPaise: number): number {
  return Math.max(0, Math.min(discountPaise, amountPaise));
}

export function clampNonNegative(value: number): number {
  return Math.max(0, roundPaise(value));
}

export function decimalToPaise(decimal: unknown): number {
  return toPaise(Number(decimal));
}

export function formatINR(paise: number): string {
  // ₹120 or ₹120.50, never ₹120.5.
  return `₹${toRupees(paise).toLocaleString("en-IN", { minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
}
