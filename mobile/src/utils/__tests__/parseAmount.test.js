import { parseAmount } from '../parseAmount';

describe('parseAmount', () => {
  test.each([
    ['1500', 1500],
    ['12.5', 12.5],
    ['12,50', 12.5],
    ['1,500', 1500],
    ['1,500.25', 1500.25],
    ['1.500,25', 1500.25],
    [' 1 500 ', 1500],
    ['.5', 0.5],
    [',5', 0.5],
    ['0', 0],
    [42, 42],
  ])('parses %p as %p', (input, expected) => {
    expect(parseAmount(input)).toBeCloseTo(expected);
  });

  test.each(['', '   ', 'abc', '12abc', '1,2,3', '1.2.3', '-5', null, undefined])(
    'rejects %p',
    (input) => {
      expect(parseAmount(input)).toBeNaN();
    },
  );
});
