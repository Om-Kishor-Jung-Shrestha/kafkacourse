export interface CreatorAnalytics {
  totalCourses: number; publishedCourses: number; totalEnrollments: number; totalRevenueCents: number; earningsCents?: number;
  commissionPercent: number; averageRating: number; reviewCount: number; pendingPayoutCents: number;
  revenueByMonth?: { month: string; revenueCents: number }[];
  topCourses?: { id: string; title: string; enrollments: number; revenueCents: number }[];
}

export interface SaleRow {
  id: string; paidAt: string; courseTitle: string; couponCode?: string | null; buyer: string; amountCents: number; creatorShareCents: number; status: string;
}
export interface CreatorSales { commissionPercent: number; sales: SaleRow[] }

export type AdminAnalytics = Record<string, any>;
