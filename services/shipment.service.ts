import { ROLES } from '@/constants';
import { ForbiddenError, NotFoundError } from '@/lib/errors';
import { createLogger } from '@/lib/logger';
import { ShipmentRepository } from '@/repositories/shipment.repository';
import type { AuthenticatedUser } from '@/types';
import type {
  AdminShipmentUpdateInput,
  ShipmentQueryInput,
} from '@/validators/shipment.validators';
import { ShipmentStatus, type Prisma } from '@prisma/client';

const log = createLogger('service:shipment');

function shapeShipment(shipment: {
  id: string;
  orderId: string;
  order: {
    id: string;
    orderNumber: string;
    status: string;
    customerId: string | null;
    guestEmail: string | null;
  };
  shipmentStatus: string;
  trackingNumber: string | null;
  trackingUrl: string | null;
  carrier: string | null;
  awb: string | null;
  shippingMethod: string | null;
  estimatedDeliveryDate: Date | null;
  shippedAt: Date | null;
  deliveredAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: shipment.id,
    orderId: shipment.orderId,
    order: shipment.order,
    shipmentStatus: shipment.shipmentStatus,
    trackingNumber: shipment.trackingNumber,
    trackingUrl: shipment.trackingUrl,
    carrier: shipment.carrier,
    awb: shipment.awb,
    shippingMethod: shipment.shippingMethod,
    estimatedDeliveryDate: shipment.estimatedDeliveryDate,
    shippedAt: shipment.shippedAt,
    deliveredAt: shipment.deliveredAt,
    createdAt: shipment.createdAt,
    updatedAt: shipment.updatedAt,
  };
}

/**
 * Admin shipment visibility/updates only. No carrier API integration exists
 * anywhere in this codebase — every field managed here is admin-entered
 * metadata (tracking number, carrier name, AWB, estimated delivery),
 * recorded for customer visibility, not fetched from or synced with a
 * shipping provider.
 */
export class ShipmentService {
  private readonly repository = new ShipmentRepository();

  private assertAdmin(user: AuthenticatedUser) {
    if (user.role !== ROLES.ADMIN && user.role !== ROLES.SUPER_ADMIN) {
      throw new ForbiddenError();
    }
  }

  async listShipments(user: AuthenticatedUser, query: ShipmentQueryInput) {
    this.assertAdmin(user);
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;

    const where: Prisma.ShipmentWhereInput = {};
    if (query.status) {
      where.shipmentStatus = query.status;
    }

    const result = await this.repository.listShipments(page, pageSize, where);
    return {
      items: result.items.map(shapeShipment),
      page,
      pageSize,
      total: result.total,
      totalPages: Math.max(1, Math.ceil(result.total / pageSize)),
    };
  }

  async getShipmentForOrder(user: AuthenticatedUser, orderId: string) {
    this.assertAdmin(user);
    const shipment = await this.repository.getShipmentByOrderId(orderId);
    if (!shipment) {
      throw new NotFoundError('Shipment');
    }
    return shapeShipment(shipment);
  }

  async updateShipmentForOrder(
    user: AuthenticatedUser,
    orderId: string,
    input: AdminShipmentUpdateInput
  ) {
    this.assertAdmin(user);
    const existing = await this.repository.getShipmentByOrderId(orderId);
    if (!existing) {
      throw new NotFoundError('Shipment');
    }

    const data: Prisma.ShipmentUpdateInput = {
      trackingNumber: input.trackingNumber,
      trackingUrl: input.trackingUrl,
      carrier: input.carrier,
      awb: input.awb,
      shippingMethod: input.shippingMethod,
      estimatedDeliveryDate: input.estimatedDeliveryDate,
    };

    if (input.shipmentStatus) {
      data.shipmentStatus = input.shipmentStatus;

      if (input.shipmentStatus === ShipmentStatus.SHIPPED && !existing.shippedAt) {
        data.shippedAt = new Date();
      }
      if (input.shipmentStatus === ShipmentStatus.DELIVERED && !existing.deliveredAt) {
        data.deliveredAt = new Date();
      }
    }

    await this.repository.updateShipment(existing.id, data);

    log.info(
      { shipmentId: existing.id, orderId, actorId: user.id, shipmentStatus: input.shipmentStatus },
      'Admin updated shipment'
    );

    return this.getShipmentForOrder(user, orderId);
  }
}
