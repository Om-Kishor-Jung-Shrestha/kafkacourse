import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { renderWithProviders, testUser } from '@/shared/test-utils/render';
import { WishlistDropdown } from '../components/wishlist-dropdown';

const API = 'http://api.test';
const courses = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `w${i + 1}`, slug: `wish-${i + 1}`, category: 'design', title: `Wish ${i + 1}`, priceCents: 0 }));
const Host = () => { const [open, setOpen] = useState(false); return <WishlistDropdown open={open} onToggle={() => setOpen((o) => !o)} onClose={() => setOpen(false)} />; };

describe('Header wishlist dropdown', () => {
  it('previews 3 saved courses and links to the full wishlist with "Show more"', async () => {
    server.use(http.get(`${API}/api/wishlist`, () => HttpResponse.json(courses(6))));
    renderWithProviders(<Host />, { user: testUser() });
    await userEvent.click(await screen.findByRole('button', { name: /Wishlist/ }));
    const region = await screen.findByRole('region', { name: /Wishlist preview/ });
    expect(within(region).getAllByRole('listitem')).toHaveLength(3);
    expect(within(region).getByRole('link', { name: /Show more \(3 more\)/ })).toHaveAttribute('href', '/wishlist');
  });

  it('removes a saved course (DELETE /api/wishlist/:id)', async () => {
    let deleted = '';
    let rows = courses(2); // stateful fake server: the refetch after DELETE must return the remaining rows
    server.use(
      http.get(`${API}/api/wishlist`, () => HttpResponse.json(rows)),
      http.delete(`${API}/api/wishlist/:id`, ({ params }) => { deleted = String(params.id); rows = rows.filter((r: any) => r.id !== deleted); return HttpResponse.json({}); }),
    );
    renderWithProviders(<Host />, { user: testUser() });
    await userEvent.click(await screen.findByRole('button', { name: /Wishlist/ }));
    await userEvent.click(await screen.findByRole('button', { name: 'Remove from wishlist: Wish 1' }));
    await waitFor(() => expect(deleted).toBe('w1'));
    await waitFor(() => expect(screen.queryByText('Wish 1')).not.toBeInTheDocument());
  });
});
