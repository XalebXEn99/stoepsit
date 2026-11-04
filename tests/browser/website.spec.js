import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { visibleReleases } from '../../catalogue.mjs';

const catalogue = JSON.parse(await readFile(new URL('../../data/releases.json', import.meta.url), 'utf8'));
const releases = visibleReleases(catalogue.releases);
const songs = visibleReleases(catalogue.songs);

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test('real catalogue, carousel controls, filters, pagination, and platform links', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#featured-title')).toHaveText(releases[0].title);
  await expect(page.locator('.release-card')).toHaveCount(songs.length);
  await expect(page.locator('#release-count')).toHaveText(String(songs.length));
  await expect(page.locator('.carousel-dot')).toHaveCount(3);
  await page.getByRole('button', { name: 'Next release', exact: true }).click();
  await expect(page.locator('#featured-title')).toHaveText(releases[1].title);
  await page.getByRole('button', { name: 'Previous release', exact: true }).click();
  await expect(page.locator('#featured-title')).toHaveText(releases[0].title);
  await page.getByRole('button', { name: `Show release 3: ${releases[2].title}`, exact: true }).click();
  await expect(page.locator('#featured-title')).toHaveText(releases[2].title);
  await page.locator('#featured').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#featured-title')).toHaveText(releases[0].title);
  await page.locator('#search').fill('  marching orders  ');
  await expect(page.locator('.release-card')).toHaveCount(1);
  await expect(page.locator('.release-card h3')).toHaveText('Marching Orders');
  await page.locator('#search').fill('a-song-that-does-not-exist');
  await expect(page.locator('#catalogue-status')).toContainText('No releases');
  await page.locator('#search').fill('');
  await page.locator('#year-filter').selectOption('2025');
  await expect(page.locator('.release-card').first().locator('.card-meta')).toContainText('2025');
  await page.locator('#year-filter').selectOption('all');
  await page.getByRole('button', { name: 'EPs & albums', exact: true }).click();
  const albumCount = songs.filter(release => release.type !== 'Single').length;
  await expect(page.locator('.release-card')).toHaveCount(albumCount);
  await expect(page.locator('.spotify-card')).toHaveAttribute('href', catalogue.artist.spotifyPlaylistUrl);
  await expect(page.locator('.apple-card')).toHaveAttribute('href', catalogue.artist.appleMusicUrl);
  expect(errors).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('Spotify previews play on click, advance through the top three, and close cleanly', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#player')).toBeHidden();
  await expect(page.locator('#cover-play')).toBeVisible();
  await page.locator('#cover-play').click();
  await expect(page.locator('#player')).toBeVisible();
  await expect(page.locator('#player-title')).toHaveText(releases[0].title);
  await expect(page.locator('#featured-cover')).toHaveAttribute('src', releases[0].cover);
  await expect(page.locator('#vinyl-label-cover')).toHaveAttribute('src', releases[0].cover);
  await expect(page.locator('#player-source')).toHaveText('Spotify PREVIEW');
  await expect(page.locator('#preview-audio')).toHaveAttribute('src', /https:\/\/p\.scdn\.co\/mp3-preview\//);
  await expect.poll(() => page.evaluate(() => document.querySelector('#player-progress').value), { timeout: 20000 }).not.toBe('0');
  await page.getByRole('button', { name: 'Pause preview', exact: true }).click();
  await expect(page.locator('#player-toggle')).toHaveAttribute('aria-label', 'Play preview');
  await page.locator('#player-toggle').click();
  await expect(page.locator('#player-toggle')).toHaveAttribute('aria-label', 'Pause preview');
  await page.locator('#player-progress').evaluate(node => {
    node.value = String(Number(node.max) - .25);
    node.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await expect(page.locator('#player-title')).toHaveText(releases[1].title);
  await expect(page.locator('#featured-title')).toHaveText(releases[1].title);
  await expect(page.locator('#featured-cover')).toHaveAttribute('src', releases[1].cover);
  await expect(page.locator('#vinyl-label-cover')).toHaveAttribute('src', releases[1].cover);
  await page.getByRole('button', { name: 'Next preview', exact: true }).click();
  await expect(page.locator('#player-title')).toHaveText(releases[2].title);
  await expect(page.locator('#featured-title')).toHaveText(releases[2].title);
  await expect(page.locator('#vinyl-label-cover')).toHaveAttribute('src', releases[2].cover);
  await expect(page.locator('#player-next')).toBeDisabled();
  await page.getByRole('button', { name: 'Close preview player', exact: true }).click();
  await expect(page.locator('#player')).toBeHidden();
  const older = songs.find(song => song.title === 'Precious');
  await page.locator('#search').fill('Precious');
  await page.locator('.card-play').click();
  await expect(page.locator('#player-title')).toHaveText(older.title);
  await expect(page.locator('#featured-cover')).toHaveAttribute('src', older.cover);
  await expect(page.locator('#vinyl-label-cover')).toHaveAttribute('src', older.cover);
  await page.getByRole('button', { name: 'Close preview player', exact: true }).click();
});

test('reduced motion disables automatic movement and supports keyboard navigation', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#featured-title')).toHaveText(releases[0].title);
  await expect(page.locator('#carousel-auto')).toHaveAttribute('aria-label', 'Start automatic carousel');
  expect(await page.locator('.vinyl').evaluate(node => getComputedStyle(node).animationName)).toBe('none');
  expect(await page.locator('.vinyl-motion').evaluate(node => node.getAnimations().length)).toBe(0);
  await page.locator('#featured').focus();
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('#featured-title')).toHaveText(releases[2].title);
  expect(await page.locator('.vinyl-motion').evaluate(node => node.getAnimations().length)).toBe(0);
});

test('vinyl slides substantially out and in, pops on slide changes, and introduces the artist clearly', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#featured-title')).toHaveText(releases[0].title);
  await expect(page.locator('.vinyl-motion')).not.toHaveClass(/changing/);
  const positions = await page.locator('.vinyl-motion').evaluate(node => {
    const animation = node.getAnimations()[0];
    animation.pause();
    const width = node.getBoundingClientRect().width;
    animation.currentTime = 2200;
    const tucked = new DOMMatrix(getComputedStyle(node).transform).m41;
    animation.currentTime = 5500;
    const extended = new DOMMatrix(getComputedStyle(node).transform).m41;
    return { distance: extended - tucked, width };
  });
  expect(positions.distance).toBeGreaterThan(positions.width * .3);
  await page.getByRole('button', { name: 'Next release', exact: true }).click();
  await expect(page.locator('.vinyl-motion')).toHaveClass(/changing/);
  expect(await page.locator('.vinyl-motion').evaluate(node => getComputedStyle(node).animationName)).toBe('vinyl-pop');
  await expect(page.locator('.vinyl-motion')).not.toHaveClass(/changing/);
  await expect(page.locator('#about-heading')).toHaveText('This isStoepsit Stone.');
  await expect(page.getByText('Made to', { exact: false })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('failed catalogue is explicit and retry restores music', async ({ page }) => {
  await page.route('**/data/releases.json*', route => route.fulfill({ status: 503, body: 'Unavailable' }));
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#catalogue-error')).toBeVisible();
  await expect(page.locator('#featured-title')).toHaveText('The music is waiting.');
  await page.unroute('**/data/releases.json*');
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(page.locator('#catalogue-error')).toBeHidden();
  await expect(page.locator('.release-card')).toHaveCount(songs.length);
});

test('fresh catalogue adds a release automatically and never shows future releases', async ({ page }) => {
  const newest = { ...releases[0], id: 9999999001, cover: undefined, title: 'A Brand New Stone', releaseDate: new Date().toISOString() };
  const future = { ...newest, id: 9999999002, title: 'Not Out Yet', releaseDate: '2099-01-01T00:00:00Z' };
  await page.route('**/data/releases.json*', route => route.fulfill({ json: { ...catalogue, releases: [future, newest, ...catalogue.releases], songs: [future, newest, ...catalogue.songs] } }));
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#featured-title')).toHaveText(newest.title);
  await expect(page.locator('#release-count')).toHaveText(String(songs.length + 1));
  await expect(page.getByText(future.title, { exact: true })).toHaveCount(0);
});
