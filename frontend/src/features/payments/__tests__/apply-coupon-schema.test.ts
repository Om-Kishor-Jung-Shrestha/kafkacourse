import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ApplyCouponSchema } from '../schemas/apply-coupon.schema';

const messages = async <T extends object>(cls: new () => T, input: object) =>
  (await validate(plainToInstance(cls, input))).flatMap((e) => Object.values(e.constraints ?? {}));

describe('ApplyCouponSchema', () => {
  it.each(['SAVE20', 'WELCOME-10', 'A_B_C'])('accepts %s', async (code) => expect(await messages(ApplyCouponSchema, { code })).toEqual([]));
  it.each(['', 'ab', 'save20', 'HAS SPACE', 'x'.repeat(33)])('rejects %p', async (code) => expect((await messages(ApplyCouponSchema, { code })).length).toBeGreaterThan(0));
});
