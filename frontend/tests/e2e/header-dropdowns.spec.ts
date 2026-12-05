import { test, expect } from './fixtures/test-fixtures';
import { API_URL, PASSWORD, loginViaUi, registerFreshLearner } from './helpers/auth-helper';
import { apiLogin, authHeaders } from './helpers/api-helper';

test.describe('Header cart & wishlist dropdowns', () => {
  test('cart shows 3 items with "Show more", and an item can be removed from the header', async ({ page, request }) => {
    const { email } = await registerFreshLearner(request);
    const token = await apiLogin(request, email, PASSWORD);
    const result = await (await request.get(`${API_URL}/api/search/courses?limit=5`)).json();
    const items = (result.data as { id: string }[]).slice(0, 5);
    test.skip(items.length < 4, 'needs at least 4 published courses (run the seed)');
    for (const c of items) await request.post(`${API_URL}/api/cart/${c.id}`, { headers: authHeaders(token) });

    await loginViaUi(page, email);
    await page.getByRole('button', { name: /Shopping cart/ }).click();
    const region = page.getByRole('region', { name: /Shopping cart preview/ });
    await expect(region.getByRole('listitem')).toHaveCount(3);
    await expect(region.getByRole('link', { name: /Show more/ })).toHaveAttribute('href', '/cart');

    await region.getByRole('button', { name: /^Remove from cart:/ }).first().click();
    await expect(page.getByRole('button', { name: new RegExp(`Shopping cart, ${items.length - 1} items?`) })).toBeVisible();
  });
});
