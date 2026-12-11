
import type { ProximityLevel } from "@/services/proximity.service";

export type ArrivalState =
  | "NOT_ARRIVED"
  | "APPROACHING"
  | "NEAR_RESTAURANT"
  | "ARRIVED";

export interface ArrivalStateInput {
  currentState: ArrivalState;
  proximityLevel: ProximityLevel;
  consecutiveArrivalReadings: number;
}

export interface ArrivalStatePolicy {
  requiredArrivalReadings: number;
}

export interface ArrivalStateResult {
  previousState: ArrivalState;
  currentState: ArrivalState;
  consecutiveArrivalReadings: number;
  arrivalConfirmed: boolean;
}

export const DEFAULT_ARRIVAL_POLICY: ArrivalStatePolicy = {
  requiredArrivalReadings: 2,
};

const validatePolicy = (policy: ArrivalStatePolicy): void => {
  if (
    !Number.isSafeInteger(policy.requiredArrivalReadings) ||
    policy.requiredArrivalReadings < 1
  ) {
    throw new RangeError(
      "Required arrival readings must be a positive integer.",
    );
  }
};

const validateInput = (input: ArrivalStateInput): void => {
  if (
    !Number.isSafeInteger(input.consecutiveArrivalReadings) ||
    input.consecutiveArrivalReadings < 0
  ) {
    throw new RangeError(
      "Consecutive arrival readings must be a non-negative integer.",
    );
  }
};

/**
 * Advances a reservation's arrival state.
 *
 * State progression is monotonic to avoid GPS fluctuations
 * causing previously reached states to be reversed.
 *
 * The arrivalConfirmed flag is true only once:
 * when the reservation first transitions to ARRIVED.
 *
 * The caller must persist the returned state and reading count
 * atomically to prevent duplicate events across concurrent requests.
 */
export const advanceArrivalState = (
  input: ArrivalStateInput,
  policy: ArrivalStatePolicy = DEFAULT_ARRIVAL_POLICY,
): ArrivalStateResult => {
  validatePolicy(policy);
  validateInput(input);

  const { currentState, proximityLevel } = input;

  if (currentState === "ARRIVED") {
    return {
      previousState: currentState,
      currentState,
      consecutiveArrivalReadings: 0,
      arrivalConfirmed: false,
    };
  }

  let nextState:
  | "NOT_ARRIVED"
  | "APPROACHING"
  | "NEAR_RESTAURANT"
  | "ARRIVED" = currentState;

  if (proximityLevel === "APPROACHING") {
    if (currentState === "NOT_ARRIVED") {
      nextState = "APPROACHING";
    }
  }

  if (proximityLevel === "NEAR_RESTAURANT") {
    nextState = "NEAR_RESTAURANT";
  }

  
let consecutiveArrivalReadings =
  proximityLevel === "ARRIVAL_CANDIDATE"
    ? input.consecutiveArrivalReadings + 1
    : 0;

let arrivalConfirmed = false;

if (proximityLevel === "ARRIVAL_CANDIDATE") {
  if (
    currentState === "NOT_ARRIVED" ||
    currentState === "APPROACHING"
  ) {
    nextState = "NEAR_RESTAURANT";
  }

  if (
    consecutiveArrivalReadings >=
    policy.requiredArrivalReadings
  ) {
    nextState = "ARRIVED";
    consecutiveArrivalReadings = 0;
    arrivalConfirmed = true;
  }
}

return {
  previousState: currentState,
  currentState: nextState,
  consecutiveArrivalReadings,
  arrivalConfirmed,
};
};
