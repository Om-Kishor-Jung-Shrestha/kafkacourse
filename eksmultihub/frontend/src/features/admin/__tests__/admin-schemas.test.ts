import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ProcessPayoutSchema } from '../schemas/process-payout.schema';
import { RejectCourseSchema } from '../schemas/reject-course.schema';

const messages = async <T extends object>(cls: new () => T, input: object) =>
  (await validate(plainToInstance(cls, input))).flatMap((e) => Object.values(e.constraints ?? {}));

describe('RejectCourseSchema', () => {
  it('needs a meaningful reason (10–1000 characters)', async () => {
    expect(await messages(RejectCourseSchema, { reason: 'Lessons are missing videos' })).toEqual([]);
    expect((await messages(RejectCourseSchema, { reason: 'bad' }))[0]).toMatch(/at least 10 characters/);
    expect((await messages(RejectCourseSchema, { reason: 'x'.repeat(1001) }))[0]).toMatch(/under 1000/);
  });
});

describe('ProcessPayoutSchema', () => {
  it('notes are optional and limited to 500 characters', async () => {
    expect(await messages(ProcessPayoutSchema, {})).toEqual([]);
    expect(await messages(ProcessPayoutSchema, { adminNotes: 'Paid via bank transfer' })).toEqual([]);
    expect(await messages(ProcessPayoutSchema, { adminNotes: 'x'.repeat(501) })).toContain('Notes can be at most 500 characters.');
  });
});
