/**
 * Cart lines as text, "variantId:2,variantId:1": how a visitor's cart is kept
 * in local storage, and how it and "Buy now" travel in a link. Up to 50 lines.
 */
export const CART_LINES = /^[\w-]{1,64}:[1-9]\d{0,2}(,[\w-]{1,64}:[1-9]\d{0,2}){0,49}$/;
export const MAX_CART_LINES = 50;
export const MAX_LINE_QUANTITY = 999;

export const parseLines = (lines: string) =>
  new Map(lines ? lines.split(",").map((l) => [l.split(":")[0]!, Number(l.split(":")[1])] as const) : []);

export const formatLines = (lines: Map<string, number>) => [...lines].map(([id, n]) => `${id}:${n}`).join(",");
