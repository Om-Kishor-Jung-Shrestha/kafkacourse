import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CourseBasicsSchema } from '../schemas/course.schema';

const messages = async <T extends object>(cls: new () => T, input: object) =>
  (await validate(plainToInstance(cls, input))).flatMap((e) => Object.values(e.constraints ?? {}));

describe('CourseBasicsSchema', () => {
  it('accepts a 3+ character title with an optional valid price', async () => {
    expect(await messages(CourseBasicsSchema, { title: 'Modern React' })).toEqual([]);
    for (const price of ['', '0', '19', '19.99']) expect(await messages(CourseBasicsSchema, { title: 'Modern React', price })).toEqual([]);
  });
  it('rejects short titles and malformed prices', async () => {
    expect(await messages(CourseBasicsSchema, { title: 'ab' })).toContain('Give the course a title (at least 3 characters) first.');
    for (const price of ['-5', 'abc', '1.999', '1,5']) expect(await messages(CourseBasicsSchema, { title: 'Modern React', price })).toContain('Enter a valid price (0 for free).');
  });
});
