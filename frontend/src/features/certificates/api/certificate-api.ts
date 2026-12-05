import { baseApi } from '@/infrastructure/api/base-api';

export const certificateApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getCertificate: build.query<any, string>({
      query: (enrollmentId) => `/api/enrollments/${enrollmentId}/certificate`,
    }),
    verifyCertificate: build.query<any, string>({
      query: (code) => `/api/certificates/${encodeURIComponent(code)}`,
    }),
  }),
});

export const { useGetCertificateQuery, useVerifyCertificateQuery } = certificateApi;
