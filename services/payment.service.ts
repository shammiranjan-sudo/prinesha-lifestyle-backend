import Razorpay from 'razorpay';
import bcrypt from 'bcryptjs';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '@/lib/errors';
import { ROLES } from '@/constants';
import { PaymentRepository, type OrderStatusActor } from '@/repositories/payment.repository';
import { createLogger } from '@/lib/logger';
import { appConfig } from '@/config/app.config';
import { razorpayWebhookEnvelopeSchema } from '@/validators/webhook.validators';
import type { AuthenticatedUser } from '@/types';
import type {
  CreateRazorpayOrderInput,
  VerifyRazorpayPaymentInput,
} from '@/validators/payment.validators';
import {
  OrderStatus,
  OrderStatusActorType,
  PaymentStatus,
  WebhookProcessingStatus,
} from '@prisma/client';
import type { Prisma } from '@prisma/client';

/**
 * Who is asking to act on an order's payment. Authenticated and guest
 * checkout share this exact same payment architecture (Razorpay order
 * creation, client-side verification, and webhook reconciliation are all
 * one code path) — only *how ownership of the order is proven* differs:
 * a session for a customer, a per-order secret token for a guest.
 */
export type OrderOwner =
  { type: 'customer'; user: AuthenticatedUser } | { type: 'guest'; guestAccessToken: string };

const log = createLogger('service:payment');

/**
 * Order statuses that mean the order has progressed beyond the "awaiting
 * payment resolution" stage — an order-fulfillment concern (admin action,
 * cancellation, later lifecycle stage) has already superseded the payment
 * step. Webhook-driven reconciliation still updates the `Payment` record in
 * this state (financial reconciliation must stay accurate) but never
 * touches `Order.status`, since doing so could silently resurrect a
 * cancelled order or clobber fulfillment progress.
 */
const ORDER_STATUS_LOCKED_FOR_WEBHOOK: readonly OrderStatus[] = [
  OrderStatus.CONFIRMED,
  OrderStatus.PAID,
  OrderStatus.PACKED,
  OrderStatus.SHIPPED,
  OrderStatus.DELIVERED,
  OrderStatus.COMPLETED,
  OrderStatus.CANCELLED,
  OrderStatus.FAILED,
  OrderStatus.REFUNDED,
  OrderStatus.RETURNED,
];

/** Coarse ranking used to reject any payment-status transition that would
 * move a payment "backwards" (e.g. COMPLETED -> FAILED). Equal-or-forward
 * transitions are always allowed, including same-rank lateral moves like
 * AUTHORIZED -> FAILED and FAILED -> COMPLETED (a failed attempt followed by
 * a successful retry against the same Razorpay order is legitimate). */
function paymentStatusRank(status: PaymentStatus): number {
  switch (status) {
    case PaymentStatus.PENDING:
    case PaymentStatus.REQUIRES_ACTION:
      return 0;
    case PaymentStatus.AUTHORIZED:
    case PaymentStatus.FAILED:
    case PaymentStatus.EXPIRED:
      return 1;
    case PaymentStatus.CAPTURED:
    case PaymentStatus.COMPLETED:
      return 2;
    case PaymentStatus.REFUND_PENDING:
      return 3;
    case PaymentStatus.PARTIALLY_REFUNDED:
      return 4;
    case PaymentStatus.REFUNDED:
      return 5;
    default:
      return 0;
  }
}

function canAdvancePaymentStatus(current: PaymentStatus, next: PaymentStatus): boolean {
  return paymentStatusRank(next) >= paymentStatusRank(current);
}

function normalizeDecimal(value: Prisma.Decimal | number | null | undefined) {
  return value == null ? null : Number(value);
}

function roundCurrency(value: number) {
  return Math.round(value * 100) / 100;
}

export class PaymentService {
  private readonly repository = new PaymentRepository();

  private assertCustomer(user: AuthenticatedUser) {
    if (user.role !== ROLES.CUSTOMER) {
      throw new ForbiddenError();
    }
  }

  private getRazorpayClient() {
    const keyId = process.env.RAZORPAY_KEY_ID;
    const keySecret = process.env.RAZORPAY_KEY_SECRET;

    if (!keyId || !keySecret) {
      throw new ValidationError('Razorpay credentials are not configured');
    }

    return new Razorpay({
      key_id: keyId,
      key_secret: keySecret,
    });
  }

