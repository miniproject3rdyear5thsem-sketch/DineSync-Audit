
import { describe, expect, it } from "vitest";

import { advanceArrivalState } from "./arrival-state.service";

describe("advanceArrivalState", () => {
  it("transitions from NOT_ARRIVED to APPROACHING", () => {
    const result = advanceArrivalState({
      currentState: "NOT_ARRIVED",
      proximityLevel: "APPROACHING",
      consecutiveArrivalReadings: 0,
    });

    expect(result.currentState).toBe("APPROACHING");
    expect(result.arrivalConfirmed).toBe(false);
  });

  it("transitions to NEAR_RESTAURANT", () => {
    const result = advanceArrivalState({
      currentState: "APPROACHING",
      proximityLevel: "NEAR_RESTAURANT",
      consecutiveArrivalReadings: 0,
    });

    expect(result.currentState).toBe("NEAR_RESTAURANT");
  });

  it("requires two consecutive arrival readings", () => {
    const first = advanceArrivalState({
      currentState: "NEAR_RESTAURANT",
      proximityLevel: "ARRIVAL_CANDIDATE",
      consecutiveArrivalReadings: 0,
    });

    expect(first.currentState).toBe("NEAR_RESTAURANT");
    expect(first.consecutiveArrivalReadings).toBe(1);
    expect(first.arrivalConfirmed).toBe(false);

    const second = advanceArrivalState({
      currentState: first.currentState,
      proximityLevel: "ARRIVAL_CANDIDATE",
      consecutiveArrivalReadings: first.consecutiveArrivalReadings,
    });

    expect(second.currentState).toBe("ARRIVED");
    expect(second.arrivalConfirmed).toBe(true);
  });

  it("resets the consecutive reading count after leaving the arrival candidate area", () => {
    const result = advanceArrivalState({
      currentState: "NEAR_RESTAURANT",
      proximityLevel: "NEAR_RESTAURANT",
      consecutiveArrivalReadings: 1,
    });

    expect(result.consecutiveArrivalReadings).toBe(0);
    expect(result.currentState).toBe("NEAR_RESTAURANT");
  });

  it("does not move backwards due to GPS fluctuations", () => {
    const result = advanceArrivalState({
      currentState: "NEAR_RESTAURANT",
      proximityLevel: "OUTSIDE",
      consecutiveArrivalReadings: 0,
    });

    expect(result.currentState).toBe("NEAR_RESTAURANT");
  });

  it("does not generate duplicate arrival events", () => {
    const result = advanceArrivalState({
      currentState: "ARRIVED",
      proximityLevel: "ARRIVAL_CANDIDATE",
      consecutiveArrivalReadings: 0,
    });

    expect(result.currentState).toBe("ARRIVED");
    expect(result.arrivalConfirmed).toBe(false);
  });

  it("supports configurable arrival reading requirements", () => {
    const result = advanceArrivalState(
      {
        currentState: "NEAR_RESTAURANT",
        proximityLevel: "ARRIVAL_CANDIDATE",
        consecutiveArrivalReadings: 1,
      },
      {
        requiredArrivalReadings: 3,
      },
    );

    expect(result.currentState).toBe("NEAR_RESTAURANT");
    expect(result.consecutiveArrivalReadings).toBe(2);
  });

  it("rejects invalid consecutive reading counts", () => {
    expect(() =>
      advanceArrivalState({
        currentState: "NEAR_RESTAURANT",
        proximityLevel: "ARRIVAL_CANDIDATE",
        consecutiveArrivalReadings: -1,
      }),
    ).toThrow(RangeError);
  });

  it("rejects invalid arrival policies", () => {
    expect(() =>
      advanceArrivalState(
        {
          currentState: "NEAR_RESTAURANT",
          proximityLevel: "ARRIVAL_CANDIDATE",
          consecutiveArrivalReadings: 0,
        },
        {
          requiredArrivalReadings: 0,
        },
      ),
    ).toThrow(RangeError);
  });
});
