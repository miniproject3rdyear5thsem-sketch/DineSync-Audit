
const EARTH_RADIUS_METERS = 6_371_008.8;

export interface Coordinates {
  latitude: number;
  longitude: number;
}

const validateCoordinates = (
  coordinates: Coordinates,
  label: string,
): void => {
  if (
    !Number.isFinite(coordinates.latitude) ||
    coordinates.latitude < -90 ||
    coordinates.latitude > 90
  ) {
    throw new RangeError(`${label}: Invalid latitude.`);
  }

  if (
    !Number.isFinite(coordinates.longitude) ||
    coordinates.longitude < -180 ||
    coordinates.longitude > 180
  ) {
    throw new RangeError(`${label}: Invalid longitude.`);
  }
};

const toRadians = (degrees: number): number =>
  (degrees * Math.PI) / 180;

/**
 * Calculates the great-circle distance between two geographical
 * coordinates using the Haversine formula.
 *
 * @returns Distance in metres.
 */
export const calculateDistanceMeters = (
  origin: Coordinates,
  destination: Coordinates,
): number => {
  validateCoordinates(origin, "Origin");
  validateCoordinates(destination, "Destination");

  const latitudeDifference = toRadians(
    destination.latitude - origin.latitude,
  );

  const longitudeDifference = toRadians(
    destination.longitude - origin.longitude,
  );

  const originLatitude = toRadians(origin.latitude);
  const destinationLatitude = toRadians(destination.latitude);

  const haversine =
    Math.sin(latitudeDifference / 2) ** 2 +
    Math.cos(originLatitude) *
      Math.cos(destinationLatitude) *
      Math.sin(longitudeDifference / 2) ** 2;

  // Protect against floating-point rounding outside [0, 1].
  const boundedHaversine = Math.min(
    1,
    Math.max(0, haversine),
  );

  const centralAngle =
    2 *
    Math.atan2(
      Math.sqrt(boundedHaversine),
      Math.sqrt(1 - boundedHaversine),
    );

  return EARTH_RADIUS_METERS * centralAngle;
};