  private getRazorpayUtils() {
    return require('razorpay/dist/utils/razorpay-utils') as {
      validatePaymentVerification: (
        params: Record<string, string>,
        signature: string,
        secret: string
      ) => boolean;
      validateWebhookSignature: (body: string, signature: string, secret: string) => boolean;
    };
  }

  private verifySignature(signature: string, orderId: string, paymentId: string) {
    const keySecret = process.env.RAZORPAY_KEY_SECRET;
    if (!keySecret) {
      throw new ValidationError('Razorpay credentials are not configured');
    }

    const { validatePaymentVerification } = this.getRazorpayUtils();

    return validatePaymentVerification(
      { order_id: orderId, payment_id: paymentId },
      signature,
      keySecret
    );
  }

  /**
   * Resolves `orderId` to an order the caller is actually entitled to act
   * on, for either owner type. This is the *only* place ownership is
   * decided for `createRazorpayOrder`/`verifyPayment` — both proceed
   * identically once it returns, which is what "authenticated and guest
   * orders use the same payment architecture" means in practice here.
   *
   * Customer path: unchanged from before — session role check, then a
   * `findOrderForCustomer` query that enforces ownership in the `WHERE`
   * clause itself.
   *
   * Guest path: fetches the order with no ownership filter at the query
   * level (guests have no session to filter by), then requires
   * `guestAccessTokenHash` to be set (rejecting authenticated customers'
   * orders outright) and verifies the caller's token against it with
   * `bcrypt.compare`. A wrong token and a nonexistent order both surface as
   * the same 404, so this can never be used to enumerate orders or probe
   * whether a given id belongs to a guest checkout.
   */
  private async resolveOwnedOrder(
    owner: OrderOwner,
    orderId: string
  ): Promise<{
    order: {
      id: string;
      customerId: string | null;
      status: OrderStatus;
      paymentStatus: PaymentStatus;
      total: Prisma.Decimal;
      currency: string;
    };
    actor: OrderStatusActor;
  }> {
    if (owner.type === 'customer') {
      this.assertCustomer(owner.user);

      const customer = await this.repository.findCustomerByUserId(owner.user.id);
      if (!customer) {
        throw new NotFoundError('Customer');
      }

      const order = await this.repository.findOrderForCustomer(customer.id, orderId);
      if (!order) {
        throw new NotFoundError('Order');
      }

      return {
        order,
        actor: { actorType: OrderStatusActorType.CUSTOMER, actorId: owner.user.id },
      };
    }

    const order = await this.repository.findOrderById(orderId);
    if (!order || !order.guestAccessTokenHash) {
      throw new NotFoundError('Order');
    }

    const tokenMatches = await bcrypt.compare(owner.guestAccessToken, order.guestAccessTokenHash);
    if (!tokenMatches) {
      throw new NotFoundError('Order');
    }

    return {
      order,
      actor: { actorType: OrderStatusActorType.GUEST },
    };
  }

  async createRazorpayOrder(owner: OrderOwner, input: CreateRazorpayOrderInput) {
    const { order, actor } = await this.resolveOwnedOrder(owner, input.orderId);

    if (order.status !== OrderStatus.PENDING) {
      throw new ConflictError('Order is not in a payable state');
    }

    const payment = await this.repository.findPaymentByOrderId(order.id);
    if (!payment) {
      throw new NotFoundError('Payment');
    }

    if (payment.status === PaymentStatus.COMPLETED || payment.status === PaymentStatus.CAPTURED) {
      throw new ConflictError('Payment already completed');
    }

    if (payment.providerOrderId && payment.provider === 'razorpay') {
      return {
        id: payment.providerOrderId,
        amount: roundCurrency(Number(payment.amount)),
        currency: payment.currency,
        orderId: order.id,
        keyId: process.env.RAZORPAY_KEY_ID,
      };
    }

    if (Number(order.total) !== Number(payment.amount)) {
      throw new ValidationError('Order total does not match payment amount');
    }

    const razorpay = this.getRazorpayClient();
    const createdOrder = await razorpay.orders.create({
      amount: Math.round(Number(payment.amount) * 100),
      currency: payment.currency,
      receipt: order.id,
      notes: {
        orderId: order.id,
      },
    });

    const updatedPayment = await this.repository.runInTransaction(async (tx) => {
      const nextPayment = await this.repository.updatePayment(
        payment.id,
        {
          provider: 'razorpay',
          providerOrderId: createdOrder.id,
          status: PaymentStatus.AUTHORIZED,
        },
        tx
      );
      await this.repository.updateOrderStatus(
        order.id,
        OrderStatus.PENDING,
        PaymentStatus.AUTHORIZED,
        { ...actor, reason: 'Razorpay order created' },
        tx
      );
      return nextPayment;
    });

    return {
      id: createdOrder.id,
      amount: roundCurrency(Number(updatedPayment.amount)),
      currency: updatedPayment.currency,
      orderId: order.id,
      keyId: process.env.RAZORPAY_KEY_ID,
    };
  }

