import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CouponSchema } from '../schemas/coupon.schema';

const messages = async <T extends object>(cls: new () => T, input: object) =>
  (await validate(plainToInstance(cls, input))).flatMap((e) => Object.values(e.constraints ?? {}));

const ok = { code: 'SAVE20', percentOff: 20 };
describe('CouponSchema', () => {
  it('accepts a minimal and a full coupon', async () => {
    expect(await messages(CouponSchema, ok)).toEqual([]);
    expect(await messages(CouponSchema, { ...ok, courseId: 'c1', maxUses: 10, expiresAt: '2026-12-31T23:59:59.000Z' })).toEqual([]);
  });
  it.each(['ab', 'has space', 'lower', 'x'.repeat(33)])('rejects code %p', async (code) => expect((await messages(CouponSchema, { ...ok, code }))[0]).toMatch(/3–32 letters/));
  it.each([0, 101, 12.5])('rejects discount %s', async (percentOff) => expect((await messages(CouponSchema, { ...ok, percentOff })).length).toBeGreaterThan(0));
  it('rejects maxUses < 1 and a malformed date', async () => {
    expect(await messages(CouponSchema, { ...ok, maxUses: 0 })).toContain('Max uses must be at least 1.');
    expect(await messages(CouponSchema, { ...ok, expiresAt: 'tomorrow' })).toContain('Enter a valid expiry date.');
  });
});
