/** Everything of a list that the platform answers in pages. */
export async function readAllPages<Item>(read: (cursor: string) => Promise<{ readonly items: readonly Item[]; readonly nextCursor: string }>): Promise<readonly Item[]> {
  const items: Item[] = [];
  let cursor = '';
  do {
    const page = await read(cursor);
    items.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor !== '');
  return items;
}
