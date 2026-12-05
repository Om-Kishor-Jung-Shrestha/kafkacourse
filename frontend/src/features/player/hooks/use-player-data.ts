'use client';
import { getErrorMessage } from '@/infrastructure/api';
import { useGetLearnDataQuery, useGetPreviewDataQuery } from '../api/player-api';
import type { PlayerSource } from '../types/player.types';

/**
 * One hook for both player flavours. Exactly ONE request is made: the learner endpoint for a `learn` source, the
 * preview endpoint for a `preview` source — the other is skipped, so a preview never touches enrollment APIs.
 */
export function usePlayerData(source: PlayerSource, enabled: boolean) {
  const preview = source.mode === 'preview';
  const learnQ = useGetLearnDataQuery(source.mode === 'learn' ? source.enrollmentId : '', { skip: !enabled || preview });
  const previewQ = useGetPreviewDataQuery(source.mode === 'preview' ? source.courseId : '', { skip: !enabled || !preview });
  const query = preview ? previewQ : learnQ;
  return { data: query.data ?? null, error: query.error ? getErrorMessage(query.error) : '', isLoading: query.isLoading, preview };
}
