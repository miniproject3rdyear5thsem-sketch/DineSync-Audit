import { describe, expect, it } from "vitest";
import {
  predictCustomerArrival,
  predictTravelTimeMinutes,
} from "./arrival-predictor";

describe("Arrival Prediction Model", () => {
  it("predicts a positive travel time", () => {
    const result = predictTravelTimeMinutes({
      distanceKm: 5,
      averageSpeedKmph: 30,
      trafficLevel: "medium",
    });

    expect(result).toBeGreaterThan(0);
    expect(Number.isFinite(result)).toBe(true);
  });

  it("returns an estimated arrival date", () => {
    const travelDate = new Date("2026-12-10T12:00:00");

    const result = predictCustomerArrival({
      distanceKm: 5,
      averageSpeedKmph: 30,
      trafficLevel: "medium",
      travelDate,
    });

    expect(result.travelTimeMinutes).toBeGreaterThan(0);
    expect(result.estimatedArrivalAt.getTime()).toBeGreaterThan(
      travelDate.getTime()
    );
  });

  it("rejects invalid distance", () => {
    expect(() =>
      predictTravelTimeMinutes({
        distanceKm: -5,
        averageSpeedKmph: 30,
        trafficLevel: "medium",
      })
    ).toThrow();
  });

  it("rejects invalid speed", () => {
    expect(() =>
      predictTravelTimeMinutes({
        distanceKm: 5,
        averageSpeedKmph: 0,
        trafficLevel: "medium",
      })
    ).toThrow();
  });
});