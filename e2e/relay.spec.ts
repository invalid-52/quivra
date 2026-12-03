import { expect, test } from '@playwright/test';

test('public landing, Relay navigation and mobile code entry', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: /Designed To Evolve/ }),
  ).toBeVisible();
  await expect(page.locator('video')).toHaveCount(0);
  await page.getByRole('link', { name: 'Relay', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'QUIVRA Relay' }),
  ).toBeVisible();
  await page.getByLabel('Access code', { exact: true }).fill('qvrabcd2345efgh');
  await expect(page.getByLabel('Access code', { exact: true })).toHaveValue(
    'QVR-ABCD-2345-EFGH',
  );
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page
      .getByRole('button', { name: 'Create Relay', exact: true })
      .click();
    expect(
      await page
        .locator('.relay-page')
        .evaluate((e) => e.scrollWidth <= e.clientWidth),
    ).toBeTruthy();
    await page
      .getByRole('button', { name: 'Retrieve Relay', exact: true })
      .click();
  }
  await page.reload();
  await expect(
    page.getByRole('button', { name: 'Retrieve Clipboard' }),
  ).toBeVisible();
});
