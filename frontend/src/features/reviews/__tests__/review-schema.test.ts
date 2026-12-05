import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ReviewSchema } from '../schemas/review.schema';

const messages = async <T extends object>(cls: new () => T, input: object) =>
  (await validate(plainToInstance(cls, input))).flatMap((e) => Object.values(e.constraints ?? {}));

describe('ReviewSchema', () => {
  it('accepts 1–5 stars with or without a comment', async () => {
    expect(await messages(ReviewSchema, { rating: 5 })).toEqual([]);
    expect(await messages(ReviewSchema, { rating: 1, comment: 'ok' })).toEqual([]);
  });
  it.each([0, 6, 2.5])('rejects rating %s', async (rating) => expect((await messages(ReviewSchema, { rating })).length).toBeGreaterThan(0));
  it('rejects comments over 1000 characters', async () => expect(await messages(ReviewSchema, { rating: 5, comment: 'x'.repeat(1001) })).toContain('Keep your review under 1000 characters'));
});
