import { apiError, apiOk, HttpError } from "@/lib/http-error";
import { getReservationSession } from "@/lib/reservation-session";
import { createLocationUpdateSchema } from "@/lib/validators/location";
import {
  ARRIVAL_MONITORING_WINDOW_CLOSED,
  ARRIVAL_RESERVATION_MISMATCH,
  ARRIVAL_RESERVATION_NOT_ACTIVE as AUTH_RESERVATION_NOT_ACTIVE,
  ARRIVAL_RESERVATION_NOT_FOUND as AUTH_RESERVATION_NOT_FOUND,
  ARRIVAL_SESSION_REQUIRED,
  authorizeReservationArrival,
} from "@/services/arrival-authorization.service";
import { evaluateRestaurantProximity } from "@/services/proximity.service";
import {
  ARRIVAL_LOCATION_OUT_OF_ORDER,
  ARRIVAL_LOCATION_TIMESTAMP_INVALID,
  ARRIVAL_RESERVATION_NOT_ACTIVE as PERSIST_RESERVATION_NOT_ACTIVE,
  ARRIVAL_RESERVATION_NOT_FOUND as PERSIST_RESERVATION_NOT_FOUND,
  ARRIVAL_UPDATE_CONFLICT,
  persistArrivalReading,
} from "@/services/arrival-persistence.service";

const toArrivalHttpError = (error: unknown): HttpError => {
  const code = error instanceof Error ? error.message : "";

  switch (code) {
    case ARRIVAL_SESSION_REQUIRED:
      return new HttpError(
        401,
        "ARRIVAL_SESSION_REQUIRED",
        "A valid reservation session is required.",
      );

    case AUTH_RESERVATION_NOT_FOUND:
    case PERSIST_RESERVATION_NOT_FOUND:
      return new HttpError(
        404,
        "RESERVATION_NOT_FOUND",
        "The reservation could not be found.",
      );

    case ARRIVAL_RESERVATION_MISMATCH:
      return new HttpError(
        403,
        "RESERVATION_SESSION_MISMATCH",
        "This session cannot access that reservation.",
      );

    case AUTH_RESERVATION_NOT_ACTIVE:
    case PERSIST_RESERVATION_NOT_ACTIVE:
      return new HttpError(
        409,
        "RESERVATION_NOT_ACTIVE",
        "Arrival monitoring is only available for confirmed reservations.",
      );

    case ARRIVAL_MONITORING_WINDOW_CLOSED:
      return new HttpError(
        403,
        "ARRIVAL_MONITORING_WINDOW_CLOSED",
        "Arrival monitoring is outside the reservation window.",
      );

    case ARRIVAL_LOCATION_OUT_OF_ORDER:
      return new HttpError(
        409,
        "STALE_LOCATION_READING",
        "This location reading is older than the last accepted reading.",
      );

    case ARRIVAL_LOCATION_TIMESTAMP_INVALID:
      return new HttpError(
        400,
        "INVALID_LOCATION_TIMESTAMP",
        "The location timestamp is invalid.",
      );

    case ARRIVAL_UPDATE_CONFLICT:
      return new HttpError(
        409,
        "ARRIVAL_UPDATE_CONFLICT",
        "The arrival state changed concurrently. Please retry.",
      );

    default:
      return new HttpError(500, "INTERNAL", "Something went wrong.");
  }
};

/**
 * Accepts a single customer GPS reading for the active reservation session.
 * Coordinates are used in memory for proximity evaluation and are never stored.
 * Only the calculated distance and GPS accuracy are persisted.
 * This endpoint does not release or create kitchen orders.
 */
export const POST = async (request: Request): Promise<Response> => {
  try {
    const body: unknown = await request.json().catch(() => null);
    const session = await getReservationSession();
    const authorized = await authorizeReservationArrival(session);

    const receivedAt = new Date();

    const parsed = createLocationUpdateSchema({
      now: receivedAt.getTime(),
    }).safeParse(body);

    if (!parsed.success) {
      const fieldErrors: Record<string, string[]> = {};

      for (const issue of parsed.error.issues) {
        const key = issue.path.map(String).join(".") || "form";
        (fieldErrors[key] ??= []).push(issue.message);
      }

      return apiError(
        new HttpError(
          400,
          "INVALID_LOCATION",
          "Location validation failed.",
          fieldErrors,
        ),
      );
    }

    const { latitude, longitude, accuracyMeters, timestamp } = parsed.data;
    const restaurant = authorized.restaurant;

    if (
      !restaurant ||
      typeof restaurant.latitude !== "number" ||
      !Number.isFinite(restaurant.latitude) ||
      typeof restaurant.longitude !== "number" ||
      !Number.isFinite(restaurant.longitude)
    ) {
      throw new HttpError(
        503,
        "RESTAURANT_LOCATION_UNAVAILABLE",
        "The restaurant location is not configured.",
      );
    }

    const proximity = evaluateRestaurantProximity(
      { latitude, longitude, accuracyMeters },
      {
        latitude: restaurant.latitude,
        longitude: restaurant.longitude,
      },
    );

    const arrival = await persistArrivalReading(
      authorized.reservationId,
      new Date(timestamp),
      proximity.level,
      receivedAt,
      proximity.distanceMeters,
      accuracyMeters,
    );

    return apiOk({
      reservationId: arrival.reservationId,
      arrivalState: arrival.currentState,
      previousArrivalState: arrival.previousState,
      proximityLevel: proximity.level,
      distanceMeters: Math.round(proximity.distanceMeters),
      accuracyMeters,
      arrivalConfirmed: arrival.arrivalConfirmed,
      arrivedAt: arrival.arrivedAt?.toISOString() ?? null,
    });
  } catch (error) {
    if (error instanceof HttpError) {
      return apiError(error);
    }

    return apiError(toArrivalHttpError(error));
  }
};
