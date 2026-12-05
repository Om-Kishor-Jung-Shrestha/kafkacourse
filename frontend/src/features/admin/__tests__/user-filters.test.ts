import { countByRole, filterUsers } from '../utils/user-filters';

const users = [
  { id: '1', email: 'ada@x.co', firstName: 'Ada', lastName: 'Lovelace', role: 'USER' },
  { id: '2', email: 'grace@x.co', firstName: 'Grace', lastName: 'Hopper', role: 'CREATOR' },
  { id: '3', email: 'alan@y.co', firstName: 'Alan', lastName: 'Turing', role: 'USER' },
] as any[];

describe('filterUsers', () => {
  it('filters by role', () => expect(filterUsers(users, '', 'USER').map((u) => u.id)).toEqual(['1', '3']));
  it('searches name and email case-insensitively', () => {
    expect(filterUsers(users, 'HOPPER', '').map((u) => u.id)).toEqual(['2']);
    expect(filterUsers(users, '@y.co', '').map((u) => u.id)).toEqual(['3']);
  });
  it('combines both and returns everyone when empty', () => {
    expect(filterUsers(users, 'a', 'CREATOR').map((u) => u.id)).toEqual(['2']);
    expect(filterUsers(users, '', '')).toHaveLength(3);
  });
});

describe('countByRole', () => it('counts users per role', () => expect(countByRole(users)).toEqual({ USER: 2, CREATOR: 1 })));
