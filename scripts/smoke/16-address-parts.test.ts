import { expect, test } from "bun:test";
import { addressParts } from "@/lib/google-maps";

const c = (text: string, ...types: string[]) => ({ text, types });

test("the area never repeats the city, and the nearest match wins", () => {
  const parts = addressParts(
    [
      c("X9Q4+2R", "plus_code"),
      c("Unnamed Road", "route"),
      c("Matwari", "political", "sublocality", "sublocality_level_1"),
      c("Hazaribagh", "locality", "political"),
      c("Jharkhand", "administrative_area_level_1", "political"),
      c("825 301", "postal_code"),
      c("825302", "postal_code"),
    ],
    "Hazaribagh"
  );
  expect(parts).toEqual({ area: "Matwari", city: "Hazaribagh", state: "Jharkhand", pincode: "825301" });
});

test("a picked place leads the area, and missing parts are empty, not undefined", () => {
  expect(addressParts([c("Ranchi", "administrative_area_level_3")], "Korrah Chowk")).toEqual({
    area: "Korrah Chowk",
    city: "Ranchi",
    state: "",
    pincode: "",
  });
});
