
import type { Coordinates } from "@/lib/geo/distance";
import { predictCustomerArrival } from "@/lib/ml/arrival-predictor";
import { getTomTomRoute } from "./tomtom-routing.service";

export async function predictCustomerArrivalFromLocation(
  customer: Coordinates,
  restaurant: Coordinates,
  travelDate: Date = new Date(),
) {
  if (!Number.isFinite(travelDate.getTime())) {
    throw new Error("Invalid travel date.");
  }

  const route = await getTomTomRoute(
    customer,
    restaurant,
  );

  const prediction = predictCustomerArrival({
    distanceKm: route.distanceKm,
    averageSpeedKmph: route.averageSpeedKmph,
    trafficLevel: route.trafficLevel,
    travelDate,
  });

  return {
    roadDistanceMeters: route.distanceMeters,
    roadDistanceKm: route.distanceKm,
    trafficLevel: route.trafficLevel,
    trafficDelaySeconds: route.trafficDelaySeconds,
    routingEtaMinutes: Number(
      (route.trafficAwareDurationSeconds / 60).toFixed(2),
    ),
    predictedTravelTimeMinutes:
      prediction.travelTimeMinutes,
    estimatedArrivalAt:
      prediction.estimatedArrivalAt.toISOString(),
  };
}
