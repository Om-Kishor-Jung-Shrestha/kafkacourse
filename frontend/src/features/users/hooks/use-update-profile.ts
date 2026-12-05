'use client';
import { useCallback } from 'react';
import { updateStoredUser } from '@/features/auth';
import { getErrorMessage } from '@/infrastructure/api';
import { useToast } from '@/shared/components/feedback';
import { useUpdateProfileMutation } from '../api/user-api';
import { splitFullName } from '../utils/name.utils';

/** Save the display name: split → PATCH → refresh the stored session user → toast. */
export function useUpdateProfile() {
  const toast = useToast();
  const [updateProfile, { isLoading }] = useUpdateProfileMutation();
  const save = useCallback(async (fullName: string): Promise<boolean> => {
    const { firstName, lastName } = splitFullName(fullName);
    try {
      updateStoredUser(await updateProfile({ firstName, lastName }).unwrap());
      toast.success('Profile updated');
      return true;
    } catch (e) { toast.error(getErrorMessage(e)); return false; }
  }, [updateProfile, toast]);
  return { save, saving: isLoading };
}
