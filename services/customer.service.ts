import { ROLES } from "@/constants";
import { ForbiddenError, NotFoundError } from "@/lib/errors";
import { createLogger } from "@/lib/logger";
import { CustomerRepository } from "@/repositories/customer.repository";
import type { AuthenticatedUser } from "@/types";
import type {
  CustomerAddressCreateInput,
  CustomerAddressUpdateInput,
  CustomerProfileUpdateInput,
} from "@/validators/customer.validators";

const log = createLogger("service:customer");

function shapeProfile(record: Awaited<ReturnType<CustomerRepository["ensureCustomerByUser"]>>) {
  return {
    id: record.id,
    email: record.email,
    firstName: record.firstName,
    lastName: record.lastName,
    phone: record.phone,
    dateOfBirth: record.dateOfBirth,
    gender: record.gender,
    profileImageUrl: record.profileImageUrl,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

function shapeAddress(record: Awaited<ReturnType<CustomerRepository["findAddressById"]>> extends infer T ? NonNullable<T> : never) {
  return {
    id: record.id,
    fullName: record.fullName,
    phone: record.phone,
    line1: record.line1,
    line2: record.line2,
    landmark: record.landmark,
    city: record.city,
    state: record.state,
    country: record.country,
    postalCode: record.postalCode,
    addressType: record.addressType,
    isDefaultShipping: record.isDefaultShipping,
    isDefaultBilling: record.isDefaultBilling,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export class CustomerService {
  private readonly repository = new CustomerRepository();

  private assertCustomerUser(user: AuthenticatedUser) {
    if (user.role !== ROLES.CUSTOMER) {
      throw new ForbiddenError();
    }
  }

  private async ensureScopedCustomer(user: AuthenticatedUser) {
    this.assertCustomerUser(user);
    // Ownership is anchored on the direct Customer.userId relation, not on email.
    return this.repository.ensureCustomerByUser(user.id, user.email);
  }

  async getProfile(user: AuthenticatedUser) {
    const customer = await this.ensureScopedCustomer(user);
    return shapeProfile(customer);
  }

  async updateProfile(user: AuthenticatedUser, data: CustomerProfileUpdateInput) {
    await this.ensureScopedCustomer(user);
    const updated = await this.repository.updateCustomerProfileByUser(user.id, user.email, data);

    log.info({ customerId: updated.id }, "Customer profile updated");
    return shapeProfile(updated);
  }

  async listAddresses(user: AuthenticatedUser) {
    const customer = await this.ensureScopedCustomer(user);
    const addresses = await this.repository.listAddresses(customer.id);
    return addresses.map(shapeAddress);
  }

  async getAddress(user: AuthenticatedUser, addressId: string) {
    const customer = await this.ensureScopedCustomer(user);
    const address = await this.repository.findAddressById(customer.id, addressId);
    if (!address) {
      throw new NotFoundError("Address");
    }

    return shapeAddress(address);
  }

  async createAddress(user: AuthenticatedUser, data: CustomerAddressCreateInput) {
    const customer = await this.ensureScopedCustomer(user);

    const created = await this.repository.runInTransaction(async (tx) => {
      if (data.isDefaultShipping) {
        await this.repository.clearDefaultShipping(customer.id, undefined, tx);
      }

      if (data.isDefaultBilling) {
        await this.repository.clearDefaultBilling(customer.id, undefined, tx);
      }

      return this.repository.createAddress(customer.id, data, tx);
    });

    log.info({ customerId: customer.id, addressId: created.id }, "Customer address created");
    return shapeAddress(created);
  }

  async updateAddress(user: AuthenticatedUser, addressId: string, data: CustomerAddressUpdateInput) {
    const customer = await this.ensureScopedCustomer(user);
    const existing = await this.repository.findAddressById(customer.id, addressId);
    if (!existing) {
      throw new NotFoundError("Address");
    }

    const updated = await this.repository.runInTransaction(async (tx) => {
      const nextDefaultShipping = data.isDefaultShipping ?? existing.isDefaultShipping;
      const nextDefaultBilling = data.isDefaultBilling ?? existing.isDefaultBilling;

      if (nextDefaultShipping) {
        await this.repository.clearDefaultShipping(customer.id, addressId, tx);
      }

      if (nextDefaultBilling) {
        await this.repository.clearDefaultBilling(customer.id, addressId, tx);
      }

      return this.repository.updateAddress(customer.id, addressId, data, tx);
    });

    log.info({ customerId: customer.id, addressId }, "Customer address updated");
    return shapeAddress(updated);
  }

  async deleteAddress(user: AuthenticatedUser, addressId: string) {
    const customer = await this.ensureScopedCustomer(user);
    const existing = await this.repository.findAddressById(customer.id, addressId);
    if (!existing) {
      throw new NotFoundError("Address");
    }

    const deleted = await this.repository.softDeleteAddress(customer.id, addressId);
    log.info({ customerId: customer.id, addressId }, "Customer address soft deleted");
    return {
      id: deleted.id,
      deleted: true,
    };
  }

  async setDefaultShipping(user: AuthenticatedUser, addressId: string) {
    const customer = await this.ensureScopedCustomer(user);
    const existing = await this.repository.findAddressById(customer.id, addressId);
    if (!existing) {
      throw new NotFoundError("Address");
    }

    const updated = await this.repository.runInTransaction(async (tx) => {
      await this.repository.clearDefaultShipping(customer.id, addressId, tx);
      return this.repository.setDefaultShipping(customer.id, addressId, tx);
    });

    log.info({ customerId: customer.id, addressId }, "Customer default shipping address updated");
    return shapeAddress(updated);
  }

  async setDefaultBilling(user: AuthenticatedUser, addressId: string) {
    const customer = await this.ensureScopedCustomer(user);
    const existing = await this.repository.findAddressById(customer.id, addressId);
    if (!existing) {
      throw new NotFoundError("Address");
    }

    const updated = await this.repository.runInTransaction(async (tx) => {
      await this.repository.clearDefaultBilling(customer.id, addressId, tx);
      return this.repository.setDefaultBilling(customer.id, addressId, tx);
    });

    log.info({ customerId: customer.id, addressId }, "Customer default billing address updated");
    return shapeAddress(updated);
  }
}
