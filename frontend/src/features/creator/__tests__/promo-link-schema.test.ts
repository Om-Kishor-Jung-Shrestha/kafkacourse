import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { PromoLinkSchema } from '../schemas/promo-link.schema';

const messages = async <T extends object>(cls: new () => T, input: object) =>
  (await validate(plainToInstance(cls, input))).flatMap((e) => Object.values(e.constraints ?? {}));

describe('PromoLinkSchema', () => {
  it('allows an empty link and any full URL', async () => {
    expect(await messages(PromoLinkSchema, { promoVideoUrl: '' })).toEqual([]);
    expect(await messages(PromoLinkSchema, { promoVideoUrl: 'https://youtu.be/abcdefghijk' })).toEqual([]);
  });
  it('rejects text that is not a URL with a protocol', async () => {
    expect(await messages(PromoLinkSchema, { promoVideoUrl: 'youtube.com/watch' })).toContain('The intro video link must start with https://');
  });
});
