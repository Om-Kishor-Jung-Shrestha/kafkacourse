export interface Payout {
  id: string; status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'PAID' | string; amountCents: number;
  requestedAt: string; processedAt?: string | null; adminNotes?: string | null; [k: string]: any;
}
