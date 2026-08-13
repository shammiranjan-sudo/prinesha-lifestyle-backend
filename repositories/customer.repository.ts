import { prisma } from "@/lib/db/prisma";
import { createLogger } from "@/lib/logger";
import type { CustomerAddressCreateInput, CustomerAddressUpdateInput, CustomerProfileUpdateInput } from "@/validators/customer.validators";
import type { Prisma } from "@prisma/client";

const log = createLogger("repository:customer");

const customerProfileSelect = {
  id: true,
  userId: true,
  email: true,
  firstName: true,
  lastName: true,
  fullName: true,
  phone: true,
  dateOfBirth: true,
  gender: true,
  profileImageUrl: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.CustomerSelect;

const customerAddressSelect = {
  id: true,
  fullName: true,
  phone: true,
  line1: true,
  line2: true,
  landmark: true,
  city: true,
  state: true,
  country: true,
  postalCode: true,
  addressType: true,
  isDefaultShipping: true,
  isDefaultBilling: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.AddressSelect;

type CustomerProfileRecord = Prisma.CustomerGetPayload<{ select: typeof customerProfileSelect }>;
type CustomerAddressRecord = Prisma.AddressGetPayload<{ select: typeof customerAddressSelect }>;

type DbClient = Prisma.TransactionClient | typeof prisma;

function getClient(client?: DbClient) {
  return client ?? prisma;
}

export class CustomerRepository {
  async runInTransaction<T>(callback: (client: Prisma.TransactionClient) => Promise<T>) {
    return prisma.$transaction(callback);
  }

  async ensureCustomerByUser(userId: string, email: string, client?: DbClient): Promise<CustomerProfileRecord> {
    const db = getClient(client);
    log.debug({ userId, email }, "ensureCustomerByUser");

    return db.customer.upsert({
      where: { userId },
      update: {
        email,
        deletedAt: null,
      },
      create: {
        userId,
        email,
      },
      select: customerProfileSelect,
    });
  }

  async updateCustomerProfileByUser(userId: string, email: string, data: CustomerProfileUpdateInput, client?: DbClient): Promise<CustomerProfileRecord> {
    const db = getClient(client);
    const firstName = data.firstName;
    const lastName = data.lastName;
    const fullName = [firstName, lastName].filter(Boolean).join(" ").trim();

    return db.customer.update({
      where: { userId },
      data: {
        email,
        ...(firstName !== undefined ? { firstName } : {}),
        ...(lastName !== undefined ? { lastName } : {}),
        ...(firstName !== undefined || lastName !== undefined ? { fullName: fullName || null } : {}),
        ...(data.phone !== undefined ? { phone: data.phone } : {}),
        ...(data.dateOfBirth !== undefined ? { dateOfBirth: data.dateOfBirth } : {}),
        ...(data.gender !== undefined ? { gender: data.gender } : {}),
        ...(data.profileImageUrl !== undefined ? { profileImageUrl: data.profileImageUrl } : {}),
      },
      select: customerProfileSelect,
    });
  }

  async listAddresses(customerId: string): Promise<CustomerAddressRecord[]> {
    return prisma.address.findMany({
      where: {
        customerId,
        deletedAt: null,
      },
      orderBy: [
        { isDefaultShipping: "desc" },
        { isDefaultBilling: "desc" },
        { updatedAt: "desc" },
        { createdAt: "desc" },
      ],
      select: customerAddressSelect,
    });
  }

  async findAddressById(customerId: string, addressId: string, client?: DbClient): Promise<CustomerAddressRecord | null> {
    const db = getClient(client);
    return db.address.findFirst({
      where: {
        id: addressId,
        customerId,
        deletedAt: null,
      },
      select: customerAddressSelect,
    });
  }

  async createAddress(customerId: string, data: CustomerAddressCreateInput, client?: DbClient): Promise<CustomerAddressRecord> {
    const db = getClient(client);
    return db.address.create({
      data: {
        customerId,
        type: "SHIPPING",
        fullName: data.fullName,
        phone: data.phone,
        line1: data.line1,
        line2: data.line2 ?? null,
        landmark: data.landmark ?? null,
        city: data.city,
        state: data.state,
        country: data.country,
        postalCode: data.postalCode,
        addressType: data.addressType,
        isDefaultShipping: data.isDefaultShipping ?? false,
        isDefaultBilling: data.isDefaultBilling ?? false,
      },
      select: customerAddressSelect,
    });
  }

  async updateAddress(customerId: string, addressId: string, data: CustomerAddressUpdateInput, client?: DbClient): Promise<CustomerAddressRecord> {
    const db = getClient(client);
    return db.address.update({
      where: {
        id: addressId,
        customerId,
      },
      data: {
        ...(data.fullName !== undefined ? { fullName: data.fullName } : {}),
        ...(data.phone !== undefined ? { phone: data.phone } : {}),
        ...(data.line1 !== undefined ? { line1: data.line1 } : {}),
        ...(data.line2 !== undefined ? { line2: data.line2 ?? null } : {}),
        ...(data.landmark !== undefined ? { landmark: data.landmark ?? null } : {}),
        ...(data.city !== undefined ? { city: data.city } : {}),
        ...(data.state !== undefined ? { state: data.state } : {}),
        ...(data.country !== undefined ? { country: data.country } : {}),
        ...(data.postalCode !== undefined ? { postalCode: data.postalCode } : {}),
        ...(data.addressType !== undefined ? { addressType: data.addressType } : {}),
        ...(data.isDefaultShipping !== undefined ? { isDefaultShipping: data.isDefaultShipping } : {}),
        ...(data.isDefaultBilling !== undefined ? { isDefaultBilling: data.isDefaultBilling } : {}),
      },
      select: customerAddressSelect,
    });
  }

  async softDeleteAddress(customerId: string, addressId: string, client?: DbClient) {
    const db = getClient(client);
    return db.address.update({
      where: { id: addressId, customerId },
      data: {
        customerId,
        deletedAt: new Date(),
        isDefaultShipping: false,
        isDefaultBilling: false,
      },
      select: customerAddressSelect,
    });
  }

  async clearDefaultShipping(customerId: string, excludeAddressId?: string, client?: DbClient) {
    const db = getClient(client);
    return db.address.updateMany({
      where: {
        customerId,
        deletedAt: null,
        isDefaultShipping: true,
        ...(excludeAddressId ? { id: { not: excludeAddressId } } : {}),
      },
      data: {
        isDefaultShipping: false,
      },
    });
  }

  async clearDefaultBilling(customerId: string, excludeAddressId?: string, client?: DbClient) {
    const db = getClient(client);
    return db.address.updateMany({
      where: {
        customerId,
        deletedAt: null,
        isDefaultBilling: true,
        ...(excludeAddressId ? { id: { not: excludeAddressId } } : {}),
      },
      data: {
        isDefaultBilling: false,
      },
    });
  }

  async setDefaultShipping(customerId: string, addressId: string, client?: DbClient): Promise<CustomerAddressRecord> {
    const db = getClient(client);
    return db.address.update({
      where: { id: addressId, customerId },
      data: {
        customerId,
        isDefaultShipping: true,
      },
      select: customerAddressSelect,
    });
  }

  async setDefaultBilling(customerId: string, addressId: string, client?: DbClient): Promise<CustomerAddressRecord> {
    const db = getClient(client);
    return db.address.update({
      where: { id: addressId, customerId },
      data: {
        customerId,
        isDefaultBilling: true,
      },
      select: customerAddressSelect,
    });
  }
}
