import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { LessonSchema } from '../schemas/lesson.schema';

const messages = async (input: object) => (await validate(plainToInstance(LessonSchema, input))).flatMap((e) => Object.values(e.constraints ?? {}));
const ok = { title: 'Intro', minutes: '5', content: '', videoUrl: '' };

describe('LessonSchema', () => {
  it('accepts a minimal valid lesson (no link, no duration)', async () => {
    expect(await messages(ok)).toEqual([]);
    expect(await messages({ ...ok, minutes: '' })).toEqual([]);
    expect(await messages({ ...ok, minutes: '7.5' })).toEqual([]);
  });
  it('requires a title of at most 200 characters', async () => {
    expect(await messages({ ...ok, title: '' })).toContain('Give the lesson a title');
    expect(await messages({ ...ok, title: 'x'.repeat(201) })).toContain('Title is too long (200 characters max)');
  });
  it('requires duration to be a number', async () => expect(await messages({ ...ok, minutes: 'abc' })).toContain('Enter the duration as a number of minutes'));
  it('checks the video link only when one was typed', async () => {
    expect(await messages({ ...ok, videoUrl: 'https://www.youtube.com/watch?v=abc' })).toEqual([]);
    expect(await messages({ ...ok, videoUrl: 'not a link' })).toContain('Enter a full link starting with https://');
  });
});
