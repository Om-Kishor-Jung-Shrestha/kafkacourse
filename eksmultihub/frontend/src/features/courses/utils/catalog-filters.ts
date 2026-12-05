import type { CourseSearchParams } from '../types/course.types';

export const PAGE_SIZE = 12;

export const SORTS: [string, string][] = [
  ['newest', 'Newest'], ['popular', 'Most popular'], ['rating', 'Highest rated'],
  ['price_asc', 'Price: low to high'], ['price_desc', 'Price: high to low'],
];

export const PRICES: [string, string][] = [['', 'All prices'], ['free', 'Free'], ['paid', 'Paid'], ['under50', 'Under $50']];

/** The catalog's "Price" radio → the API's min/max price params (cents). */
export function priceFilter(price: string): Pick<CourseSearchParams, 'minPrice' | 'maxPrice'> {
  if (price === 'free') return { maxPrice: 0 };
  if (price === 'paid') return { minPrice: 1 };
  if (price === 'under50') return { maxPrice: 5000 };
  return {};
}
