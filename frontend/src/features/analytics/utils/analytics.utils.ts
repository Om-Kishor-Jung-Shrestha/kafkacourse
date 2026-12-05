import type { CreatorAnalytics } from '../types/analytics.types';

export interface ChartPoint { label: string; value: number }

/** Monthly revenue (cents) → the `{ label, value }` points the shared BarChart draws. */
export const toChartData = (months: CreatorAnalytics['revenueByMonth']): ChartPoint[] => (months ?? []).map((m) => ({ label: m.month, value: m.revenueCents }));

/** Creator's cut of a sale in cents for a given platform commission percentage. */
export const creatorShare = (grossCents: number, commissionPercent: number): number => Math.round(grossCents * (100 - commissionPercent) / 100);

/** The label for the "Your share (70%)" column. */
export const shareColumnLabel = (commissionPercent: number): string => `Your share (${100 - commissionPercent}%)`;

export const hasRevenue = (months: CreatorAnalytics['revenueByMonth']): boolean => (months ?? []).some((m) => m.revenueCents > 0);
