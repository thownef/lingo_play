import { afterEach, expect, it, vi } from 'vitest';
import { safeReturnTo } from './return-to';

afterEach(() => void vi.restoreAllMocks());

it('works in a browser without URL.parse', () => {
  vi.spyOn(URL, 'parse').mockImplementation(() => {
    throw new TypeError('URL.parse is not a function');
  });
  expect(safeReturnTo('/videos/5')).toBe('/videos/5');
  expect(safeReturnTo('//')).toBe('/');
});

it.each([
  '//evil.com',
  '/\\evil.com',
  '/\t/evil.com',
  '/..//evil.com',
  '//',
  'https://evil.com',
  'javascript:1',
  'videos',
  '',
  null,
  undefined,
  { pathname: '/videos' },
])('safeReturnTo(%j) is /', (value) => {
  expect(safeReturnTo(value)).toBe('/');
});

it.each(['/', '/videos/5', '/videos?tab=words&next=//a.b#line-3'])(
  'keeps the internal path %s',
  (path) => {
    expect(safeReturnTo(path)).toBe(path);
  },
);
