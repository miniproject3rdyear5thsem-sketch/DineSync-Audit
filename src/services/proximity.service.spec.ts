
import { describe, expect, it } from "vitest";

import {
  DEFAULT_PROXIMITY_THRESHOLDS,
  evaluateRestaurantProximity,
} from "./proximity.service";

const restaurant = {
  latitude: 12.9716,
  longitude: 77.5946,
};

describe("evaluateRestaurantProximity", () => {
  it("classifies a customer within the arrival threshold", () => {
    const result = evaluateRestaurantProximity(
      {
        ...restaurant,
        accuracyMeters: 10,
      },
      restaurant,
    );

    expect(result.level).toBe("ARRIVAL_CANDIDATE");
    expect(result.distanceMeters).toBe(0);
  });

  it("accounts for GPS accuracy before classifying arrival", () => {
    const result = evaluateRestaurantProximity(
      {
        latitude: 12.9732,
        longitude: 77.5946,
        accuracyMeters: 50,
      },
      restaurant,
    );

    expect(result.upperBoundDistanceMeters).toBeGreaterThan(
      result.distanceMeters,
    );
    expect(result.level).not.toBe("ARRIVAL_CANDIDATE");
  });


it("classifies a customer as approaching", () => {
  const result = evaluateRestaurantProximity(
    {
      latitude: 12.9780,
      longitude: 77.5946,
      accuracyMeters: 20,
    },
    restaurant,
  );

  expect(result.level).toBe("APPROACHING");
});


  it("classifies a customer as near the restaurant", () => {
    const result = evaluateRestaurantProximity(
      {
        latitude: 12.9752,
        longitude: 77.5946,
        accuracyMeters: 10,
      },
      restaurant,
    );

    expect(result.level).toBe("NEAR_RESTAURANT");
  });

  it("classifies distant customers as outside", () => {
    const result = evaluateRestaurantProximity(
      {
        latitude: 13.01,
        longitude: 77.5946,
        accuracyMeters: 20,
      },
      restaurant,
    );

    expect(result.level).toBe("OUTSIDE");
  });

  it("supports custom proximity thresholds", () => {
    const result = evaluateRestaurantProximity(
      {
        ...restaurant,
        accuracyMeters: 10,
      },
      restaurant,
      {
        approachingMeters: 2000,
        nearRestaurantMeters: 1000,
        arrivalCandidateMeters: 100,
      },
    );

    expect(result.level).toBe("ARRIVAL_CANDIDATE");
  });

  it("rejects invalid GPS accuracy", () => {
    expect(() =>
      evaluateRestaurantProximity(
        {
          ...restaurant,
          accuracyMeters: 0,
        },
        restaurant,
      ),
    ).toThrow(RangeError);
  });

  it("rejects invalid proximity thresholds", () => {
    expect(() =>
      evaluateRestaurantProximity(
        {
          ...restaurant,
          accuracyMeters: 10,
        },
        restaurant,
        {
          approachingMeters: 200,
          nearRestaurantMeters: 500,
          arrivalCandidateMeters: 100,
        },
      ),
    ).toThrow(RangeError);
  });
});
