import { expect, test, type Page } from '@playwright/test';

/** Collect console errors / page errors so any runtime exception fails the test. */
function watch(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  return errors;
}

// Clear storage once per test (not on reloads, so persistence can be tested).
test.beforeEach(async ({ page }) => { await page.addInitScript(() => { try { if (!sessionStorage.getItem('__e2e')) { localStorage.clear(); sessionStorage.setItem('__e2e', '1'); } } catch { /* ignore */ } }); });

test('home loads, labels synthetic data, and shows live + today cards', async ({ page }) => {
  const errors = watch(page);
  await page.goto('/');
  await expect(page.getByText('Synthetic demo data.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Live scores' })).toBeVisible();
  await expect(page.getByText("LIVE 55'").first()).toBeVisible();
  await expect(page.getByText(/Updated \d+s ago/).first()).toBeVisible();
  await expect(page.getByRole('heading', { name: /standings/ })).toBeVisible();
  expect(errors).toEqual([]);
});

test('dashboard cards can be hidden and reordered, and the choice persists', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Customise/ }).click();
  await page.getByLabel('Live scores', { exact: true }).uncheck();
  await expect(page.getByRole('heading', { name: 'Live scores' })).toHaveCount(0);
  await page.getByRole('button', { name: "Move Today's matches down" }).click();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Home' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Live scores' })).toHaveCount(0);
  await page.getByRole('button', { name: /Customise/ }).click();
  await expect(page.getByLabel('Live scores', { exact: true })).not.toBeChecked();
  const labels = await page.locator('.card label.row').allInnerTexts();
  expect(labels.indexOf("Today's matches")).toBeGreaterThan(1); // moved down from its default position
});

test('times use Pacific/Auckland 24-hour by default and follow the selected zone', async ({ page }) => {
  await page.goto('/#/scores?date=2026-12-05&comp=comp:demo-league');
  await expect(page.locator('.match').first()).toContainText(/\d{2}:\d{2}/);
  const tz = page.locator('#tz');
  await expect(tz).toHaveValue('Pacific/Auckland');
  const before = await page.locator('.match .mid b').first().innerText();
  await tz.selectOption('Europe/London');
  const after = await page.locator('.match .mid b').first().innerText();
  expect(after).not.toBe(before);
  expect(after).toMatch(/^\d{2}:\d{2}$/);
});

test('scores: filter by status and navigate days', async ({ page }) => {
  await page.goto('/#/scores');
  await page.getByLabel('Status').selectOption('live');
  await expect(page.locator('.match')).toHaveCount(1);
  await page.getByRole('button', { name: 'Next day' }).click();
  await expect(page.getByText(/No matches on this day/)).toBeVisible();
});

