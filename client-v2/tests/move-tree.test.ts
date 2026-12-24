/** #499, was client/tests/move-tree-coords: the move list names columns as the board does ("I" is not skipped). */
import { expect, test } from 'vitest';
import { coordToLabel } from '../src/move-tree';

test('coordToLabel: column 8 is I, 14 is O, and a 20×20 board ends at T', () => {
  expect(coordToLabel(8, 0, 15)).toBe('I15');
  expect(coordToLabel(14, 6, 15)).toBe('O9');
  expect(coordToLabel(19, 19, 20)).toBe('T1');
});
