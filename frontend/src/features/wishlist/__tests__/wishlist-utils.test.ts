import { freeItems, isSaved, wishlistValue } from '../utils/wishlist.utils';

const items = [{ id: 'a', priceCents: 0 }, { id: 'b', priceCents: 1999 }] as any[];

describe('wishlist utils', () => {
  it('isSaved', () => { expect(isSaved(items, 'a')).toBe(true); expect(isSaved(items, 'z')).toBe(false); });
  it('freeItems keeps only free courses', () => expect(freeItems(items).map((c) => c.id)).toEqual(['a']));
  it('wishlistValue sums list prices', () => expect(wishlistValue(items)).toBe(1999));
});
