/** Public certificate number — derived from the enrollment id so it can be verified without extra storage. */
export const certificateCode = (enrollmentId: string) => `MH-${enrollmentId.slice(-10).toUpperCase()}`;