  async verifyPayment(owner: OrderOwner, input: VerifyRazorpayPaymentInput) {
    const { order, actor } = await this.resolveOwnedOrder(owner, input.orderId);

    const payment = await this.repository.findPaymentByOrderId(order.id);
    if (!payment) {
      throw new NotFoundError('Payment');
    }

    if (payment.providerOrderId !== input.razorpayOrderId) {
      throw new ValidationError('Razorpay order mismatch');
    }

    if (payment.status === PaymentStatus.COMPLETED || payment.status === PaymentStatus.CAPTURED) {
      return {
        success: true,
        paymentId: payment.id,
        orderId: order.id,
        status: payment.status,
      };
    }

    if (payment.status === PaymentStatus.FAILED) {
      return {
        success: false,
        paymentId: payment.id,
        orderId: order.id,
        status: PaymentStatus.FAILED,
      };
    }

    const isValidSignature = this.verifySignature(
      input.razorpaySignature,
      input.razorpayOrderId,
      input.razorpayPaymentId
    );
    if (!isValidSignature) {
      await this.repository.runInTransaction(async (tx) => {
        await this.repository.updatePayment(
          payment.id,
          {
            status: PaymentStatus.FAILED,
            failedAt: new Date(),
          },
          tx
        );
        await this.repository.updateOrderStatus(
          order.id,
          OrderStatus.FAILED,
          PaymentStatus.FAILED,
          { ...actor, reason: 'Client-side signature verification failed' },
          tx
        );
      });

      return {
        success: false,
        paymentId: payment.id,
        orderId: order.id,
        status: PaymentStatus.FAILED,
      };
    }

    await this.repository.runInTransaction(async (tx) => {
      await this.repository.updatePayment(
        payment.id,
        {
          providerPaymentId: input.razorpayPaymentId,
          providerSignature: input.razorpaySignature,
          status: PaymentStatus.COMPLETED,
          paidAt: new Date(),
        },
        tx
      );
      await this.repository.updateOrderStatus(
        order.id,
        OrderStatus.PAID,
        PaymentStatus.COMPLETED,
        { ...actor, reason: 'Client-side signature verified' },
        tx
      );
    });

    return {
      success: true,
      paymentId: payment.id,
      orderId: order.id,
      status: PaymentStatus.COMPLETED,
    };
  }

  async getPayment(user: AuthenticatedUser, paymentId: string) {
    this.assertCustomer(user);

    const customer = await this.repository.findCustomerByUserId(user.id);
    if (!customer) {
      throw new NotFoundError('Customer');
    }

    const payment = await this.repository.findPaymentByIdForCustomer(customer.id, paymentId);
    if (!payment) {
      throw new NotFoundError('Payment');
    }

    return {
      id: payment.id,
      orderId: payment.orderId,
      status: payment.status,
      amount: normalizeDecimal(payment.amount),
      currency: payment.currency,
      provider: payment.provider,
      providerOrderId: payment.providerOrderId,
      providerPaymentId: payment.providerPaymentId,
      providerSignature: payment.providerSignature,
      paidAt: payment.paidAt,
      failedAt: payment.failedAt,
      createdAt: payment.createdAt,
      updatedAt: payment.updatedAt,
      order: payment.order,
    };
  }

