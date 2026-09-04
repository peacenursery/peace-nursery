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
 * Adjacent cell centres sit about edge × √3 apart. Dividing by 1.5 instead
 * overshoots slightly, so coverage errs toward including a boundary cell
 * rather than excluding a customer who is genuinely in range.
 */
export function cellsCoveringDisk(
  lat: number,
  lng: number,
  radiusKm: number,
  res: number = DEFAULT_H3_RESOLUTION
): string[] {
  const centre = latLngToCell(lat, lng, res);
  const edgeKm = getHexagonEdgeLengthAvg(res, UNITS.km);
  const rings = Math.max(1, Math.ceil(radiusKm / (edgeKm * 1.5)));
  return gridDisk(centre, rings);
}
