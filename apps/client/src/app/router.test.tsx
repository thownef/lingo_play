import { render, screen } from '@testing-library/react';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { expect, it } from 'vitest';
import { routes } from './router';

it('shows a Vietnamese not-found page with a way home for an unknown URL', () => {
  const router = createMemoryRouter(routes, { initialEntries: ['/nope'] });
  render(<RouterProvider router={router} />);

  expect(screen.getByRole('main')).toContainElement(
    screen.getByRole('heading', { name: 'Không tìm thấy trang' }),
  );
  expect(screen.getByRole('link', { name: 'Về trang chủ' })).toHaveAttribute(
    'href',
    '/',
  );
});