  /**
   * Server-to-server reconciliation entry point for the Razorpay webhook
   * route (`app/api/webhooks/razorpay`). This is the *authoritative* source
   * of truth for payment state — unlike `verifyPayment`, it is not
   * dependent on the customer's browser successfully calling back after a
   * Razorpay checkout, so it is the only path guaranteed to fire for every
   * captured/failed payment.
   *
   * Idempotent and regression-safe: the caller (the webhook route) has
   * already deduplicated by persisted `PaymentWebhookEvent` identity before
   * this method is ever invoked, and `canAdvancePaymentStatus` additionally
   * guards against a stale/out-of-order delivery undoing a later, more
   * advanced status. Order-status is only touched while the order is still
   * in an unresolved pre-payment state (see `ORDER_STATUS_LOCKED_FOR_WEBHOOK`).
   */
  async reconcileFromWebhook(input: {
    eventType: string;
    providerOrderId: string;
    providerPaymentId: string;
    failureReason?: string | null;
  }): Promise<{
    outcome: 'reconciled' | 'ignored_event_type' | 'payment_not_found' | 'regression_blocked';
    paymentId?: string;
    orderId?: string;
    orderStatusLocked?: boolean;
  }> {
    const isCaptureEvent =
      input.eventType === 'payment.captured' || input.eventType === 'order.paid';
    const isFailureEvent = input.eventType === 'payment.failed';

    if (!isCaptureEvent && !isFailureEvent) {
      return { outcome: 'ignored_event_type' };
    }

    const payment = await this.repository.findPaymentByProviderOrderId(input.providerOrderId);
    if (!payment) {
      log.warn(
        { providerOrderId: input.providerOrderId },
        'Webhook referenced an unknown Razorpay order'
      );
      return { outcome: 'payment_not_found' };
    }

    const nextPaymentStatus = isCaptureEvent ? PaymentStatus.COMPLETED : PaymentStatus.FAILED;

    if (!canAdvancePaymentStatus(payment.status, nextPaymentStatus)) {
      log.warn(
        {
          paymentId: payment.id,
          currentStatus: payment.status,
          attemptedStatus: nextPaymentStatus,
        },
        'Webhook attempted to regress payment status — ignored'
      );
      return { outcome: 'regression_blocked', paymentId: payment.id, orderId: payment.orderId };
    }

    const orderStatusLocked = ORDER_STATUS_LOCKED_FOR_WEBHOOK.includes(payment.order.status);

    await this.repository.runInTransaction(async (tx) => {
      await this.repository.updatePayment(
        payment.id,
        {
          providerPaymentId: input.providerPaymentId,
          status: nextPaymentStatus,
          paidAt: isCaptureEvent ? new Date() : undefined,
          failedAt: isFailureEvent ? new Date() : undefined,
          failureReason: isFailureEvent ? (input.failureReason ?? undefined) : undefined,
        },
        tx
      );

      if (!orderStatusLocked && payment.status !== nextPaymentStatus) {
        const nextOrderStatus = isCaptureEvent ? OrderStatus.PAID : OrderStatus.FAILED;
        await this.repository.updateOrderStatus(
          payment.orderId,
          nextOrderStatus,
          nextPaymentStatus,
          {
            actorType: OrderStatusActorType.WEBHOOK,
            reason: input.eventType,
            reference: input.providerPaymentId,
          },
          tx
        );
      }
    });

    if (orderStatusLocked) {
      log.warn(
        {
          paymentId: payment.id,
          orderId: payment.orderId,
          orderStatus: payment.order.status,
          eventType: input.eventType,
        },
        'Webhook updated payment status but order had already progressed past payment resolution — order status left untouched, manual reconciliation may be required'
      );
    }

    return {
      outcome: 'reconciled',
      paymentId: payment.id,
      orderId: payment.orderId,
      orderStatusLocked,
    };
  }

