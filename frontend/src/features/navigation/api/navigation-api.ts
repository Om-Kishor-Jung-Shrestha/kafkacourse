import { baseApi } from '@/infrastructure/api/base-api';

export interface SearchSuggestion { id: string; slug: string; title: string }

export const navigationApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    /** Header search-as-you-type: matching course titles. */
    getSearchSuggestions: build.query<SearchSuggestion[], string>({
      query: (q) => `/api/search/suggestions?q=${encodeURIComponent(q)}`,
    }),
  }),
});

export const { useGetSearchSuggestionsQuery } = navigationApi;
