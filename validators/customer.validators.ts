import { z } from "zod";
import { uuidSchema } from "@/validators/common.validators";

const phoneRegex = /^\+?[0-9()\-\s]{7,20}$/;
const postalCodeRegex = /^[A-Za-z0-9][A-Za-z0-9\-\s]{2,15}$/;

export const customerGenderSchema = z.enum(["MALE", "FEMALE", "OTHER", "PREFER_NOT_TO_SAY"]);
export const customerAddressTypeSchema = z.enum(["HOME", "WORK", "OTHER"]);

export const customerPhoneSchema = z
  .string()
  .trim()
  .regex(phoneRegex, "Phone number format is invalid")
  .max(20);

export const postalCodeSchema = z
  .string()
  .trim()
  .regex(postalCodeRegex, "Postal code format is invalid")
  .max(16);

export const customerProfileUpdateSchema = z
  .object({
    firstName: z.string().trim().min(1).max(100).optional(),
    lastName: z.string().trim().min(1).max(100).optional(),
    phone: customerPhoneSchema.optional().nullable(),
    dateOfBirth: z.coerce.date().max(new Date(), "Date of birth cannot be in the future").optional().nullable(),
    gender: customerGenderSchema.optional().nullable(),
    profileImageUrl: z.string().url().max(2048).optional().nullable(),
  })
  .refine((value) => Object.values(value).some((item) => item !== undefined), {
    message: "At least one profile field must be provided",
  });

const addressBaseSchema = z.object({
  fullName: z.string().trim().min(1).max(150),
  phone: customerPhoneSchema,
  line1: z.string().trim().min(1).max(200),
  line2: z.string().trim().max(200).optional().nullable(),
  landmark: z.string().trim().max(200).optional().nullable(),
  city: z.string().trim().min(1).max(120),
  state: z.string().trim().min(1).max(120),
  country: z.string().trim().min(1).max(120),
  postalCode: postalCodeSchema,
  addressType: customerAddressTypeSchema,
  isDefaultShipping: z.boolean().optional(),
  isDefaultBilling: z.boolean().optional(),
});

export const customerAddressCreateSchema = addressBaseSchema;

export const customerAddressUpdateSchema = addressBaseSchema
  .partial()
  .refine((value) => Object.values(value).some((item) => item !== undefined), {
    message: "At least one address field must be provided",
  });

export const customerAddressIdSchema = uuidSchema;

export type CustomerProfileUpdateInput = z.infer<typeof customerProfileUpdateSchema>;
export type CustomerAddressCreateInput = z.infer<typeof customerAddressCreateSchema>;
export type CustomerAddressUpdateInput = z.infer<typeof customerAddressUpdateSchema>;
