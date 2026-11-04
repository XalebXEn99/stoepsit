import { validateCatalogue, visibleReleases, filterReleases } from './catalogue.mjs';

document.documentElement.classList.add('js');
if (performance.getEntriesByType('navigation')[0]?.type === 'reload') {
  history.scrollRestoration = 'manual';
  history.replaceState(history.state, '', location.pathname + location.search);
  const resetScroll = () => window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  resetScroll();
  window.addEventListener('pageshow', resetScroll, { once: true });
}
const $ = id => document.getElementById(id);
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const state = { releases: [], songs: [], featured: [], slide: 0, type: 'all', year: 'all', query: '', view: 'tiles' };
const audio = new Audio();
audio.id = 'preview-audio';
audio.hidden = true;
document.body.append(audio);
audio.preload = 'none';
let currentRelease = null;
let playbackQueue = [];
let autoplay = !reducedMotion.matches;
let hovering = false;
let focused = false;
let loading = false;
let toastTimeout;
const dateFormat = new Intl.DateTimeFormat('en-ZA', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.classList.add('icon');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `#i-${name}`);
  svg.append(use);
  return svg;
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function externalLink(url, className, label) {
  const link = element('a', className);
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.setAttribute('aria-label', label);
  return link;
}

function streamingLinks(release) {
  const links = document.createDocumentFragment();
  for (const [platform, url, name] of [
    ['spotify', release.spotifyUrl, 'Find on Spotify'],
    ['apple', release.appleMusicUrl, 'Apple Music']
  ]) {
    const link = externalLink(url, 'stream-link', `${name}: ${release.title} (opens in a new tab)`);
    link.append(icon(platform), element('span', '', name));
    links.append(link);
  }
  return links;
}

function announce(message) {
  $('toast').textContent = message;
  $('toast').hidden = false;
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => { $('toast').hidden = true; }, 6500);
}

function imageError(event) {
  const image = event.currentTarget;
  image.alt = image.alt || 'Release artwork unavailable';
  image.classList.add('image-unavailable');
}

function updateAutoControl() {
  $('carousel-auto').setAttribute('aria-label', autoplay ? 'Pause automatic carousel' : 'Start automatic carousel');
  $('carousel-auto').replaceChildren(icon(autoplay ? 'pause' : 'play'));
  $('slide-announcement').setAttribute('aria-live', autoplay ? 'off' : 'polite');
}

function renderFeatured(manual = false) {
  if (!state.featured.length) return;
  $('slide-announcement').setAttribute('aria-live', manual || !autoplay ? 'polite' : 'off');
  const previewing = currentRelease && !$('player').hidden;
  const release = previewing ? currentRelease : state.featured[state.slide];
  const back = state.featured[(state.slide + 1) % state.featured.length];
  $('featured-title').textContent = release.title;
  $('featured-meta').textContent = `${previewing ? 'Now previewing · ' : state.slide === 0 ? 'Latest release · ' : ''}${release.type} · ${dateFormat.format(new Date(release.releaseDate))}`;
  $('featured-counter').textContent = previewing && !state.featured.some(item => item.id === release.id) ? 'PREVIEW' : `${String(state.slide + 1).padStart(2, '0')} / ${String(state.featured.length).padStart(2, '0')}`;
  $('featured-cover').src = release.cover ?? release.artwork;
  $('vinyl-label-cover').src = release.cover ?? release.artwork;
  $('featured-cover').alt = `${release.title} cover artwork`;
  $('featured-cover').classList.remove('changing');
  $('vinyl-motion').classList.remove('changing');
  requestAnimationFrame(() => {
    if (!reducedMotion.matches) {
      $('featured-cover').classList.add('changing');
      $('vinyl-motion').classList.add('changing');
    }
  });
  $('back-cover').src = previewing ? release.cover ?? release.artwork : back.cover ?? back.artwork;
  $('cover-play').hidden = !release.previewUrl;
  $('cover-play').dataset.releaseId = String(release.id);
  $('featured-links').replaceChildren(streamingLinks(release));
  for (const [index, dot] of [...$('carousel-dots').children].entries()) {
    dot.setAttribute('aria-current', String(index === state.slide));
  }
  updatePlayButtons();
}

function moveSlide(direction, manual = true) {
  if (!state.featured.length) return;
  state.slide = (state.slide + direction + state.featured.length) % state.featured.length;
  if (manual && currentRelease && !$('player').hidden) playRelease(state.featured[state.slide]);
  renderFeatured(manual);
}

