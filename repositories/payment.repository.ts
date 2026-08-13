import { prisma } from '@/lib/db/prisma';
import type { Prisma } from '@prisma/client';
import {
  OrderStatusActorType,
  type OrderStatus,
  type PaymentStatus,
  type WebhookProcessingStatus,
} from '@prisma/client';

type DbClient = Prisma.TransactionClient | typeof prisma;

function getClient(client?: DbClient) {
  return client ?? prisma;
}

export interface OrderStatusActor {
  actorType: OrderStatusActorType;
  actorId?: string;
  reason?: string;
  reference?: string;
}

const SYSTEM_ACTOR: OrderStatusActor = { actorType: OrderStatusActorType.SYSTEM };

export class PaymentRepository {
  async runInTransaction<T>(callback: (client: Prisma.TransactionClient) => Promise<T>) {
    return prisma.$transaction(callback);
  }

  async findCustomerByUserId(userId: string, client?: DbClient) {
    const db = getClient(client);
    return db.customer.findUnique({
      where: { userId },
      select: {
        id: true,
        userId: true,
      },
    });
  }

  async findOrderForCustomer(customerId: string, orderId: string, client?: DbClient) {
    const db = getClient(client);
    return db.order.findFirst({
      where: {
        id: orderId,
        customerId,
        deletedAt: null,
      },
      select: {
        id: true,
        customerId: true,
        status: true,
        paymentStatus: true,
        total: true,
        currency: true,
      },
    });
  }

  /**
   * Looks up an order by id with no ownership filter — safe only because
   * the guest payment-ownership resolver in `PaymentService` additionally
   * requires `guestAccessTokenHash` to be set and verifies the caller's
   * token against it via `bcrypt.compare` before treating the order as
   * resolved. Never use this for the authenticated-customer path; use
   * `findOrderForCustomer`, which enforces ownership in the query itself.
   */
  async findOrderById(orderId: string, client?: DbClient) {
    const db = getClient(client);
    return db.order.findFirst({
      where: {
        id: orderId,
        deletedAt: null,
      },
      select: {
        id: true,
        customerId: true,
        status: true,
        paymentStatus: true,
        total: true,
        currency: true,
        guestAccessTokenHash: true,
      },
    });
  }

