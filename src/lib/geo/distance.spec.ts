
import { describe, expect, it } from "vitest";

import { calculateDistanceMeters } from "./distance";

describe("calculateDistanceMeters", () => {
  it("returns zero for identical coordinates", () => {
    const coordinates = {
      latitude: 12.9716,
      longitude: 77.5946,
    };

    expect(
      calculateDistanceMeters(coordinates, coordinates),
    ).toBe(0);
  });

  it("calculates a known distance along the equator", () => {
    const distance = calculateDistanceMeters(
      { latitude: 0, longitude: 0 },
      { latitude: 0, longitude: 1 },
    );

    expect(distance).toBeCloseTo(111195.08, 0);
  });

  it("calculates distance between Bengaluru and Mysuru coordinates", () => {
    const distance = calculateDistanceMeters(
      { latitude: 12.9716, longitude: 77.5946 },
      { latitude: 12.2958, longitude: 76.6394 },
    );

    expect(distance).toBeGreaterThan(120000);
    expect(distance).toBeLessThan(140000);
  });

  it("produces symmetrical distances", () => {
    const first = {
      latitude: 12.9716,
      longitude: 77.5946,
    };

    const second = {
      latitude: 12.2958,
      longitude: 76.6394,
    };

    expect(
      calculateDistanceMeters(first, second),
    ).toBeCloseTo(
      calculateDistanceMeters(second, first),
      8,
    );
  });

  it("handles crossing the international date line", () => {
    const distance = calculateDistanceMeters(
      { latitude: 0, longitude: 179.5 },
      { latitude: 0, longitude: -179.5 },
    );

    expect(distance).toBeGreaterThan(110000);
    expect(distance).toBeLessThan(112000);
  });

  it("rejects invalid latitude", () => {
    expect(() =>
      calculateDistanceMeters(
        { latitude: 91, longitude: 0 },
        { latitude: 0, longitude: 0 },
      ),
    ).toThrow(RangeError);
  });

  it("rejects invalid longitude", () => {
    expect(() =>
      calculateDistanceMeters(
        { latitude: 0, longitude: 181 },
        { latitude: 0, longitude: 0 },
      ),
    ).toThrow(RangeError);
  });

  it("rejects non-finite coordinates", () => {
    expect(() =>
      calculateDistanceMeters(
        { latitude: Number.NaN, longitude: 0 },
        { latitude: 0, longitude: 0 },
      ),
    ).toThrow(RangeError);
  });
});