test('live match centre never claims data the provider did not supply', async ({ page }) => {
  await page.goto('/#/scores');
  await page.getByLabel('Status').selectOption('live');
  await page.locator('.match .mid a').first().click();
  await expect(page.getByRole('tab', { name: 'Live centre' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText(/Possession, territory, live team and player statistics are not supplied/)).toBeVisible();
  await expect(page.getByRole('heading', { name: /Win probability/ })).toBeVisible();
  await expect(page.locator('ul.timeline li').first()).toBeVisible();
});

test('finished match report, recap card and preserved prediction snapshot', async ({ page }) => {
  await page.goto('/#/scores?comp=comp:demo-league&status=finished&season=season:demo-league-2026&date=2026-11-27');
  await page.locator('.match .mid a').first().click();
  await expect(page.getByRole('heading', { name: 'Team statistics' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Pre-match prediction vs result' })).toBeVisible();
  await page.getByRole('tab', { name: 'Recap card' }).click();
  await expect(page.getByTestId('recap-card')).toContainText('SYNTHETIC DEMO DATA');
});

test('upcoming match preview shows predictions, factors and confirmed vs projected line-ups', async ({ page }) => {
  await page.goto('/#/scores?comp=comp:demo-league&status=upcoming&date=2026-12-04');
  await page.locator('.match .mid a').first().click();
  await expect(page.getByRole('heading', { name: 'Predicted outcome' })).toBeVisible();
  await expect(page.getByText(/Statistical estimates, not guarantees/).first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Model comparison' })).toBeVisible();
  await expect(page.getByText('Confirmed selection').first()).toBeVisible();
  await expect(page.getByText(/no verified source is ingested/i)).toBeVisible();
});

test('standings sort, rules and simulation with What If', async ({ page }) => {
  const errors = watch(page);
  await page.goto('/#/competitions?comp=comp:demo-league');
  await expect(page.getByText(/Calculated standings/)).toBeVisible();
  await page.getByRole('columnheader', { name: 'Pts' }).click();
  await page.getByRole('tab', { name: 'Rules' }).click();
  await expect(page.getByText(/Tiebreakers/)).toBeVisible();
  await page.getByRole('tab', { name: 'Season simulation' }).click();
  await page.getByLabel('Simulations').selectOption('1000');
  await page.getByRole('combobox', { name: /Result for/ }).first().selectOption('home');
  await page.getByRole('button', { name: 'Run simulation' }).click();
  await expect(page.getByRole('heading', { name: 'Outcome probabilities' })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/Δ playoffs/)).toBeVisible();
  await expect(page.getByText(/sampling noise only/)).toBeVisible();
  expect(errors).toEqual([]);
});

test('team, player and comparison pages render with honest missing-data handling', async ({ page }) => {
  const errors = watch(page);
  await page.goto('/#/teams');
  await page.getByRole('link', { name: 'Harbour Mariners' }).first().click();
  await expect(page.getByRole('heading', { name: 'Harbour Mariners' })).toBeVisible();
  await page.getByRole('tab', { name: 'Strength ratings' }).click();
  await expect(page.getByRole('img', { name: 'Elo rating over time' })).toBeVisible();
  await page.getByRole('tab', { name: 'Analytics' }).click();
  await expect(page.getByText('unavailable').first()).toBeVisible();
  await page.goto('/#/players');
  await page.getByRole('link').filter({ hasText: /demo\)/ }).first().click();
  await expect(page.getByText(/no player-level data/)).toBeVisible();
  await expect(page.getByRole('heading', { name: /Position-relative percentiles/ })).toBeVisible();
  await page.goto('/#/compare');
  await expect(page.getByRole('heading', { name: /Radar/ })).toBeVisible();
  await page.getByRole('tab', { name: 'Teams' }).click();
  await expect(page.getByRole('img', { name: 'Team comparison radar' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('position rankings expose their methodology', async ({ page }) => {
  await page.goto('/#/players');
  await page.getByRole('tab', { name: 'Position rankings' }).click();
  await expect(page.getByText('Methodology')).toBeVisible();
  await expect(page.getByText(/Scrum contribution cannot be isolated/)).toBeVisible();
  await page.getByRole('tab', { name: /My tier list/ }).click();
  await expect(page.getByText(/your opinion/)).toBeVisible();
});

test('rankings keep official and internal ratings separate; predictions show evaluation', async ({ page }) => {
  await page.goto('/#/rankings');
  await expect(page.getByText(/No official World Rugby rankings are ingested/)).toBeVisible();
  await expect(page.getByRole('heading', { name: /Internal Elo ratings \(unofficial\)/ })).toBeVisible();
  await page.goto('/#/predictions');
  await page.getByRole('tab', { name: 'Model performance' }).click();
  await expect(page.getByText(/Walk-forward backtest/)).toBeVisible();
  await expect(page.getByRole('heading', { name: /Calibration/ })).toBeVisible();
});

test('history labels curated entries unverified; games record a streak', async ({ page }) => {
  await page.goto('/#/history');
  await expect(page.getByText(/curated from general knowledge and marked unverified/)).toBeVisible();
  await page.goto('/#/games');
  await page.locator('button.option').first().click();
  await expect(page.getByText(/Correct\.|Not quite/)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/Streak/)).toBeVisible();
  await page.getByRole('tab', { name: 'Pick’em' }).click();
  await expect(page.getByText(/no cash, prize or wagering/)).toBeVisible();
});

test('favourite a team and see it in My Team', async ({ page }) => {
  await page.goto('/#/competitions?comp=comp:demo-league');
  await page.getByRole('button', { name: /Add Harbour Mariners to favourites/ }).click();
  await page.goto('/#/my-team');
  await expect(page.getByRole('heading', { name: 'Harbour Mariners' })).toBeVisible();
  await expect(page.getByText('Season outlook')).toBeVisible();
});

test.describe('responsive layout', () => {
  for (const [name, size] of [['phone', { width: 375, height: 800 }], ['tablet', { width: 820, height: 1000 }]] as const) {
    test(`no horizontal page scroll on ${name}`, async ({ page }) => {
      await page.setViewportSize(size);
      for (const route of ['/', '/#/scores', '/#/competitions', '/#/predictions', '/#/about']) {
        await page.goto(route);
        await page.waitForSelector('main .card, main h1');
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow, `${route} on ${name}`).toBeLessThanOrEqual(1);
      }
    });
  }
});
