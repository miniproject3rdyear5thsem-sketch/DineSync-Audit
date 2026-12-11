
import type { Coordinates } from "@/lib/geo/distance";

export type TrafficLevel = "low" | "medium" | "high";

export interface TomTomRouteResult {
  distanceMeters: number;
  distanceKm: number;
  trafficAwareDurationSeconds: number;
  noTrafficDurationSeconds: number;
  averageSpeedKmph: number;
  trafficDelaySeconds: number;
  trafficLevel: TrafficLevel;
}

const TOMTOM_ROUTE_URL =
  "https://api.tomtom.com/routing/1/calculateRoute";

interface TomTomRouteResponse {
  routes?: Array<{
    summary?: {
      lengthInMeters?: number;
      travelTimeInSeconds?: number;
      noTrafficTravelTimeInSeconds?: number;
    };
  }>;
}

function validateCoordinates(
  coordinates: Coordinates,
  label: string,
): void {
  if (
    !Number.isFinite(coordinates.latitude) ||
    coordinates.latitude < -90 ||
    coordinates.latitude > 90 ||
    !Number.isFinite(coordinates.longitude) ||
    coordinates.longitude < -180 ||
    coordinates.longitude > 180
  ) {
    throw new Error(`${label} coordinates are invalid.`);
  }
}

function classifyTraffic(
  trafficDelaySeconds: number,
  noTrafficDurationSeconds: number,
): TrafficLevel {
  if (noTrafficDurationSeconds <= 0) {
    throw new Error("Invalid no-traffic route duration.");
  }

  const delayRatio =
    trafficDelaySeconds / noTrafficDurationSeconds;

  if (delayRatio >= 0.3) return "high";
  if (delayRatio >= 0.1) return "medium";

  return "low";
}

export async function getTomTomRoute(
  origin: Coordinates,
  destination: Coordinates,
): Promise<TomTomRouteResult> {
  validateCoordinates(origin, "Origin");
  validateCoordinates(destination, "Destination");

  const apiKey = process.env.TOMTOM_API_KEY;

  if (!apiKey) {
    throw new Error("TOMTOM_API_KEY is not configured.");
  }

  const coordinates = [
    `${origin.latitude},${origin.longitude}`,
    `${destination.latitude},${destination.longitude}`,
  ].join(":");

  const url = new URL(
    `${TOMTOM_ROUTE_URL}/${coordinates}/json`,
  );

  url.searchParams.set("key", apiKey);
  url.searchParams.set("traffic", "true");
  url.searchParams.set("computeTravelTimeFor", "all");

  const response = await fetch(url.toString(), {
    method: "GET",
    signal: AbortSignal.timeout(10_000),
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(
      `TomTom routing failed with status ${response.status}.`,
    );
  }

  const data =
    (await response.json()) as TomTomRouteResponse;

  const summary = data.routes?.[0]?.summary;

  const distanceMeters = summary?.lengthInMeters;
  const trafficAwareDurationSeconds =
    summary?.travelTimeInSeconds;
  const noTrafficDurationSeconds =
    summary?.noTrafficTravelTimeInSeconds;

  if (
    !Number.isFinite(distanceMeters) ||
    !Number.isFinite(trafficAwareDurationSeconds) ||
    !Number.isFinite(noTrafficDurationSeconds) ||
    distanceMeters! <= 0 ||
    trafficAwareDurationSeconds! <= 0 ||
    noTrafficDurationSeconds! <= 0
  ) {
    throw new Error("TomTom returned invalid route information.");
  }

  const distanceKm = distanceMeters! / 1000;

  // Use the no-traffic duration as the baseline speed,
  // avoiding double-counting traffic in the ML features.
  const averageSpeedKmph =
    distanceKm / (noTrafficDurationSeconds! / 3600);

  const trafficDelaySeconds = Math.max(
    0,
    trafficAwareDurationSeconds! - noTrafficDurationSeconds!,
  );

  return {
    distanceMeters: distanceMeters!,
    distanceKm,
    trafficAwareDurationSeconds:
      trafficAwareDurationSeconds!,
    noTrafficDurationSeconds: noTrafficDurationSeconds!,
    averageSpeedKmph,
    trafficDelaySeconds,
    trafficLevel: classifyTraffic(
      trafficDelaySeconds,
      noTrafficDurationSeconds!,
    ),
  };
}
