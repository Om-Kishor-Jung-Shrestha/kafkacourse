'use client';
import { useMemo } from 'react';
import { useAuth } from '@/features/auth';
import { useGetMyEnrollmentsQuery } from '../api/enrollment-api';

/** The learner's enrollments, with refunded ones removed (a refund revokes access, so they are not "my courses"). */
export function useMyEnrollments() {
  const { user, ready } = useAuth();
  const query = useGetMyEnrollmentsQuery(undefined, { skip: !user });
  const enrollments = useMemo(() => (query.data ?? []).filter((e) => e.status !== 'REFUNDED'), [query.data]);
  return { ...query, enrollments, authReady: ready, all: query.data ?? [] };
}
