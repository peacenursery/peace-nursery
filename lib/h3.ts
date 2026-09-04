import { latLngToCell, gridDisk, getHexagonEdgeLengthAvg, UNITS } from "h3-js";

/**
 * Resolution 8: ~0.74 km² per cell, ~460 m edge.
 * Res 7 is too coarse for a delivery boundary; res 9 stores ~3,000 cells
 * per zone for precision no operator can act on.
 */
export const DEFAULT_H3_RESOLUTION = 8;

/** The H3 cell containing a point. */
export function cellForPoint(
  lat: number,
  lng: number,
  res: number = DEFAULT_H3_RESOLUTION
): string {
  return latLngToCell(lat, lng, res);
}

/**
 * Every cell within roughly `radiusKm` of a point.
 *
 * Adjacent cell centres sit edge × √3 apart, so ring k reaches roughly
 * k × edge × √3 from the centre. Using that spacing keeps the generated
 * disk close to the radius an operator actually configured.
 *
 * An earlier version divided by 1.5 instead of √3 (~1.732). That is a ~15%
 * smaller step, which compounds into a ~29% larger disk: a 10 km radius
 * produced cells reaching 12.9 km, promising Quick delivery ~2.9 km outside
 * the stated service area. Coverage still rounds UP to a whole ring, so it
 * errs slightly inclusive — but by one ring, not by a third of the radius.
 */
const CELL_SPACING_FACTOR = Math.sqrt(3);

export function cellsCoveringDisk(
  lat: number,
  lng: number,
  radiusKm: number,
  res: number = DEFAULT_H3_RESOLUTION
): string[] {
  const centre = latLngToCell(lat, lng, res);
  const edgeKm = getHexagonEdgeLengthAvg(res, UNITS.km);
  const rings = Math.max(1, Math.ceil(radiusKm / (edgeKm * CELL_SPACING_FACTOR)));
  return gridDisk(centre, rings);
}
