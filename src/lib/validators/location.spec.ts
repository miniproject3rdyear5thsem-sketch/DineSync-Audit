
import { describe, expect, it } from "vitest";

import {
  createLocationUpdateSchema,
  locationUpdateSchema,
} from "./location";

const NOW = Date.parse("2026-12-10T07:00:00.000Z");

const validLocation = {
  latitude: 12.9716,
  longitude: 77.5946,
  accuracyMeters: 15,
  timestamp: "2026-12-10T07:00:00.000Z",
};

const schema = createLocationUpdateSchema({ now: NOW });

describe("locationUpdateSchema", () => {
  it("accepts valid GPS coordinates", () => {
    expect(schema.safeParse(validLocation).success).toBe(true);
  });

  it("rejects latitude outside valid bounds", () => {
    expect(
      schema.safeParse({
        ...validLocation,
        latitude: 91,
      }).success,
    ).toBe(false);
  });

  it("rejects longitude outside valid bounds", () => {
    expect(
      schema.safeParse({
        ...validLocation,
        longitude: -181,
      }).success,
    ).toBe(false);
  });

  it("rejects non-finite coordinates", () => {
    expect(
      locationUpdateSchema.safeParse({
        ...validLocation,
        latitude: Number.NaN,
      }).success,
    ).toBe(false);
  });

  it("rejects zero or negative GPS accuracy", () => {
    for (const accuracyMeters of [0, -1]) {
      expect(
        schema.safeParse({
          ...validLocation,
          accuracyMeters,
        }).success,
      ).toBe(false);
    }
  });

  it("rejects inaccurate GPS readings", () => {
    expect(
      schema.safeParse({
        ...validLocation,
        accuracyMeters: 101,
      }).success,
    ).toBe(false);
  });

  it("rejects stale location updates", () => {
    expect(
      schema.safeParse({
        ...validLocation,
        timestamp: "2026-12-10T06:57:00.000Z",
      }).success,
    ).toBe(false);
  });

  it("rejects timestamps too far in the future", () => {
    expect(
      schema.safeParse({
        ...validLocation,
        timestamp: "2026-12-10T07:01:00.000Z",
      }).success,
    ).toBe(false);
  });

  it("accepts timestamps within the future tolerance", () => {
    expect(
      schema.safeParse({
        ...validLocation,
        timestamp: "2026-12-10T07:00:20.000Z",
      }).success,
    ).toBe(true);
  });

  it("supports configurable GPS accuracy limits", () => {
    const customSchema = createLocationUpdateSchema({
      now: NOW,
      policy: {
        maxAccuracyMeters: 150,
      },
    });

    expect(
      customSchema.safeParse({
        ...validLocation,
        accuracyMeters: 120,
      }).success,
    ).toBe(true);
  });
});
