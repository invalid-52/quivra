import { expect, test } from '@playwright/test';

test.describe('QUIVRA — Paper Atlas E2E Verification', () => {
  test('recovers capture and library after a first-visit offline reload', async ({page}) => {
    await page.goto('/today');
    await page.getByLabel('Capture content').waitFor();
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) {
        await new Promise(resolve => navigator.serviceWorker.addEventListener('controllerchange', resolve, {once:true}));
      }
    });
    await page.context().setOffline(true);
    await page.reload();
    await page.getByLabel('Capture content').fill('Offline field notebook');
    await page.locator('section[aria-label="Universal Capture Composer"] button.btn-primary').click();
    await page.getByRole('button', {name:'Library',exact:true}).click();
    const record=page.getByRole('heading',{name:'Offline field notebook'});
    await expect(record).toBeVisible();
    await record.click();
    await page.getByRole('button',{name:'Open in Studio'}).click();
    const editor=page.getByLabel('Markdown editor');
    await editor.fill('Written on the first offline visit');
    await expect(page.getByLabel('Note save status')).toHaveText('Saved');
    await page.reload();
    await expect(editor).toHaveValue('Written on the first offline visit');
  });
  test('legacy migration, all knowledge types, persistence across reload, graph, theme, and zero console errors', async ({ page }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });

    // Seed legacy second-brain-v1 before initial load
    await page.addInitScript(() => {
      if (!sessionStorage.getItem('seeded_legacy')) {
        sessionStorage.setItem('seeded_legacy', '1');
        localStorage.setItem(
          'second-brain-v1',
          JSON.stringify([
            {
              id: 1711111111111,
              type: 'note',
              content: 'Legacy Second Brain Note Preserved',
              url: '',
              tags: ['legacy', 'atlas'],
              pinned: true,
              createdAt: 1711111111111,
            },
          ]),
        );
      }
    });

    await page.goto('/today');
    await expect(page.getByText('Crafted by RHLIVERSE')).toBeVisible();

    // Verify legacy migrated item appears in Library
    await page.getByRole('button', { name: /^Library$/i }).click();
    await expect(page.getByRole('heading', { name: 'Legacy Second Brain Note Preserved' })).toBeVisible();

    // Create items of multiple supported types in Capture
    await page.getByRole('button', { name: /^New note$/i }).first().click();

    const typesToCreate: [string, string][] = [
      ['Note', 'E2E Note Title #e2e'],
      ['Idea', '/idea E2E Spark Concept #innovation'],
      ['Link', 'https://example.org/quivra-spec'],
      ['Snippet', '/snippet const atlas = true;'],
      ['Task', '- [ ] E2E Checklist Verification'],
      ['Reference', '/ref Systems Cartography Paper'],
      ['Journal', '/journal Daily architecture reflection'],
      ['Quote', '/quote "Knowledge grows when connected."'],
      ['Question', '/question Why do associative trails outperform folders?'],
      ['Document', '/doc Architecture Spec Summary'],
    ];

    for (const [label, body] of typesToCreate) {
      await page.getByRole('button', { name: label, exact: true }).click();
      await page.getByLabel('Capture content').fill(body);
      if (label === 'Link') {
        await page.getByLabel('Capture URL').fill('https://example.org/quivra-spec');
      }
      await page.locator('section[aria-label="Universal Capture Composer"] button.btn-primary').click();
    }

    // Reload page and confirm IndexedDB persistence
    await page.reload();
    await page.getByRole('button', { name: /^Library$/i }).click();
    await expect(page.getByRole('heading', { name: /Legacy Second Brain Note Preserved/i })).toBeVisible();
    await expect(page.getByRole('heading', { name: /E2E Spark Concept/i })).toBeVisible();

    // Verify Universal Search & Command Palette (Ctrl+K)
    await page.keyboard.press('Control+k');
    const cmdInput = page.getByLabel('Command palette search');
    await expect(cmdInput).toBeVisible();
    await cmdInput.fill('type:idea E2E');
    await expect(page.getByText('E2E Spark Concept').first()).toBeVisible();
    await page.keyboard.press('Escape');

    // Verify Thought Studio editing & Markdown preview
    await page.getByRole('heading', { name: 'E2E Note Title' }).click();
    await page.getByRole('button', { name: /Open in Studio/i }).click();
    const editor = page.getByLabel('Markdown editor');
    await editor.fill('## Studio Synthesis\n\n| Metric | Status |\n| --- | --- |\n| Sync | OK |\n\n$E=mc^2$');
    await page.waitForTimeout(550);
    await expect(page.locator('.quivra-prose table')).toBeVisible();

    // Verify Cognitive Atlas Graph & Accessible List
    await page.getByRole('button', { name: 'Cognitive Atlas', exact: true }).click();
    await expect(page.getByRole('img', { name: /Interactive Cognitive Atlas Knowledge Graph/i })).toBeVisible();
    await page.getByRole('button', { name: /Accessible List/i }).click();
    await expect(page.getByText('Accessible Graph Directory')).toBeVisible();
    await page.getByRole('button', { name: /Accessible List/i }).click();

    // Verify Collections & Context Capsules
    await page.getByRole('button', {name:'More tools'}).click();
    await page.getByRole('button', { name: 'Collections', exact: true }).click();
    await page.getByLabel('New collection name').fill('E2E Atlas Collection');
    await page.getByRole('button', { name: /^Create$/i }).click();
    await expect(page.getByText('E2E Atlas Collection').first()).toBeVisible();

    // Verify Chronicle, Idea Incubator, Recall, Focus
    await page.getByRole('button', { name: /^Chronicle$/i }).click();
    await expect(page.getByText('Chronicle — Knowledge Timeline')).toBeVisible();

    await page.getByRole('button', { name: /^Idea Incubator$/i }).click();
    await expect(page.getByText(/Idea Incubator/i).first()).toBeVisible();

    await page.getByRole('button', { name: /^Recall/i }).click();
    await expect(page.getByText('Recall Engine')).toBeVisible();

    await page.getByRole('button', { name: /^Cognitive Lens$/i }).click();
    await expect(page.getByRole('heading', {name:/What would you like to explore/i})).toBeVisible();

    await page.getByRole('button', { name: /^Sync & Vault$/i }).click();
    await expect(page.getByText('Protected Cloud Route')).toBeVisible();
    await expect(page.getByRole('button', { name: /Continue with Google/i })).toBeVisible();

    await page.getByRole('button', { name: /^Account$/i }).click();
    await expect(page.getByText('Welcome to QUIVRA')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Continue with Google', exact: true })).toBeVisible();

    await page.getByRole('button', {name:'Continue as guest'}).click();
    const more = page.getByRole('button', {name:'More tools'});
    if (await more.getAttribute('aria-expanded')==='false') await more.click();
    await page.getByRole('button', { name: /^Focus$/i }).click();
    await expect(page.getByText('Focus Environment')).toBeVisible();

    // Verify Identity Studio theme persistence across reload
    await page.getByRole('button', { name: /^Identity Studio$/i }).click();
    await page.getByText('Ivory Archive').click();
    await page.getByRole('button', { name: /Apply Changes/i }).click();
    await expect(page.getByText('Preferences saved on this device.')).toBeVisible();
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme-preset', 'ivory-archive');

    // Restore Obsidian Atlas theme
    await page.getByRole('button', { name: /^Identity Studio$/i }).click();
    await page.getByText('Obsidian Atlas').click();
    await page.getByRole('button', { name: /Apply Changes/i }).click();
    await expect(page.getByText('Preferences saved on this device.')).toBeVisible();

    // Verify Offline capability (simulated offline network)
    await page.context().setOffline(true);
    await page.getByRole('button', { name: /^Today$/i }).click();
    await expect(page.getByText('Offline',{exact:true})).toBeVisible();
    await page.context().setOffline(false);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('responsive layout has zero horizontal overflow across all nine target widths', async ({ page }) => {
    const widths = [320, 375, 390, 430, 768, 1024, 1280, 1440, 1920];
    await page.goto('/today');
    await expect(page.getByText('Crafted by RHLIVERSE')).toBeVisible();

    for (const width of widths) {
      await page.setViewportSize({ width, height: 820 });
      await page.waitForTimeout(120);
      const overflow = await page.evaluate(() => {
        return document.documentElement.scrollWidth > document.documentElement.clientWidth;
      });
      expect(overflow, `Horizontal overflow detected at ${width}px`).toBe(false);
    }

    // Verify mobile drawer toggle at 375px
    await page.setViewportSize({ width: 375, height: 820 });
    await page.getByLabel('Open navigation menu').click();
    await expect(page.locator('.nav-rail.mobile-open')).toBeVisible();
    await page.getByLabel('Close navigation menu').click();
  });

  test('an unreachable sign-in service keeps the user in the local workspace', async ({page}) => {
    await page.route('**/auth/v1/settings', route => route.abort('failed'));
    await page.goto('/account');
    const google = page.getByRole('button', {name: 'Continue with Google'});
    test.skip(await google.isDisabled(), 'Cloud environment not configured');
    await google.click();
    await expect(page.getByText(/QUIVRA Cloud is unreachable/)).toBeVisible();
    await expect(google).toBeEnabled();
    await expect(page).toHaveURL(/\/account$/);
  });

  test('/auth/callback handles OAuth error query safely and lets user return', async ({ page }) => {
    await page.goto('/auth/callback?error=access_denied&error_description=Untrusted+description');
    await expect(page.getByRole('heading', { name: 'Sign-in link failed' })).toBeVisible();
    await expect(page.getByText('User cancelled login')).toBeVisible();
    await expect(page.getByText('Untrusted description')).toHaveCount(0);
    await expect(page).toHaveURL(/\/auth\/callback$/);
    await page.getByRole('button', { name: /Return to Account & Guest Workspace/i }).click();
    await expect(page.getByText('Welcome to QUIVRA')).toBeVisible();
  });
});