function renderDots() {
  const dots = state.featured.map((release, index) => {
    const button = element('button', 'carousel-dot');
    button.setAttribute('aria-label', `Show release ${index + 1}: ${release.title}`);
    button.addEventListener('click', () => moveSlide(index - state.slide));
    return button;
  });
  $('carousel-dots').replaceChildren(...dots);
  for (const id of ['carousel-prev', 'carousel-next', 'carousel-auto']) {
    $(id).disabled = state.featured.length < 2;
  }
}

function releaseCard(release, index) {
  const card = element('article', 'release-card');
  card.style.setProperty('--delay', `${Math.min(index % 12, 7) * 35}ms`);
  const artWrap = element('div', 'card-art-wrap');
  const artLink = externalLink(release.appleMusicUrl, '', `Listen to ${release.title} on Apple Music (opens in a new tab)`);
  const art = element('img', 'card-art');
  art.src = release.cover ?? release.artwork;
  art.alt = `${release.title} cover artwork`;
  art.width = 600;
  art.height = 600;
  art.loading = 'lazy';
  art.decoding = 'async';
  art.addEventListener('error', imageError);
  artLink.append(art);
  artWrap.append(artLink);
  if (release.id === state.releases[0]?.id) artWrap.append(element('span', 'card-badge', 'LATEST RELEASE'));
  if (release.previewUrl) {
    const play = element('button', 'icon-button card-play');
    play.dataset.releaseId = String(release.id);
    play.setAttribute('aria-label', `Play preview of ${release.title}`);
    play.append(icon('play'));
    play.addEventListener('click', () => playRelease(release));
    artWrap.append(play);
  }
  const meta = element('p', 'card-meta', `${release.type} · ${release.releaseDate.slice(0, 4)}`);
  const title = element('h3');
  const titleLink = externalLink(release.appleMusicUrl, '', `Listen to ${release.title} on Apple Music (opens in a new tab)`);
  titleLink.textContent = release.title;
  title.append(titleLink);
  const links = element('div', 'card-links');
  links.append(streamingLinks(release));
  const number = element('span', 'card-index', String(index + 1).padStart(2, '0'));
  number.setAttribute('aria-hidden', 'true');
  card.append(number, artWrap, meta, title, links);
  return card;
}

function setView(view, persist = true) {
  state.view = view === 'list' ? 'list' : 'tiles';
  $('release-grid').classList.toggle('is-list', state.view === 'list');
  for (const button of document.querySelectorAll('.view-option')) {
    button.setAttribute('aria-pressed', String(button.dataset.view === state.view));
  }
  if (!persist) return;
  try {
    localStorage.setItem('stoepsit-view', state.view);
  } catch (error) {
    console.warn('Song layout preference could not be saved:', error);
  }
}

function renderAbout() {
  const counts = new Map();
  for (const song of state.songs) {
    if (song.genre) counts.set(song.genre, (counts.get(song.genre) ?? 0) + 1);
  }
  const genres = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([genre]) => genre);
  const since = state.songs.reduce((first, song) => (song.releaseDate < first ? song.releaseDate : first), state.songs[0].releaseDate);
  $('stat-songs').textContent = String(state.songs.length);
  $('stat-genres').textContent = String(genres.length);
  $('stat-since').textContent = since.slice(0, 4);
  $('about-stats').hidden = false;
  $('genre-tags').replaceChildren(...genres.map(genre => element('li', '', genre)));
}

function renderCatalogue() {
  const filtered = filterReleases(state.songs, state);
  $('release-grid').replaceChildren(...filtered.map(releaseCard));
  $('showing-count').textContent = `${filtered.length} songs · ${state.releases.length} releases · newest first`;
  $('catalogue-status').textContent = !filtered.length ? 'No releases here yet. Try another filter or song title.' : '';
  updatePlayButtons();
}

function applyFilters() {
  renderCatalogue();
}

function updatePlayButtons() {
  const playing = currentRelease && !audio.paused;
  for (const button of document.querySelectorAll('[data-release-id]')) {
    const active = Boolean(playing && Number(button.dataset.releaseId) === currentRelease.id);
    const release = [...state.releases, ...state.songs].find(item => item.id === Number(button.dataset.releaseId));
    button.replaceChildren(icon(active ? 'pause' : 'play'));
    button.classList.toggle('is-playing', active);
    button.setAttribute('aria-label', `${active ? 'Pause' : 'Play'} preview of ${release?.title ?? 'release'}`);
  }
  $('player-toggle').replaceChildren(icon(playing ? 'pause' : 'play'));
  $('player-toggle').setAttribute('aria-label', playing ? 'Pause preview' : 'Play preview');
  $('player-next').disabled = !playbackQueue.length;
}

