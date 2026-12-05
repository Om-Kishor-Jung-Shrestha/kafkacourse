'use client';
import { useEffect, useState } from 'react';
import { getErrorMessage } from '@/infrastructure/api';
import { useGetSuperAdminSettingsQuery, useSetCommissionMutation } from '../api/admin-api';
import { StorageSettings } from './storage-settings';
import { EmptyState, ErrorState, PageSpinner } from '@/shared/components/feedback';
import { PageHeader } from '@/shared/components/ui';
import { useToast } from '@/shared/components/feedback';
import { useRequireAuth } from '@/features/auth';
/** Super Admin only: platform commission. (Storage provider settings are shared with Admins via StorageSettings.) */
export function SuperAdminPage() {
  const { allowed, user } = useRequireAuth(['SUPERADMIN']);
  const toast = useToast();
  const [commission, setCommission] = useState('30');
  const settings = useGetSuperAdminSettingsQuery(undefined, { skip: !allowed });
  const [setCommissionMutation] = useSetCommissionMutation();
  const loaded = settings.isSuccess;
  const error = settings.error ? getErrorMessage(settings.error) : '';
  useEffect(() => { if (settings.data) setCommission(String(settings.data.commissionPercent)); }, [settings.data]);

  async function saveCommission(e: React.FormEvent) {
    e.preventDefault();
    const n = Number(commission);
    if (!Number.isFinite(n) || n < 0 || n > 100) return toast.error('Commission must be between 0 and 100.');
    try { await setCommissionMutation(n).unwrap(); toast.success('Commission updated'); } catch (err) { toast.error(getErrorMessage(err)); }
  }

  if (user && !allowed) return <div className="container-x py-16"><EmptyState icon="shield" title="Super Admin only" /></div>;
  if (!allowed || (!loaded && !error)) return <PageSpinner />;

  return (
    <div className="container-x py-10 max-w-5xl">
      <PageHeader title="Platform settings" subtitle="Global configuration — changes apply to the whole platform." />
      {error && <ErrorState message={error} />}
      <div className="space-y-10">
        <section className="card p-6">
          <h2 className="text-xl font-bold">Platform commission</h2>
          <p className="text-sm text-ink-muted mt-1 mb-4">Percentage of each paid enrollment kept by the platform; the rest goes to the creator. It also determines creator payouts and earnings.</p>
          <form onSubmit={saveCommission} className="flex items-center gap-3">
            <input type="number" min={0} max={100} value={commission} onChange={(e) => setCommission(e.target.value)} aria-label="Commission percent" className="input w-28" /><span className="font-bold">%</span>
            <button className="btn-dark">Save</button>
          </form>
          <p className="text-xs text-ink-muted mt-3">Creators currently keep <b>{100 - (Number(commission) || 0)}%</b> of each sale.</p>
        </section>
        <section className="card p-6"><StorageSettings /></section>
      </div>
    </div>
  );
}
