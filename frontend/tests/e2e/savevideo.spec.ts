import { expect, test } from '@playwright/test';

test.describe('SaveVideo downloader journey', () => {
  test('renders the homepage, validates URLs, and downloads through the mock provider', async ({
    page,
  }) => {
    await page.goto('/');

    // Homepage loads with keyword-first heading
    await expect(page.getByRole('heading', { name: /Save Video\./i })).toBeVisible();
    const input = page.getByLabel('Media URL');
    await expect(input).toBeVisible();
    await expect(page.getByRole('button', { name: 'Paste URL from clipboard' })).toBeVisible();

    // Invalid URL shows honest validation
    await input.fill('not-a-valid-url');
    await expect(page.getByText('Enter a valid URL starting with https:// or http://')).toBeVisible();

    // Live platform detection and clear button
    await input.fill('https://www.instagram.com/reel/DgosNuMK6SK/');
    await expect(page.getByText('Platform: Instagram')).toBeVisible();
    await page.getByLabel('Clear URL').click();
    await expect(input).toHaveValue('');

    // Mock provider round-trip: inspect then download
    await input.fill('https://demo.savevideo.dev/video/ocean-timelapse');
    await page.getByRole('button', { name: 'Download', exact: true }).click();
    await expect(
      page.getByRole('heading', { name: /Pacific Coast Aerial Timelapse/i }),
    ).toBeVisible();

    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download 1080p' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toContain('pacific-coast-aerial-timelapse');
    await expect(page.getByText(/Downloaded pacific-coast-aerial-timelapse/i)).toBeVisible();

    // SSRF-blocked URL is rejected honestly
    await input.fill('http://127.0.0.1:4000/api/v1/health');
    await page.getByRole('button', { name: 'Download', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText('SSRF BLOCKED');
  });
});
