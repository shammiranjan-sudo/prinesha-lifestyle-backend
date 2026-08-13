import { ConflictError, NotFoundError } from '@/lib/errors';
import { CartRepository } from '@/repositories/cart.repository';
import type { AuthenticatedUser } from '@/types';
import type { CartCouponApplyInput } from '@/validators/cart-pricing.validators';
import type { Prisma } from '@prisma/client';

type CartItemRecord = Awaited<ReturnType<CartRepository['findCartItemsByCartId']>>[number];
type CartRecord = Awaited<ReturnType<CartRepository['ensureCart']>>;

type CouponRecord = NonNullable<Awaited<ReturnType<CartRepository['findCouponByCode']>>>;

type PricingSnapshot = {
  subtotal: number;
  discountTotal: number;
  taxTotal: number;
  shippingEstimate: number;
  grandTotal: number;
};

type CartPricingResponse = {
  coupon: {
    code: string;
    type: string;
    amount: number | null;
    percentage: number | null;
  } | null;
  summary: PricingSnapshot;
};

function normalizeDecimal(value: Prisma.Decimal | number | null | undefined) {
  return value == null ? null : Number(value);
}

function roundCurrency(value: number) {
  return Math.round(value * 100) / 100;
}

/**
 * Cart pricing/coupon operations for both authenticated customers and
 * guests — same shared-core pattern as `CartService`: public methods only
 * differ in how they resolve the cart, then delegate to private methods
 * that operate purely on an already-resolved `CartRecord`.
 */
export class CartPricingService {
  private readonly repository = new CartRepository();

  async getSummary(user: AuthenticatedUser): Promise<CartPricingResponse> {
    const cart = await this.resolveCustomerCart(user);
    return this.buildSummary(cart);
  }

  async getGuestSummary(guestToken: string): Promise<CartPricingResponse> {
    const cart = await this.repository.ensureGuestCart(guestToken);
    return this.buildSummary(cart);
  }

  async applyCoupon(
    user: AuthenticatedUser,
    input: CartCouponApplyInput
  ): Promise<CartPricingResponse> {
    const cart = await this.resolveCustomerCart(user);
    return this.applyCouponToCart(cart, input);
  }

  async applyGuestCoupon(
    guestToken: string,
    input: CartCouponApplyInput
  ): Promise<CartPricingResponse> {
    const cart = await this.repository.ensureGuestCart(guestToken);
    return this.applyCouponToCart(cart, input);
  }

  async removeCoupon(user: AuthenticatedUser): Promise<CartPricingResponse> {
    const cart = await this.resolveCustomerCart(user);
    return this.removeCouponFromCart(cart);
  }

  async removeGuestCoupon(guestToken: string): Promise<CartPricingResponse> {
    const cart = await this.repository.ensureGuestCart(guestToken);
    return this.removeCouponFromCart(cart);
  }

  private async resolveCustomerCart(user: AuthenticatedUser): Promise<CartRecord> {
    const customer = await this.repository.ensureCustomerForUser(user.id, user.email);
    return this.repository.ensureCart(customer.id);
  }

  private async buildSummary(cart: CartRecord): Promise<CartPricingResponse> {
    const items = await this.repository.findCartItemsByCartId(cart.id);
    const subtotal = this.calculateSubtotal(items);
    return this.resolveCoupon(cart, items, subtotal);
  }

  private async applyCouponToCart(
    cart: CartRecord,
    input: CartCouponApplyInput
  ): Promise<CartPricingResponse> {
    const items = await this.repository.findCartItemsByCartId(cart.id);
    const subtotal = this.calculateSubtotal(items);

    const coupon = await this.repository.findCouponByCode(input.code);
    if (!coupon) {
      throw new NotFoundError('Coupon');
    }

    this.validateCoupon(coupon, subtotal);
    await this.repository.setCartCoupon(cart.id, coupon.id);

    return {
      coupon: this.shapeCoupon(coupon),
      summary: this.buildPricingSnapshot(items, coupon),
    };
  }

