export interface QuoteLine { courseId: string; title: string; priceCents: number; discountCents: number; netCents: number }
export interface Quote {
  lines: QuoteLine[];
  subtotalCents: number;
  discountCents: number;
  totalCents: number;
  coupon: { code: string; percentOff: number } | null;
}

export type CheckoutResult =
  | { mode: 'stripe'; checkoutUrl: string; orderId: string; sessionId?: string }
  | { mode: 'mock'; sessionId: string; orderId: string; checkoutUrl?: undefined };
