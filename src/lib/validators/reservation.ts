import { z } from "zod";

import { idSchema, nameSchema, phoneSchema } from "@/lib/validators/shared";

const usernameSchema = z.string().trim().min(1).max(40);
const otpSchema = z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code");

export const createReservationSchema = z.object({
  username: usernameSchema,
  phone: phoneSchema,
  code: otpSchema,
  customerName: nameSchema,
  partySize: z.number().int().min(1).max(30),
  startAt: z.iso.datetime({ offset: true }),
  tableId: idSchema.optional(),
  note: z.string().trim().max(300).optional(),
});
export type CreateReservationInput = z.infer<typeof createReservationSchema>;

export const requestReservationOtpSchema = z.object({
  username: usernameSchema,
  phone: phoneSchema,
});
export type RequestReservationOtpInput = z.infer<typeof requestReservationOtpSchema>;

export const listReservationsSchema = z.object({
  from: z.iso.datetime({ offset: true }).optional(),
  to: z.iso.datetime({ offset: true }).optional(),
  status: z.enum(["CONFIRMED", "CANCELLED", "COMPLETED", "NO_SHOW"]).optional(),
}).refine(
  (data) =>
    !data.from ||
    !data.to ||
    new Date(data.to).getTime() > new Date(data.from).getTime(),
  {
    message: "'to' must be later than 'from'.",
    path: ["to"],
  },
);
export type ListReservationsInput = z.infer<typeof listReservationsSchema>;

export const updateReservationStatusSchema = z.object({
  id: idSchema,
  status: z.enum(["CANCELLED", "COMPLETED", "NO_SHOW"]),
});
export type UpdateReservationStatusInput = z.infer<typeof updateReservationStatusSchema>;

export const createReservationPreOrderSchema = z.object({
  reservationId: idSchema,
  phone: phoneSchema,
  idempotencyKey: z.string().trim().min(8).max(100),
  note: z.string().trim().max(300).optional(),
  items: z.array(z.object({
    menuItemId: idSchema,
    variantId: idSchema.optional(),
    quantity: z.coerce.number().int().min(1).max(99),
    lineNote: z.string().trim().max(200).optional(),
    isComp: z.boolean().default(false),
    compReason: z.string().trim().max(200).optional(),
    modifierIds: z.array(idSchema).max(30).default([]),
  })).min(1, "Add at least one item"),
});
export type CreateReservationPreOrderInput = z.infer<typeof createReservationPreOrderSchema>;