  private async removeCouponFromCart(cart: CartRecord): Promise<CartPricingResponse> {
    const items = await this.repository.findCartItemsByCartId(cart.id);
    await this.repository.setCartCoupon(cart.id, null);

    return {
      coupon: null,
      summary: this.buildPricingSnapshot(items, null),
    };
  }

  private async resolveCoupon(
    cart: CartRecord,
    items: CartItemRecord[],
    subtotal: number
  ): Promise<CartPricingResponse> {
    const persistedCoupon = cart.discount;

    if (!persistedCoupon) {
      return {
        coupon: null,
        summary: this.buildPricingSnapshot(items, null),
      };
    }

    const validCoupon = this.isCouponValid(persistedCoupon, subtotal);
    if (!validCoupon) {
      await this.repository.setCartCoupon(cart.id, null);
      return {
        coupon: null,
        summary: this.buildPricingSnapshot(items, null),
      };
    }

    return {
      coupon: this.shapeCoupon(persistedCoupon),
      summary: this.buildPricingSnapshot(items, persistedCoupon),
    };
  }

  private calculateSubtotal(items: CartItemRecord[]) {
    return roundCurrency(
      items.reduce((sum, item) => sum + Number(item.variant.price) * item.quantity, 0)
    );
  }

  private calculateGST(items: CartItemRecord[]) {
    return roundCurrency(
      items.reduce((sum, item) => {
        const gstRate = Number(item.variant.product.gstRate ?? 0);
        const price = Number(item.variant.price);
        const itemTotal = price * item.quantity;

        if (gstRate <= 0) {
          return sum;
        }

        if (item.variant.product.taxInclusive) {
          return sum + itemTotal * (gstRate / (100 + gstRate));
        }

        return sum + itemTotal * (gstRate / 100);
      }, 0)
    );
  }

  private calculateShipping(subtotal: number) {
    if (subtotal <= 0) {
      return 0;
    }
    if (subtotal >= 1000) {
      return 0;
    }
    return 49.99;
  }

  private buildPricingSnapshot(
    items: CartItemRecord[],
    coupon: CouponRecord | null
  ): PricingSnapshot {
    const subtotal = this.calculateSubtotal(items);
    const discountTotal = this.calculateDiscount(subtotal, coupon);
    const taxTotal = this.calculateGST(items);
    const shippingEstimate = this.calculateShipping(subtotal);
    const grandTotal = roundCurrency(subtotal - discountTotal + taxTotal + shippingEstimate);

    return {
      subtotal,
      discountTotal,
      taxTotal,
      shippingEstimate,
      grandTotal,
    };
  }

  private calculateDiscount(subtotal: number, coupon: CouponRecord | null) {
    if (!coupon) {
      return 0;
    }

    if (coupon.type === 'PERCENTAGE') {
      const percentage = coupon.percentage ?? 0;
      return roundCurrency(subtotal * (percentage / 100));
    }

    return roundCurrency(normalizeDecimal(coupon.amount) ?? 0);
  }

  private validateCoupon(coupon: CouponRecord, subtotal: number) {
    const now = new Date();
    if (!coupon.active) {
      throw new ConflictError('Coupon is not active');
    }

    if (coupon.startsAt > now) {
      throw new ConflictError('Coupon is not active yet');
    }

    if (coupon.endsAt < now) {
      throw new ConflictError('Coupon has expired');
    }

    if (subtotal < 0) {
      throw new ConflictError('Coupon minimum order value not met');
    }
  }

  private isCouponValid(coupon: CouponRecord, subtotal: number) {
    try {
      this.validateCoupon(coupon, subtotal);
      return true;
    } catch {
      return false;
    }
  }

  private shapeCoupon(coupon: CouponRecord) {
    return {
      code: coupon.code,
      type: coupon.type,
      amount: normalizeDecimal(coupon.amount),
      percentage: coupon.percentage ?? null,
    };
  }
}
