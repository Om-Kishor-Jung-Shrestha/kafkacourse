import { splitFullName } from '../utils/name.utils';

describe('splitFullName', () => {
  it.each([
    ['Ada Lovelace', { firstName: 'Ada', lastName: 'Lovelace' }],
    ['  Ada   King  Lovelace ', { firstName: 'Ada', lastName: 'King Lovelace' }],
    ['Plato', { firstName: 'Plato', lastName: '' }],
    ['   ', { firstName: '', lastName: '' }],
  ])('%p', (input, out) => expect(splitFullName(input)).toEqual(out));
});
