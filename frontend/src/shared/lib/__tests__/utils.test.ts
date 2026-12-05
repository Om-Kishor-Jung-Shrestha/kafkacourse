import { validate } from 'class-validator';
import { IsString } from 'class-validator';
import { cn } from '../utils';
import { Match } from '../validators';

describe('cn', () => {
  it('joins truthy classes and resolves Tailwind conflicts (last wins)', () => {
    expect(cn('px-2', false && 'hidden', 'px-4')).toBe('px-4');
    expect(cn('a', undefined, 'b')).toBe('a b');
  });
});

describe('Match validator', () => {
  class Form {
    @IsString() password!: string;
    @Match('password', { message: 'Passwords do not match.' }) confirm!: string;
  }
  const make = (password: string, confirm: string) => Object.assign(new Form(), { password, confirm });

  it('passes when both values are equal', async () => expect(await validate(make('Abcdef12', 'Abcdef12'))).toHaveLength(0));
  it('fails with the custom message when they differ', async () => {
    const errors = await validate(make('Abcdef12', 'nope'));
    expect(errors[0].constraints).toEqual({ match: 'Passwords do not match.' });
  });
});
