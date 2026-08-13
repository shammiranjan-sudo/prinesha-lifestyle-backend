import { z } from 'zod';
import { paginationQuerySchema, uuidSchema } from '@/validators/common.validators';

const discountBaseSchema = z.object({
  code: z
    .string()
    .trim()
    .min(3)
    .max(50)
    .transform((value) => value.toUpperCase()),
  type: z.enum(['PERCENTAGE', 'FIXED_AMOUNT']),
  amount: z.number().nonnegative(),
  percentage: z.number().int().min(1).max(100).optional(),
  active: z.boolean().optional(),
  startsAt: z.coerce.date(),
  endsAt: z.coerce.date(),
});

/**
 * Cross-field rules shared by create (all fields required) and update (all
 * optional, but whichever of these are present together must still be
 * mutually consistent). The schema has no `minOrderValue`, `usageLimit`, or
 * product/category-scoping columns on `Discount` (see `prisma/schema.prisma`)
 * — those are "where supported" per this phase's scope, and are not, so
 * this validates only what the model actually has.
 */
function validateDiscountConsistency(
  value: {
    type?: 'PERCENTAGE' | 'FIXED_AMOUNT';
    percentage?: number;
    amount?: number;
    startsAt?: Date;
    endsAt?: Date;
  },
  ctx: z.RefinementCtx
) {
  if (value.startsAt && value.endsAt && value.endsAt <= value.startsAt) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['endsAt'],
      message: 'endsAt must be after startsAt',
    });
  }
  if (value.type === 'PERCENTAGE' && value.percentage === undefined) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['percentage'],
      message: 'percentage is required when type is PERCENTAGE',
    });
  }
  if (value.type === 'FIXED_AMOUNT' && (value.amount === undefined || value.amount <= 0)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['amount'],
      message: 'amount must be greater than 0 for FIXED_AMOUNT discounts',
    });
  }
}

export const discountCreateSchema = discountBaseSchema.superRefine(validateDiscountConsistency);
export const discountUpdateSchema = discountBaseSchema
  .partial()
  .superRefine(validateDiscountConsistency);

export const discountQuerySchema = paginationQuerySchema.extend({
  search: z.string().trim().min(1).max(100).optional(),
  active: z.coerce.boolean().optional(),
});

export const discountIdSchema = uuidSchema;

export type DiscountCreateInput = z.infer<typeof discountCreateSchema>;
export type DiscountUpdateInput = z.infer<typeof discountUpdateSchema>;
export type DiscountQueryInput = z.infer<typeof discountQuerySchema>;
