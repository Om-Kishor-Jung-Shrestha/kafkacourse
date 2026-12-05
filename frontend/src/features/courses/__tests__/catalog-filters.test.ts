import { PAGE_SIZE, priceFilter } from '../utils/catalog-filters';

describe('priceFilter (catalog "Price" radio → API params, cents)', () => {
  it.each([['free', { maxPrice: 0 }], ['paid', { minPrice: 1 }], ['under50', { maxPrice: 5000 }], ['', {}], ['bogus', {}]])('%p → %p', (v, out) => expect(priceFilter(v)).toEqual(out));
  it('page size is 12', () => expect(PAGE_SIZE).toBe(12));
});
