import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { renderWithProviders, testUser } from '@/shared/test-utils/render';
import { CartDropdown } from '../components/cart-dropdown';

const API = 'http://api.test';
const courses = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `c${i + 1}`, slug: `course-${i + 1}`, category: 'programming', title: `Course ${i + 1}`, priceCents: 1000 * (i + 1) }));
const Host = () => { const [open, setOpen] = useState(false); return <CartDropdown open={open} onToggle={() => setOpen((o) => !o)} onClose={() => setOpen(false)} />; };
const render = () => renderWithProviders(<Host />, { user: testUser() });
const openIt = async () => userEvent.click(await screen.findByRole('button', { name: /Shopping cart/ }));

describe('Header cart dropdown', () => {
  it('shows the first 3 items with price, plus "Show more" linking to the cart when there are more', async () => {
    server.use(http.get(`${API}/api/cart`, () => HttpResponse.json(courses(5))));
    render(); await openIt();
    const region = await screen.findByRole('region', { name: /Shopping cart preview/ });
    expect(within(region).getAllByRole('listitem')).toHaveLength(3);
    expect(within(region).getByText('Course 1')).toBeInTheDocument();
    expect(within(region).queryByText('Course 4')).not.toBeInTheDocument();
    expect(within(region).getByRole('link', { name: /Show more \(2 more\)/ })).toHaveAttribute('href', '/cart');
    expect(within(region).getByRole('link', { name: 'Checkout' })).toHaveAttribute('href', '/checkout');
  });

  it('no "Show more" when everything fits', async () => {
    server.use(http.get(`${API}/api/cart`, () => HttpResponse.json(courses(2))));
    render(); await openIt();
    const region = await screen.findByRole('region', { name: /Shopping cart preview/ });
    expect(within(region).queryByText(/Show more/)).not.toBeInTheDocument();
  });

  it('removes an item (DELETE /api/cart/:id) and it disappears immediately', async () => {
    let deleted = '';
    let rows = courses(2); // stateful fake server: after the DELETE the refetch (invalidatesTags) must return the remaining rows
    server.use(
      http.get(`${API}/api/cart`, () => HttpResponse.json(rows)),
      http.delete(`${API}/api/cart/:id`, ({ params }) => { deleted = String(params.id); rows = rows.filter((r) => r.id !== deleted); return HttpResponse.json({}); }),
    );
    render(); await openIt();
    await userEvent.click(await screen.findByRole('button', { name: 'Remove from cart: Course 1' }));
    await waitFor(() => expect(deleted).toBe('c1'));
    await waitFor(() => expect(screen.queryByText('Course 1')).not.toBeInTheDocument());
    expect(screen.getByText('Course 2')).toBeInTheDocument();
  });

  it('shows an empty message', async () => {
    render(); await openIt();
    expect(await screen.findByText('Your cart is empty.')).toBeInTheDocument();
  });

  it('badge shows the item count', async () => {
    server.use(http.get(`${API}/api/cart`, () => HttpResponse.json(courses(4))));
    render();
    expect(await screen.findByRole('button', { name: 'Shopping cart, 4 items' })).toBeInTheDocument();
  });
});
