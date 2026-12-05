import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { SectionSchema } from '../schemas/section.schema';

const messages = async <T extends object>(cls: new () => T, input: object) =>
  (await validate(plainToInstance(cls, input))).flatMap((e) => Object.values(e.constraints ?? {}));

describe('SectionSchema', () => {
  it('accepts a normal title', async () => expect(await messages(SectionSchema, { title: 'Getting started' })).toEqual([]));
  it('rejects empty and over-long titles', async () => {
    expect(await messages(SectionSchema, { title: '' })).toContain('Give the section a title');
    expect(await messages(SectionSchema, { title: 'x'.repeat(201) })).toContain('Section titles can be at most 200 characters');
  });
});
