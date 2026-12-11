
import { z } from "zod";

export const DEFAULT_LOCATION_POLICY = {
  maxAccuracyMeters: 100,
  maxAgeMs: 2 * 60 * 1000,
  maxFutureSkewMs: 30 * 1000,
} as const;

export interface LocationValidationPolicy {
  maxAccuracyMeters: number;
  maxAgeMs: number;
  maxFutureSkewMs: number;
}

export interface LocationValidationOptions {
  policy?: Partial<LocationValidationPolicy>;
  now?: number;
}

export const createLocationUpdateSchema = (
  options: LocationValidationOptions = {},
) => {
  const policy = {
    ...DEFAULT_LOCATION_POLICY,
    ...options.policy,
  };

  const now = options.now ?? Date.now();

  return z
    .object({
      latitude: z.number().finite().min(-90).max(90),
      longitude: z.number().finite().min(-180).max(180),
      accuracyMeters: z
        .number()
        .finite()
        .positive()
        .max(policy.maxAccuracyMeters),
      timestamp: z.iso.datetime({ offset: true }),
    })
    .superRefine((data, ctx) => {
      const locationTime = Date.parse(data.timestamp);
      const age = now - locationTime;

      if (age > policy.maxAgeMs) {
        ctx.addIssue({
          code: "custom",
          path: ["timestamp"],
          message: "Location update is too old.",
        });
      }

      if (age < -policy.maxFutureSkewMs) {
        ctx.addIssue({
          code: "custom",
          path: ["timestamp"],
          message: "Location timestamp is too far in the future.",
        });
      }
    });
};

export const locationUpdateSchema = createLocationUpdateSchema();

export type LocationUpdateInput = z.infer<
  typeof locationUpdateSchema
>;