async function playRelease(release, { fromQueue = false } = {}) {
  if (!release.previewUrl) return;
  if (currentRelease?.id === release.id && !audio.paused) {
    audio.pause();
    return;
  }
  if (currentRelease?.id !== release.id) {
    audio.pause();
    currentRelease = release;
    audio.src = release.previewUrl;
    $('player-title').textContent = release.title;
    $('player-art').src = release.cover ?? release.artwork;
    $('player-full').href = release.previewSource === 'Spotify' ? release.spotifyUrl : release.appleMusicUrl;
    $('player-source').textContent = `${release.previewSource ?? 'Apple Music'} PREVIEW`;
    $('player-progress').value = '0';
    $('player-progress').max = '30';
    $('player-time').textContent = '0:00 / 0:30';
  }
  if (!fromQueue) {
    const index = state.featured.findIndex(item => item.id === release.id);
    playbackQueue = index < 0 ? [] : state.featured.slice(index + 1);
  }
  $('player').hidden = false;
  const featuredIndex = state.featured.findIndex(item => item.id === release.id);
  if (featuredIndex >= 0) state.slide = featuredIndex;
  renderFeatured();
  try {
    await audio.play();
  } catch (error) {
    if (error.name === 'AbortError') return;
    console.error('Unable to play music preview:', error);
    announce('This preview is unavailable right now. Use Apple Music or Spotify to hear the song.');
    updatePlayButtons();
  }
}

function nextPreview() {
  const next = playbackQueue.shift();
  if (!next) { updatePlayButtons(); return; }
  const index = state.featured.findIndex(release => release.id === next.id);
  if (index >= 0) state.slide = index;
  playRelease(next, { fromQueue: true });
}

function clock(seconds) {
  const rounded = Math.max(0, Math.floor(seconds || 0));
  return `${Math.floor(rounded / 60)}:${String(rounded % 60).padStart(2, '0')}`;
}

for (const event of ['play', 'pause', 'ended']) audio.addEventListener(event, updatePlayButtons);
audio.addEventListener('ended', nextPreview);
audio.addEventListener('error', () => {
  console.error('Music preview failed to load:', audio.error?.message);
  announce('This preview could not load. The full release is still available on your streaming app.');
  updatePlayButtons();
});
audio.addEventListener('loadedmetadata', () => {
  if (Number.isFinite(audio.duration)) $('player-progress').max = String(audio.duration);
});
audio.addEventListener('timeupdate', () => {
  $('player-progress').value = String(audio.currentTime);
  $('player-time').textContent = `${clock(audio.currentTime)} / ${clock(Number.isFinite(audio.duration) ? audio.duration : 30)}`;
});
$('player-toggle').addEventListener('click', () => { if (currentRelease) playRelease(currentRelease); });
$('player-next').addEventListener('click', nextPreview);
$('player-close').addEventListener('click', () => {
  audio.pause();
  playbackQueue = [];
  $('player').hidden = true;
  renderFeatured();
  document.querySelector(`[data-release-id="${currentRelease?.id}"]`)?.focus({ preventScroll: true });
});
$('player-progress').addEventListener('input', event => {
  if (Number.isFinite(audio.duration)) audio.currentTime = Number(event.target.value);
});
$('cover-play').addEventListener('click', () => playRelease(currentRelease && !$('player').hidden ? currentRelease : state.featured[state.slide]));
$('carousel-prev').addEventListener('click', () => moveSlide(-1));
$('carousel-next').addEventListener('click', () => moveSlide(1));
$('carousel-auto').addEventListener('click', () => { autoplay = !autoplay; updateAutoControl(); });
$('vinyl-motion').addEventListener('animationend', event => {
  if (event.animationName === 'vinyl-pop') $('vinyl-motion').classList.remove('changing');
});
$('featured').addEventListener('mouseenter', () => { hovering = true; });
$('featured').addEventListener('mouseleave', () => { hovering = false; });
$('featured').addEventListener('focusin', () => { focused = true; });
$('featured').addEventListener('focusout', event => { focused = $('featured').contains(event.relatedTarget); });
$('featured').addEventListener('keydown', event => {
  if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
  event.preventDefault();
  moveSlide(event.key === 'ArrowRight' ? 1 : -1);
});
let touchStart = null;
$('hero-stage').addEventListener('touchstart', event => { touchStart = event.changedTouches[0].clientX; }, { passive: true });
$('hero-stage').addEventListener('touchend', event => {
  if (touchStart === null) return;
  const distance = event.changedTouches[0].clientX - touchStart;
  if (Math.abs(distance) > 50) moveSlide(distance < 0 ? 1 : -1);
  touchStart = null;
}, { passive: true });
setInterval(() => {
  if (autoplay && !hovering && !focused && !document.hidden && $('player').hidden) moveSlide(1, false);
}, 8000);
reducedMotion.addEventListener('change', () => {
  autoplay = !reducedMotion.matches;
  updateAutoControl();
});
updateAutoControl();

