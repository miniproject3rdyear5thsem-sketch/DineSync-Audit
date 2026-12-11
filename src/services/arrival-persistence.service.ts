import {
  findReservationArrivalState,
  updateReservationArrivalState,
} from "@/repositories/reservation.repository";

import {
  advanceArrivalState,
  type ArrivalState,
} from "@/services/arrival-state.service";

import type { ProximityLevel } from "@/services/proximity.service";

export const ARRIVAL_RESERVATION_NOT_FOUND = "ARRIVAL_RESERVATION_NOT_FOUND";

export const ARRIVAL_RESERVATION_NOT_ACTIVE = "ARRIVAL_RESERVATION_NOT_ACTIVE";

export const ARRIVAL_LOCATION_TIMESTAMP_INVALID =
  "ARRIVAL_LOCATION_TIMESTAMP_INVALID";

export const ARRIVAL_LOCATION_OUT_OF_ORDER = "ARRIVAL_LOCATION_OUT_OF_ORDER";

export const ARRIVAL_UPDATE_CONFLICT = "ARRIVAL_UPDATE_CONFLICT";

const MAX_UPDATE_ATTEMPTS = 5;

export const persistArrivalReading = async (
  reservationId: string,
  locationTimestamp: Date,
  proximityLevel: ProximityLevel,
  receivedAt: Date = new Date(),
  distanceMeters: number | null = null,
  accuracyMeters: number | null = null,
) => {
  if (
    !Number.isFinite(locationTimestamp.getTime()) ||
    !Number.isFinite(receivedAt.getTime()) ||
    (distanceMeters !== null &&
      (!Number.isFinite(distanceMeters) || distanceMeters < 0)) ||
    (accuracyMeters !== null &&
      (!Number.isFinite(accuracyMeters) || accuracyMeters <= 0))
  ) {
    throw new Error(ARRIVAL_LOCATION_TIMESTAMP_INVALID);
  }

  for (let attempt = 0; attempt < MAX_UPDATE_ATTEMPTS; attempt += 1) {
    const reservation = await findReservationArrivalState(reservationId);

    if (!reservation) {
      throw new Error(ARRIVAL_RESERVATION_NOT_FOUND);
    }

    if (reservation.status !== "CONFIRMED") {
      throw new Error(ARRIVAL_RESERVATION_NOT_ACTIVE);
    }

    if (
      reservation.lastLocationTimestamp &&
      locationTimestamp.getTime() <= reservation.lastLocationTimestamp.getTime()
    ) {
      throw new Error(ARRIVAL_LOCATION_OUT_OF_ORDER);
    }

    const currentState: ArrivalState = reservation.arrivalState;

    const next = advanceArrivalState({
      currentState,
      proximityLevel,
      consecutiveArrivalReadings: reservation.consecutiveArrivalReadings,
    });

    const updated = await updateReservationArrivalState({
      id: reservation.id,
      expectedState: reservation.arrivalState,
      expectedConsecutiveReadings: reservation.consecutiveArrivalReadings,
      expectedLocationTimestamp: reservation.lastLocationTimestamp,
      arrivalState: next.currentState,
      consecutiveArrivalReadings: next.consecutiveArrivalReadings,
      locationTimestamp,
      receivedAt,
      arrivalConfirmed: next.arrivalConfirmed,
      distanceMeters,
      accuracyMeters,
    });

    if (updated) {
      return {
        reservationId: reservation.id,
        previousState: next.previousState,
        currentState: next.currentState,
        consecutiveArrivalReadings: next.consecutiveArrivalReadings,
        arrivalConfirmed: next.arrivalConfirmed,
        arrivedAt: next.arrivalConfirmed ? receivedAt : reservation.arrivedAt,
        processed: true,
      };
    }
  }

  throw new Error(ARRIVAL_UPDATE_CONFLICT);
};
