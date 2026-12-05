'use client';
import { useGetCreatorAnalyticsQuery, useGetCreatorSalesQuery } from '../api/analytics-api';

/** Creator analytics + sales together, with combined loading / error state (what the Sales tab needs). */
export function useCreatorSales() {
  const analytics = useGetCreatorAnalyticsQuery();
  const sales = useGetCreatorSalesQuery();
  return {
    analytics: analytics.data,
    sales: sales.data,
    isLoading: analytics.isLoading || sales.isLoading,
    error: analytics.error ?? sales.error,
    refetch: () => { analytics.refetch(); sales.refetch(); },
  };
}
