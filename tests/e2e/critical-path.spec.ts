import { expect, test } from '@playwright/test';

const email = process.env.E2E_EMAIL ?? 'owner@demo.dms';
const password = process.env.E2E_PASSWORD ?? 'Demo@12345';

test('login and core navigation smoke', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill(password);
  await page.getByRole('button', { name: /sign in|log in/i }).click();

  await expect(page).toHaveURL(/\/(dashboard)?$/);
  // dashboard shell
  await expect(page.getByText(/dashboard|today/i).first()).toBeVisible();

  // core modules render
  for (const path of ['/sales/orders', '/sales/returns', '/inventory/adjustments', '/finance/claims', '/settings/users', '/reports']) {
    await page.goto(path);
    await expect(page.locator('body')).toContainText(/.+/);
    await expect(page.getByText(/internal server error/i)).toHaveCount(0);
  }
});