for (const button of document.querySelectorAll('.filter')) {
  button.addEventListener('click', () => {
    state.type = button.dataset.type;
    for (const filter of document.querySelectorAll('.filter')) {
      const active = filter === button;
      filter.classList.toggle('active', active);
      filter.setAttribute('aria-pressed', String(active));
    }
    applyFilters();
  });
}
$('search').addEventListener('input', event => { state.query = event.target.value; applyFilters(); });
$('year-filter').addEventListener('change', event => { state.year = event.target.value; applyFilters(); });
for (const button of document.querySelectorAll('.view-option')) {
  button.addEventListener('click', () => setView(button.dataset.view));
}
try {
  setView(localStorage.getItem('stoepsit-view'), false);
} catch (error) {
  console.warn('Song layout preference cannot be read from this browser:', error);
  setView('tiles', false);
}

async function loadCatalogue(refresh = false) {
  if (loading) return;
  loading = true;
  $('retry').disabled = true;
  try {
    const response = await fetch(new URL(`./data/releases.json${refresh ? `?t=${Date.now()}` : ''}`, import.meta.url), {
      cache: 'no-cache', signal: AbortSignal.timeout(15000)
    });
    if (!response.ok) throw new Error(`Catalogue request failed (${response.status}).`);
    const data = validateCatalogue(await response.json());
    const previousId = state.featured[state.slide]?.id;
    state.releases = visibleReleases(data.releases);
    if (!state.releases.length) throw new Error('No published releases found.');
    state.songs = visibleReleases(data.songs ?? data.releases);
    state.featured = state.releases.slice(0, 3);
    state.slide = Math.max(0, state.featured.findIndex(release => release.id === previousId));
    $('release-count').textContent = String(state.songs.length);
    const years = [...new Set(state.releases.map(release => release.releaseDate.slice(0, 4)))];
    $('year-filter').replaceChildren(new Option('All years', 'all'), ...years.map(year => new Option(year, year)));
    if (!years.includes(state.year)) state.year = 'all';
    $('year-filter').value = state.year;
    $('updated-at').textContent = `Catalogue checked ${dateFormat.format(new Date(data.updatedAt))}`;
    renderAbout();
    $('catalogue-error').hidden = true;
    renderDots();
    renderFeatured();
    renderCatalogue();
    if (refresh && previousId && previousId !== state.featured[0].id) {
      announce('The catalogue has been refreshed. Explore the latest releases.');
    }
  } catch (error) {
    console.error('Unable to load the artist catalogue:', error);
    if (!state.releases.length) {
      $('catalogue-error').hidden = false;
      $('catalogue-status').textContent = 'The catalogue is temporarily unavailable.';
      $('featured-title').textContent = 'The music is waiting.';
      $('featured-meta').textContent = 'LISTEN ON YOUR FAVOURITE APP BELOW';
      for (const id of ['carousel-prev', 'carousel-next', 'carousel-auto']) $(id).disabled = true;
    } else {
      announce('The catalogue refresh failed. Your loaded releases are still here.');
    }
  } finally {
    loading = false;
    $('retry').disabled = false;
  }
}
$('retry').addEventListener('click', () => loadCatalogue(true));
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) loadCatalogue(true);
});
$('copyright-year').textContent = String(new Date().getFullYear());
const revealObserver = new IntersectionObserver(entries => {
  for (const entry of entries) {
    if (entry.isIntersecting) {
      entry.target.classList.add('is-visible');
      revealObserver.unobserve(entry.target);
    }
  }
}, { threshold: .12 });
document.querySelectorAll('.reveal').forEach(node => revealObserver.observe(node));
for (const id of ['featured-cover', 'vinyl-label-cover', 'back-cover', 'player-art']) $(id).addEventListener('error', imageError);
loadCatalogue();
