/** "Ada King Lovelace" → { firstName: "Ada", lastName: "King Lovelace" }. Extra spaces are ignored. */
export function splitFullName(full: string): { firstName: string; lastName: string } {
  const [firstName = '', ...rest] = full.trim().split(/\s+/).filter(Boolean);
  return { firstName, lastName: rest.join(' ') };
}
