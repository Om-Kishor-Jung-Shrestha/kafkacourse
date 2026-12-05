import type { PrismaService } from '../../common/prisma/prisma.service';

export interface RatingSummary {
  /** Mean rating rounded to one decimal; 0 when there are no reviews. */
  average: number;
  count: number;
  /** "1".."5" → number of reviews with that many stars. */
  distribution: Record<'1' | '2' | '3' | '4' | '5', number>;
}

/** Average, count and 1–5★ distribution — aggregated by the database on every call, so it can never be stale or race-prone. */
export async function ratingSummary(prisma: Pick<PrismaService, 'review'>, courseId: string): Promise<RatingSummary> {
  const [agg, groups] = await Promise.all([
    prisma.review.aggregate({ where: { courseId }, _avg: { rating: true }, _count: { _all: true } }),
    prisma.review.groupBy({ by: ['rating'], where: { courseId }, _count: { _all: true } }),
  ]);
  const distribution: RatingSummary['distribution'] = { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 };
  for (const g of groups) if (g.rating >= 1 && g.rating <= 5) distribution[String(g.rating) as keyof RatingSummary['distribution']] = g._count._all;
  return { average: Math.round((agg._avg.rating ?? 0) * 10) / 10, count: agg._count._all, distribution };
}
