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
  const field = page.getByLabel('Access code', {exact:true});
  await field.clear();
  await field.pressSequentially('qvr-abcd-2345-efgh');
  await expect(field).toHaveValue('QVR-ABCD-2345-EFGH');
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {value:undefined, configurable:true});
  });
  await page.getByRole('button',{name:'Paste access code'}).click();
  await expect(page.getByText(/Type or paste the code in the field/)).toBeVisible();
  await page.context().setOffline(true);
  await page.getByRole('button',{name:'Retrieve Clipboard'}).click();
  await expect(page.getByText(/Reconnect to use Relay/)).toBeVisible();
  await page.context().setOffline(false);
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

test('shares only the selected editor text and waits for approval', async ({ page }) => {
  let calls = 0;
  page.on('request', request => {
    if (request.url().includes('/functions/v1/relay')) calls++;
  });
  await page.goto('/today');
  await page.getByLabel('Capture content').fill('Synthetic selection');
  await page.locator('section[aria-label="Universal Capture Composer"] button.btn-primary').click();
  await page.getByRole('button', {name:'Library',exact:true}).click();
  await page.getByRole('heading', { name:'Synthetic selection' }).click();
  await page.getByRole('button',{name:/Open in Studio/i}).click();
  const editor = page.getByLabel('Markdown editor');
  await expect(editor).toHaveValue(/Synthetic selection/);
  const saved = page.getByRole('status', {name:'Note save status'});
  await expect(saved).toHaveText('Saved');
  await editor.fill('private excerpt private');
  await expect(saved).toHaveText('Autosaving…');
  await expect(saved).toHaveText('Saved');
  await editor.evaluate((element: HTMLTextAreaElement) => element.setSelectionRange(8,15));
  await page.getByRole('button', {name:'Share via Relay',exact:true}).first().click();
  await expect(page.getByLabel('Entry 1 content')).toHaveValue('excerpt');
  await expect(page.getByLabel('I approve sharing')).not.toBeChecked();
  expect(calls).toBe(0);
});
