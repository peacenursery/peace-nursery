/** Home section order merge (lib/home-content.ts mergeHomeContent). Pure, no server. */
import { test, expect } from "bun:test";
import { HOME_DEFAULTS, HOME_SECTIONS, homeContentSchema, mergeHomeContent } from "@/lib/home-content";

test("nothing saved: the default order", () => {
  expect(mergeHomeContent(null).order).toEqual([...HOME_SECTIONS]);
});

test("a section added after the order was saved goes in after its default neighbour", () => {
  // Saved before reviews and gallery existed.
  const saved = HOME_SECTIONS.filter((k) => k !== "reviews" && k !== "gallery");
  const order = mergeHomeContent({ order: saved }).order;
  const before = (k: string) => HOME_SECTIONS[HOME_SECTIONS.indexOf(k as never) - 1];
  expect(order.indexOf("reviews")).toBe(order.indexOf(before("reviews")) + 1);
  expect(order.indexOf("gallery")).toBe(order.indexOf(before("gallery")) + 1);
  expect(order).toEqual([...HOME_SECTIONS]);
});

test("a custom saved order is kept, and unknown keys are dropped", () => {
  const order = mergeHomeContent({ order: ["trust", "hero", "nope"] }).order;
  // The saved relative order holds; missing sections slot in around it.
  expect(order.indexOf("trust")).toBeLessThan(order.indexOf("hero"));
  expect(order[0]).toBe("trust");
  expect(order).not.toContain("nope");
  expect(new Set(order).size).toBe(HOME_SECTIONS.length);
});

test("content saved before newer fields existed fills them in, keeps what was typed, and can be saved again", () => {
  const merged = mergeHomeContent({ hero: { headline: "Mine" }, categories: { title: "Shop" }, footer: { tagline: "Hi" } });
  expect(merged.hero.headline).toBe("Mine");
  expect(merged.hero.courierValue).toBe(HOME_DEFAULTS.hero.courierValue);
  expect(merged.categories.tiles).toHaveLength(8);
  expect(merged.footer.columns).toHaveLength(3);
  expect(homeContentSchema.safeParse(merged).success).toBe(true);
});

test("contact details: a broken email or phone is refused, empty ones are fine", () => {
  const save = (contact: object) => homeContentSchema.safeParse({ ...HOME_DEFAULTS, contact: { email: "", phone: "", address: "", ...contact } }).success;
  expect(save({})).toBe(true);
  expect(save({ email: "contact@example.com", phone: "+91 98765 43210" })).toBe(true);
  expect(save({ email: "contact@" })).toBe(false);
  expect(save({ phone: "+91 XXXXX XXXXX" })).toBe(false);
});
