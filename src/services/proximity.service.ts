
import {
  calculateDistanceMeters,
  type Coordinates,
} from "@/lib/geo/distance";

export const DEFAULT_PROXIMITY_THRESHOLDS = {
  approachingMeters: 1000,
  nearRestaurantMeters: 500,
  arrivalCandidateMeters: 200,
} as const;

export interface ProximityThresholds {
  approachingMeters: number;
  nearRestaurantMeters: number;
  arrivalCandidateMeters: number;
}

export type ProximityLevel =
  | "OUTSIDE"
  | "APPROACHING"
  | "NEAR_RESTAURANT"
  | "ARRIVAL_CANDIDATE";

export interface CustomerLocation extends Coordinates {
  accuracyMeters: number;
}

export interface ProximityResult {
  distanceMeters: number;
  accuracyMeters: number;
  upperBoundDistanceMeters: number;
  level: ProximityLevel;
}

const validateThresholds = (
  thresholds: ProximityThresholds,
): void => {
  const values = [
    thresholds.approachingMeters,
    thresholds.nearRestaurantMeters,
    thresholds.arrivalCandidateMeters,
  ];

  if (
    values.some((value) => !Number.isFinite(value) || value <= 0)
  ) {
    throw new RangeError("Proximity thresholds must be positive finite numbers.");
  }

  if (
    thresholds.approachingMeters <= thresholds.nearRestaurantMeters ||
    thresholds.nearRestaurantMeters <= thresholds.arrivalCandidateMeters
  ) {
    throw new RangeError(
      "Proximity thresholds must be strictly descending.",
    );
  }
};

/**
 * Evaluates customer proximity to a restaurant.
 *
 * GPS accuracy is used conservatively: the upper-bound distance
 * is calculated as measured distance plus reported accuracy.
 *
 * This function does not confirm arrival or trigger food preparation.
 */
export const evaluateRestaurantProximity = (
  customer: CustomerLocation,
  restaurant: Coordinates,
  thresholds: ProximityThresholds =
    DEFAULT_PROXIMITY_THRESHOLDS,
): ProximityResult => {
  validateThresholds(thresholds);

  if (
    !Number.isFinite(customer.accuracyMeters) ||
    customer.accuracyMeters <= 0
  ) {
    throw new RangeError("GPS accuracy must be a positive finite number.");
  }

  const distanceMeters = calculateDistanceMeters(
    customer,
    restaurant,
  );

  const upperBoundDistanceMeters =
    distanceMeters + customer.accuracyMeters;

  let level: ProximityLevel = "OUTSIDE";

  if (
    upperBoundDistanceMeters <=
    thresholds.arrivalCandidateMeters
  ) {
    level = "ARRIVAL_CANDIDATE";
  } else if (
    upperBoundDistanceMeters <=
    thresholds.nearRestaurantMeters
  ) {
    level = "NEAR_RESTAURANT";
  } else if (
    upperBoundDistanceMeters <=
    thresholds.approachingMeters
  ) {
    level = "APPROACHING";
  }

  return {
    distanceMeters,
    accuracyMeters: customer.accuracyMeters,
    upperBoundDistanceMeters,
    level,
  };
};
