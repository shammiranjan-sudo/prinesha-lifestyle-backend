import { z } from 'zod';

/**
 * Minimal, permissive shape for a Razorpay webhook envelope — validates only
 * the fields this application actually reads (`event`, and the payment/order
 * entity ids needed to reconcile a `Payment` row) and passes through
 * everything else untouched, since Razorpay's payload shape varies by event
 * type and this app doesn't need to model all of it.
 */
export const razorpayWebhookEnvelopeSchema = z
  .object({
    event: z.string().min(1),
    created_at: z.number().optional(),
    payload: z
      .object({
        payment: z
          .object({
            entity: z
              .object({
                id: z.string().min(1),
                order_id: z.string().optional(),
                status: z.string().optional(),
                error_description: z.string().nullish(),
                error_reason: z.string().nullish(),
              })
              .passthrough(),
          })
          .optional(),
        order: z
          .object({
            entity: z
              .object({
                id: z.string().min(1),
              })
              .passthrough(),
          })
          .optional(),
      })
      .passthrough(),
  })
  .passthrough();

export type RazorpayWebhookEnvelope = z.infer<typeof razorpayWebhookEnvelopeSchema>;
