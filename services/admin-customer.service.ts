import { ROLES } from '@/constants';
import { ForbiddenError, NotFoundError } from '@/lib/errors';
import { createLogger } from '@/lib/logger';
import { AdminCustomerRepository } from '@/repositories/admin-customer.repository';
import type { AuthenticatedUser } from '@/types';
import type { AdminCustomerQueryInput } from '@/validators/admin-customer.validators';
import type { Prisma } from '@prisma/client';

const log = createLogger('service:admin-customer');

/**
 * Admin read/status-management view over customers. Every query in
 * `AdminCustomerRepository` uses an explicit safe-field `select` — this
 * service adds no shaping of its own beyond that, deliberately: there is no
 * step here that could accidentally widen the field set back out to
 * something unsafe.
 */
export class AdminCustomerService {
  private readonly repository = new AdminCustomerRepository();

  private assertAdmin(user: AuthenticatedUser) {
    if (user.role !== ROLES.ADMIN && user.role !== ROLES.SUPER_ADMIN) {
      throw new ForbiddenError();
    }
  }

  async listCustomers(user: AuthenticatedUser, query: AdminCustomerQueryInput) {
    this.assertAdmin(user);
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;

    const where: Prisma.CustomerWhereInput = query.includeInactive ? {} : { deletedAt: null };
    if (query.search) {
      where.OR = [
        { email: { contains: query.search, mode: 'insensitive' } },
        { fullName: { contains: query.search, mode: 'insensitive' } },
        { phone: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    const result = await this.repository.listCustomers(page, pageSize, where);
    return {
      items: result.items,
      page,
      pageSize,
      total: result.total,
      totalPages: Math.max(1, Math.ceil(result.total / pageSize)),
    };
  }

  async getCustomer(user: AuthenticatedUser, customerId: string) {
    this.assertAdmin(user);
    const customer = await this.repository.getCustomerById(customerId);
    if (!customer) {
      throw new NotFoundError('Customer');
    }
    return customer;
  }

  async setCustomerStatus(user: AuthenticatedUser, customerId: string, isActive: boolean) {
    this.assertAdmin(user);
    const customer = await this.repository.getCustomerById(customerId);
    if (!customer) {
      throw new NotFoundError('Customer');
    }

    await this.repository.setUserActiveStatus(customer.user.id, isActive);
    log.info(
      { customerId, userId: customer.user.id, isActive, actorId: user.id },
      'Admin updated customer status'
    );

    return this.getCustomer(user, customerId);
  }
}
