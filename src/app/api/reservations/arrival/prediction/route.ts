
import { apiError, apiOk, HttpError } from "@/lib/http-error";
import { getReservationSession } from "@/lib/reservation-session";
import { createLocationUpdateSchema } from "@/lib/validators/location";
import {
  ARRIVAL_MONITORING_WINDOW_CLOSED,
  ARRIVAL_RESERVATION_MISMATCH,
  ARRIVAL_RESERVATION_NOT_ACTIVE,
  ARRIVAL_RESERVATION_NOT_FOUND,
  ARRIVAL_SESSION_REQUIRED,
  authorizeReservationArrival,
} from "@/services/arrival-authorization.service";
import { predictCustomerArrivalFromLocation } from "@/services/arrival-prediction.service";

export const runtime = "nodejs";

const toAuthorizationError = (error: unknown): HttpError => {
  const code = error instanceof Error ? error.message : "";

  switch (code) {
    case ARRIVAL_SESSION_REQUIRED:
      return new HttpError(
        401,
        "ARRIVAL_SESSION_REQUIRED",
        "A valid reservation session is required.",
      );

    case ARRIVAL_RESERVATION_NOT_FOUND:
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

    case ARRIVAL_RESERVATION_NOT_ACTIVE:
      return new HttpError(
        409,
        "RESERVATION_NOT_ACTIVE",
        "Arrival prediction is only available for confirmed reservations.",
      );

    case ARRIVAL_MONITORING_WINDOW_CLOSED:
      return new HttpError(
        403,
        "ARRIVAL_MONITORING_WINDOW_CLOSED",
        "Arrival prediction is outside the reservation window.",
      );

    default:
      return new HttpError(
        500,
        "INTERNAL",
        "Something went wrong.",
      );
  }
};

/**
 * Predicts customer travel time using TomTom routing and the
 * DineSync Random Forest arrival prediction model.
 *
 * GPS coordinates are used in memory and are never persisted.
 * This endpoint does not modify reservation or kitchen state.
 */
export const POST = async (request: Request): Promise<Response> => {
  try {
    const body: unknown = await request.json().catch(() => null);

    const session = await getReservationSession();
    const authorized = await authorizeReservationArrival(session);

    const receivedAt = new Date();

    const parsed = createLocationUpdateSchema({
  now: receivedAt.getTime(),
  policy: {
    maxAccuracyMeters: 1000,
  },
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

    const { latitude, longitude } = parsed.data;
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

    let prediction;

    try {
      prediction = await predictCustomerArrivalFromLocation(
        { latitude, longitude },
        {
          latitude: restaurant.latitude,
          longitude: restaurant.longitude,
        },
        receivedAt,
      );
    } catch {
      throw new HttpError(
        503,
        "ARRIVAL_PREDICTION_UNAVAILABLE",
        "Arrival prediction is temporarily unavailable. Please try again.",
      );
    }

    const accuracyMeters = parsed.data.accuracyMeters;

    return apiOk({
      reservationId: authorized.reservationId,
      ...prediction,
      accuracyMeters,
      confidence: accuracyMeters <= 100 ? "NORMAL" : "LOW",
      predictedAt: receivedAt.toISOString(),
    });
  } catch (error) {
    if (error instanceof HttpError) {
      return apiError(error);
    }

    return apiError(toAuthorizationError(error));
  }
};
