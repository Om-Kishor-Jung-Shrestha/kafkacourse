import type { Page } from '@playwright/test';

/**
 * Resolves once the app has hydrated: the root layout sets `<html data-hydrated="true">` after React attaches its event handlers.
 * Interacting earlier is a real race (a typed value is wiped by hydration, a click has no handler, a native form submit reloads
 * the page), so specs wait for this OBSERVABLE state instead of sleeping or retrying.
 */
export async function waitForHydration(page: Page, timeout = 30_000): Promise<void> {
  await page.locator('html[data-hydrated="true"]').waitFor({ state: 'attached', timeout });
}

/** `page.goto` + wait for hydration. Use for every page a spec is about to interact with. */
export async function open(page: Page, url: string): Promise<void> {
  await page.goto(url);
  await waitForHydration(page);
}