  /**
   * Full entry point for `POST /api/webhooks/razorpay`. The route itself
   * only reads the raw body/headers and translates the returned
   * `httpStatus` into a response — all signature verification, envelope
   * validation, persistence, and reconciliation happen here so the route
   * carries no business logic of its own.
   *
   * Never logs `input.rawBody`, the parsed payload, or the webhook secret —
   * only structured identifiers (event id/type, payment/order ids).
   */
  async processRazorpayWebhook(input: {
    rawBody: string;
    signatureHeader: string | null;
    eventIdHeader: string | null;
  }): Promise<{
    outcome:
      | 'processed'
      | 'duplicate'
      | 'invalid_signature'
      | 'not_configured'
      | 'invalid_payload'
      | 'processing_failed';
    httpStatus: number;
  }> {
    const secret = appConfig.razorpay.webhookSecret;
    if (!secret) {
      log.error(
        'Razorpay webhook received but RAZORPAY_WEBHOOK_SECRET is not configured — rejecting'
      );
      return { outcome: 'not_configured', httpStatus: 503 };
    }

    if (!input.signatureHeader) {
      log.warn('Razorpay webhook rejected — missing X-Razorpay-Signature header');
      return { outcome: 'invalid_signature', httpStatus: 401 };
    }

    const { validateWebhookSignature } = this.getRazorpayUtils();

    let signatureValid: boolean;
    try {
      signatureValid = validateWebhookSignature(input.rawBody, input.signatureHeader, secret);
    } catch {
      log.warn('Razorpay webhook rejected — signature verification threw');
      return { outcome: 'invalid_signature', httpStatus: 401 };
    }

    if (!signatureValid) {
      log.warn('Razorpay webhook rejected — signature verification failed');
      return { outcome: 'invalid_signature', httpStatus: 401 };
    }

    let rawPayload: unknown;
    try {
      rawPayload = JSON.parse(input.rawBody);
    } catch {
      log.warn('Razorpay webhook rejected — body was not valid JSON despite a valid signature');
      return { outcome: 'invalid_payload', httpStatus: 400 };
    }

    const parsed = razorpayWebhookEnvelopeSchema.safeParse(rawPayload);
    if (!parsed.success) {
      log.warn(
        { issueCount: parsed.error.issues.length },
        'Razorpay webhook rejected — payload did not match the expected envelope shape'
      );
      return { outcome: 'invalid_payload', httpStatus: 400 };
    }

    const envelope = parsed.data;
    const paymentEntity = envelope.payload.payment?.entity;
    const orderEntity = envelope.payload.order?.entity;
    const providerPaymentId = paymentEntity?.id;
    const providerOrderId = paymentEntity?.order_id ?? orderEntity?.id;

    // Prefer Razorpay's own delivery-id header; fall back to a deterministic
    // key derived from the envelope so replay protection still works even
    // if the header is absent.
    const eventId =
      input.eventIdHeader ??
      `${envelope.event}:${providerPaymentId ?? providerOrderId ?? 'unknown'}:${envelope.created_at ?? ''}`;

    const { event, alreadyProcessed } = await this.repository.recordWebhookEvent({
      provider: 'razorpay',
      eventId,
      eventType: envelope.event,
      signature: input.signatureHeader,
      signatureValid: true,
      payload: rawPayload as Prisma.InputJsonValue,
    });

    if (alreadyProcessed) {
      log.info(
        { eventId, eventType: envelope.event },
        'Duplicate Razorpay webhook delivery — already processed, skipping'
      );
      return { outcome: 'duplicate', httpStatus: 200 };
    }

    if (!providerOrderId || !providerPaymentId) {
      await this.repository.markWebhookEventStatus(event.id, {
        status: WebhookProcessingStatus.IGNORED,
        failureReason: 'Event did not include both a payment id and an order id',
      });
      log.info(
        { eventId, eventType: envelope.event },
        'Razorpay webhook stored but ignored — nothing to reconcile against'
      );
      return { outcome: 'processed', httpStatus: 200 };
    }

    try {
      const result = await this.reconcileFromWebhook({
        eventType: envelope.event,
        providerOrderId,
        providerPaymentId,
        failureReason: paymentEntity?.error_description ?? paymentEntity?.error_reason ?? null,
      });

      const statusByOutcome: Record<typeof result.outcome, WebhookProcessingStatus> = {
        reconciled: WebhookProcessingStatus.PROCESSED,
        regression_blocked: WebhookProcessingStatus.PROCESSED,
        ignored_event_type: WebhookProcessingStatus.IGNORED,
        payment_not_found: WebhookProcessingStatus.FAILED,
      };

      await this.repository.markWebhookEventStatus(event.id, {
        status: statusByOutcome[result.outcome],
        paymentId: result.paymentId,
        orderId: result.orderId,
        failureReason:
          result.outcome === 'payment_not_found'
            ? 'No Payment record matched this Razorpay order id'
            : undefined,
      });

      log.info(
        { eventId, eventType: envelope.event, outcome: result.outcome },
        'Razorpay webhook processed'
      );
      return { outcome: 'processed', httpStatus: 200 };
    } catch (error) {
      log.error({ err: error, eventId }, 'Razorpay webhook reconciliation failed unexpectedly');
      await this.repository.markWebhookEventStatus(event.id, {
        status: WebhookProcessingStatus.FAILED,
        failureReason: error instanceof Error ? error.message : 'Unknown error',
        incrementAttempts: true,
      });
      return { outcome: 'processing_failed', httpStatus: 500 };
    }
  }
}
