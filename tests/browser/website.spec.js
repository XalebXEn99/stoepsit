import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { visibleReleases } from '../../catalogue.mjs';

const catalogue = JSON.parse(await readFile(new URL('../../data/releases.json', import.meta.url), 'utf8'));
const releases = visibleReleases(catalogue.releases);
const songs = visibleReleases(catalogue.songs);

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
});

test('real catalogue, carousel controls, filters, and platform links', async ({ page }) => {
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
  await expect(page.locator('.deezer-card')).toHaveAttribute('href', 'https://www.deezer.com/artist/200889577');
  await expect(page.locator('.tidal-card')).toHaveAttribute('href', 'https://tidal.com/artist/37263666');
  expect(errors).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('updated branding, SVG decoration, creator credit, hidden scrollbar and complete artwork', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.release-card')).toHaveCount(songs.length);
  await expect(page.locator('#hero-heading')).toHaveText('Pure Stoepsit.Pure Stone.');
  await expect(page.locator('.hero-description')).toHaveText('New sounds. Familiar feelings.');
  await expect(page.locator('.ticker')).toHaveCount(0);
  await expect(page.locator('.creator-credit a')).toHaveAttribute('href', 'https://github.com/XalebXEn99');
  expect(await page.locator('.listen-asterisk').evaluate(node => node.namespaceURI)).toBe('http://www.w3.org/2000/svg');
  expect(await page.locator('body').textContent()).not.toMatch(/[\u{1F000}-\u{1FAFF}\u2700-\u27BF\uFE0F]/u);
  expect(await page.locator('html').evaluate(node => getComputedStyle(node).scrollbarWidth)).toBe('none');
  await page.mouse.move(10, 400);
  await page.mouse.wheel(0, 500);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(100);
  const loaded = await page.locator('.card-art').evaluateAll(async images => {
    images.forEach(image => { image.loading = 'eager'; });
    await Promise.all(images.map(image => image.decode()));
    return images.filter(image => image.naturalWidth > 0).length;
  });
  expect(loaded).toBe(songs.length);
});

test('Stoepsit Hour is the default, the slider cycles themes, and dark mode keeps mobile surfaces readable', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.clock.install({ time: new Date(2026, 10, 4, 13, 0) });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'stoepsit');
  await expect(page.locator('html')).toHaveAttribute('data-hour', 'evening');
  await expect(page.locator('#hour-bar')).toBeVisible();
  await expect(page.locator('#hour-bar [data-hour="evening"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#hour-status')).toHaveCount(0);
  await expect(page.locator('.release-sticker')).toHaveCount(0);
  await expect(page.locator('#theme-toggle')).toHaveAttribute('aria-label', 'Switch to light mode');
  await page.locator('#theme-toggle').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.locator('#hour-bar')).toBeHidden();
  await page.locator('#theme-toggle').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('#theme-toggle')).toHaveAttribute('aria-label', 'Switch to Stoepsit Hour');
  await expect(page.locator('#theme-icon')).toHaveAttribute('href', '#i-moon');
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#141c17');
  await expect(page.locator('.release-card')).toHaveCount(songs.length);
  const contrast = await page.evaluate(() => {
    const rgb = value => value.match(/[\d.]+/g).slice(0, 3).map(Number);
    const luminance = color => rgb(color).map(channel => {
      const value = channel / 255;
      return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
    }).reduce((total, value, index) => total + value * [.2126, .7152, .0722][index], 0);
    return [...document.querySelectorAll('.hero-description, .preview-note, .card-meta, .platform-card small, .creator-credit')].map(node => {
      let surface = node;
      while (getComputedStyle(surface).backgroundColor === 'rgba(0, 0, 0, 0)') surface = surface.parentElement;
      const foreground = luminance(getComputedStyle(node).color);
      const background = luminance(getComputedStyle(surface).backgroundColor);
      return (Math.max(foreground, background) + .05) / (Math.min(foreground, background) + .05);
    });
  });
  expect(Math.min(...contrast)).toBeGreaterThanOrEqual(4.5);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  expect(await page.evaluate(() => localStorage.getItem('stoepsit-theme'))).toBe('dark');
  await page.locator('#theme-toggle').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'stoepsit');
  for (const hour of ['day', 'evening', 'night']) {
    await page.locator(`#hour-bar [data-hour="${hour}"]`).click();
    await expect(page.locator('html')).toHaveAttribute('data-hour', hour);
  }
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.locator('html')).toHaveAttribute('data-hour', 'night');
  await page.locator('#hour-bar [data-hour="auto"]').click();
  await page.locator('#theme-toggle').click();
  await page.locator('#theme-toggle').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.locator('#cover-play').click();
  await expect(page.locator('#player')).toBeVisible();
  await expect(page.locator('#player-toggle')).toHaveCSS('color', 'rgb(245, 242, 233)');
  await page.locator('#player-close').click();
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await page.locator('.site-header').evaluate(node => [...node.querySelectorAll('a, button')].every(child => {
      const rect = child.getBoundingClientRect();
      return getComputedStyle(child).display === 'none' || rect.right <= innerWidth;
    }))).toBe(true);
  }
});

