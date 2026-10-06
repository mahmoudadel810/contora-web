import type { Folder } from '../../core/models';
import { flattenTree } from './folder-picker';

const at = '2026-01-01T00:00:00.000Z';
const folder = (id: string, name: string, parentId: string | null): Folder => ({
  id,
  name,
  parentId,
  isRoot: parentId === null,
  createdAt: at,
  updatedAt: at,
});

describe('flattenTree', () => {
  const tree = [
    folder('r', 'Repository', null),
    folder('b', 'Legal', 'r'),
    folder('a', 'Finance', 'r'),
    folder('c', 'Invoices', 'a'),
  ];

  it('orders depth-first, alphabetically, with paths and depths', () => {
    expect(flattenTree(tree).map((o) => [o.path, o.depth])).toEqual([
      ['Repository', 0],
      ['Repository / Finance', 1],
      ['Repository / Finance / Invoices', 2],
      ['Repository / Legal', 1],
    ]);
  });

  it('can exclude a folder and its subtree', () => {
    expect(flattenTree(tree, 'a').map((o) => o.name)).toEqual(['Repository', 'Legal']);
  });
});
