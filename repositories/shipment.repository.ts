import { prisma } from '@/lib/db/prisma';
import type { Prisma } from '@prisma/client';

export class ShipmentRepository {
  async listShipments(page: number, pageSize: number, where: Prisma.ShipmentWhereInput = {}) {
    const skip = (page - 1) * pageSize;
    const combinedWhere: Prisma.ShipmentWhereInput = { deletedAt: null, ...where };

    const [items, total] = await Promise.all([
      prisma.shipment.findMany({
        where: combinedWhere,
        orderBy: [{ createdAt: 'desc' }],
        skip,
        take: pageSize,
        include: {
          order: {
            select: {
              id: true,
              orderNumber: true,
              status: true,
              customerId: true,
              guestEmail: true,
            },
          },
        },
      }),
      prisma.shipment.count({ where: combinedWhere }),
    ]);

    return { items, total };
  }

  async getShipmentByOrderId(orderId: string) {
    return prisma.shipment.findFirst({
      where: { orderId, deletedAt: null },
      include: {
        order: {
          select: { id: true, orderNumber: true, status: true, customerId: true, guestEmail: true },
        },
      },
    });
  }

  async updateShipment(id: string, data: Prisma.ShipmentUpdateInput) {
    return prisma.shipment.update({ where: { id }, data });
  }
}
