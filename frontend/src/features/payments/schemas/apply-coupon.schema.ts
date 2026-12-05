import { Matches } from 'class-validator';

/** A coupon code typed into the cart (already trimmed + upper-cased). */
export class ApplyCouponSchema {
  @Matches(/^[A-Z0-9_-]{3,32}$/, { message: 'Coupon codes are 3–32 letters, numbers, "-" or "_".' })
  code!: string;
}