test('theme storage failures are explicit and do not prevent the toggle working', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    Storage.prototype.getItem = () => { throw new Error('Storage blocked for test'); };
    Storage.prototype.setItem = () => { throw new Error('Storage blocked for test'); };
  });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.locator('#theme-toggle').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.locator('#toast')).toContainText('could not save the preference');
  expect(errors).toEqual([]);
});

test('new visitors land on Evening and Stoepsit Hour follows the clock once night arrives', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 4, 23, 59) });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('html')).toHaveAttribute('data-hour', 'evening');
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#c9472a');
  expect(await page.evaluate(() => localStorage.getItem('stoepsit-hour'))).toBeNull();
  await page.clock.fastForward('02:00');
  await expect(page.locator('html')).toHaveAttribute('data-hour', 'night');
  await expect(page.locator('#hour-bar [data-hour="auto"]')).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => localStorage.getItem('stoepsit-hour'))).toBe('auto');
  await page.clock.fastForward('06:00:00');
  await expect(page.locator('html')).toHaveAttribute('data-hour', 'day');
});

test('songs switch between tile and list views and the band introduction reflects the catalogue', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.release-card')).toHaveCount(songs.length);
  await expect(page.locator('.preview-note')).toHaveText('Press play for a free Spotify preview.');
  await expect(page.getByText('Start with something new.')).toHaveCount(0);
  await expect(page.locator('#release-grid')).not.toHaveClass(/is-list/);
  await page.getByRole('button', { name: 'List view', exact: true }).click();
  await expect(page.locator('#release-grid')).toHaveClass(/is-list/);
  await expect(page.getByRole('button', { name: 'List view', exact: true })).toHaveAttribute('aria-pressed', 'true');
  const [cardHeight, cardWidth] = await page.locator('.release-card').first().evaluate(node => [node.offsetHeight, node.offsetWidth]);
  expect(cardHeight).toBeLessThan(cardWidth / 2);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.locator('#release-grid')).toHaveClass(/is-list/);
  await page.getByRole('button', { name: 'Tile view', exact: true }).click();
  await expect(page.locator('#release-grid')).not.toHaveClass(/is-list/);
  const genres = new Set(songs.map(song => song.genre).filter(Boolean));
  await expect(page.locator('.about-copy')).toContainText('independent South African band');
  await expect(page.locator('#stat-songs')).toHaveText(String(songs.length));
  await expect(page.locator('#stat-genres')).toHaveText(String(genres.size));
  await expect(page.locator('#genre-tags li')).toHaveCount(genres.size);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('refresh always starts at the top while section links still work', async ({ page }) => {
  await page.goto('/?visit=test#music', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.release-card')).toHaveCount(songs.length);
  await page.locator('#music').scrollIntoViewIfNeeded();
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(100);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.locator('.release-card')).toHaveCount(songs.length);
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
  expect(new URL(page.url()).hash).toBe('');
  expect(new URL(page.url()).search).toBe('?visit=test');
  await page.locator('a[href="#music"]:visible').filter({ hasNotText: 'Skip' }).first().click();
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(100);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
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
  await expect.poll(() => page.locator('.vinyl-motion').evaluate(node => getComputedStyle(node).animationName)).toBe('vinyl-reveal');
  const positions = await page.locator('.vinyl-motion').evaluate(async node => {
    const animation = node.getAnimations()[0];
    animation.pause();
    await animation.ready;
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
