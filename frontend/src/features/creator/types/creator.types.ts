/** A file chosen before its course draft exists; uploaded automatically right after the draft is created. */
export interface PendingFiles {
  thumbnail: File | null;
  promo: File | null;
}

/** Progress shown while those staged files upload after "Create draft". */
export interface UploadStage {
  label: string;
  /** 0–1 */
  progress: number;
}

export type StagedUploadKind = keyof PendingFiles;