  async findPaymentByOrderId(orderId: string, client?: DbClient) {
    const db = getClient(client);
    return db.payment.findFirst({
      where: { orderId },
      select: {
        id: true,
        orderId: true,
        status: true,
        amount: true,
        currency: true,
        provider: true,
        providerOrderId: true,
        providerPaymentId: true,
        providerSignature: true,
        paidAt: true,
        failedAt: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  }

  async findPaymentByProviderOrderId(providerOrderId: string, client?: DbClient) {
    const db = getClient(client);
    return db.payment.findFirst({
      where: { providerOrderId },
      select: {
        id: true,
        orderId: true,
        status: true,
        amount: true,
        currency: true,
        provider: true,
        providerOrderId: true,
        providerPaymentId: true,
        providerSignature: true,
        paidAt: true,
        failedAt: true,
        createdAt: true,
        updatedAt: true,
        order: {
          select: {
            id: true,
            customerId: true,
            status: true,
            paymentStatus: true,
            total: true,
            currency: true,
          },
        },
      },
    });
  }

  async findPaymentByIdForCustomer(customerId: string, paymentId: string) {
    return prisma.payment.findFirst({
      where: {
        id: paymentId,
        order: {
          customerId,
          deletedAt: null,
        },
      },
      select: {
        id: true,
        orderId: true,
        status: true,
        amount: true,
        currency: true,
        provider: true,
        providerOrderId: true,
        providerPaymentId: true,
        providerSignature: true,
        paidAt: true,
        failedAt: true,
        createdAt: true,
        updatedAt: true,
        order: {
          select: {
            id: true,
            customerId: true,
            status: true,
            paymentStatus: true,
            total: true,
            currency: true,
          },
        },
      },
    });
  }

  async createPayment(data: Prisma.PaymentCreateInput, client?: DbClient) {
    const db = getClient(client);
    return db.payment.create({ data });
  }

  async updatePayment(paymentId: string, data: Prisma.PaymentUpdateInput, client?: DbClient) {
    const db = getClient(client);
    return db.payment.update({
      where: { id: paymentId },
      data,
    });
  }

  /**
   * Updates order/payment status and atomically appends an
   * `OrderStatusHistory` row (skipped when `status` is unchanged). Callers
   * running inside an existing transaction must pass `client`; otherwise
   * this opens its own transaction so the two writes commit together.
   */
  async updateOrderStatus(
    orderId: string,
    status: OrderStatus,
    paymentStatus: PaymentStatus,
    actor: OrderStatusActor = SYSTEM_ACTOR,
    client?: DbClient
  ) {
    const run = async (db: Prisma.TransactionClient | typeof prisma) => {
      const current = await db.order.findUniqueOrThrow({
        where: { id: orderId },
        select: { status: true },
      });

      const updated = await db.order.update({
        where: { id: orderId },
        data: {
          status,
          paymentStatus,
          paidAt: status === 'PAID' ? new Date() : undefined,
        },
      });

      if (current.status !== status) {
        await db.orderStatusHistory.create({
          data: {
            order: { connect: { id: orderId } },
            previousStatus: current.status,
            newStatus: status,
            actorType: actor.actorType,
            actorId: actor.actorId,
            reason: actor.reason,
            reference: actor.reference,
          },
        });
      }

      return updated;
    };

    if (client) {
      return run(client);
    }

    return prisma.$transaction((tx) => run(tx));
  }

  /** Fetches a payment by its Razorpay `providerPaymentId`, if recorded. */
  async findPaymentByProviderPaymentId(providerPaymentId: string, client?: DbClient) {
    const db = getClient(client);
    return db.payment.findFirst({
      where: { providerPaymentId },
      select: {
        id: true,
        orderId: true,
        status: true,
        amount: true,
        currency: true,
        provider: true,
        providerOrderId: true,
        providerPaymentId: true,
        order: {
          select: {
            id: true,
            customerId: true,
            status: true,
            paymentStatus: true,
            total: true,
            currency: true,
          },
        },
      },
    });
  }

  /**
   * Persists an inbound webhook delivery keyed uniquely on
   * `(provider, eventId)`. Returns `{ event, alreadyProcessed }` — when a
   * redelivery of an already-`PROCESSED` event arrives, `alreadyProcessed`
   * is `true` and the caller should skip reprocessing entirely.
   */
  async recordWebhookEvent(
    data: {
      provider: string;
      eventId: string;
      eventType: string;
      signature: string | null;
      signatureValid: boolean;
      payload: Prisma.InputJsonValue;
    },
    client?: DbClient
  ) {
    const db = getClient(client);

    const existing = await db.paymentWebhookEvent.findUnique({
      where: { provider_eventId: { provider: data.provider, eventId: data.eventId } },
    });

    if (existing) {
      return { event: existing, alreadyProcessed: existing.status === 'PROCESSED' };
    }

    const event = await db.paymentWebhookEvent.create({
      data: {
        provider: data.provider,
        eventId: data.eventId,
        eventType: data.eventType,
        signature: data.signature,
        signatureValid: data.signatureValid,
        payload: data.payload,
      },
    });

    return { event, alreadyProcessed: false };
  }

  async markWebhookEventStatus(
    id: string,
    data: {
      status: WebhookProcessingStatus;
      paymentId?: string;
      orderId?: string;
      failureReason?: string | null;
      incrementAttempts?: boolean;
    },
    client?: DbClient
  ) {
    const db = getClient(client);
    return db.paymentWebhookEvent.update({
      where: { id },
      data: {
        status: data.status,
        paymentId: data.paymentId,
        orderId: data.orderId,
        failureReason: data.failureReason,
        processedAt: data.status === 'PROCESSED' ? new Date() : undefined,
        attempts: data.incrementAttempts ? { increment: 1 } : undefined,
      },
    });
  }
}
