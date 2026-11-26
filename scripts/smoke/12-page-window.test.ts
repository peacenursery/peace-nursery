/** The numbered pager's window (components/admin/admin-pagination.tsx). Pure, no server. */
import { test, expect } from "bun:test";
import { pageWindow } from "@/components/admin/admin-pagination";

test("short lists show every page", () => {
  expect(pageWindow(1, 1)).toEqual([1]);
  expect(pageWindow(2, 5)).toEqual([1, 2, 3, 4, 5]);
});

test("long lists keep first, last and the neighbours, with gaps", () => {
  expect(pageWindow(1, 20)).toEqual([1, 2, 3, 4, null, 20]);
  expect(pageWindow(10, 20)).toEqual([1, null, 9, 10, 11, null, 20]);
  expect(pageWindow(20, 20)).toEqual([1, null, 17, 18, 19, 20]);
});

test("a one-page gap shows the page instead of an ellipsis", () => {
  expect(pageWindow(4, 20)).toEqual([1, 2, 3, 4, 5, null, 20]);
  // Two or more pages missing still collapse to one ellipsis.
  expect(pageWindow(5, 20)).toEqual([1, null, 4, 5, 6, null, 20]);
});
