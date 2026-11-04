import { readFile, writeFile, mkdir, access } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { ARTIST_ID, ARTIST_NAME, APPLE_ARTIST, SPOTIFY_PLAYLIST, SPOTIFY_ARTIST, SPOTIFY_ARTIST_ID, normalizeReleases, normalizeSongs, musicTitle, validateCatalogue } from '../catalogue.mjs';

const destination = new URL('../data/releases.json', import.meta.url);
const limit = 200;
const run = promisify(execFile);

async function request(url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}: ${url}`);
    return Buffer.from(await response.arrayBuffer());
  } catch (error) {
    console.warn(`Retrying ${new URL(url).hostname} with curl: ${error.message}`);
    const { stdout } = await run('curl', ['--fail', '--location', '--silent', '--show-error', '--connect-timeout', '10', '--max-time', '45', '--retry', '2', url], {
      encoding: 'buffer', maxBuffer: 8 * 1024 * 1024, timeout: 150000
    });
    return stdout;
  }
}

async function spotifyEntity(path) {
  const html = (await request(`https://open.spotify.com/embed/${path}`)).toString();
  const match = html.match(/<script[^>]*id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!match) throw new Error(`Spotify embed metadata missing: ${path}`);
  const entity = JSON.parse(match[1]).props?.pageProps?.state?.data?.entity;
  if (!entity) throw new Error(`Invalid Spotify embed: ${path}`);
  return entity;
}

async function spotifyTracks() {
  const found = new Map();
  const add = track => {
    if (!track.subtitle?.includes(ARTIST_NAME) && !track.artists?.some(artist => artist.uri === `spotify:artist:${SPOTIFY_ARTIST_ID}`)) return;
    if (!/^spotify:track:[a-zA-Z0-9]{22}$/.test(track.uri) || !track.audioPreview?.url) return;
    found.set(musicTitle(track.title), {
      spotifyUrl: `https://open.spotify.com/track/${track.uri.split(':')[2]}`,
      previewUrl: track.audioPreview.url,
      previewSource: 'Spotify'
    });
  };
  for (const path of [`artist/${SPOTIFY_ARTIST_ID}`, 'playlist/4VCVKUJDHIv7yVdUx8pzea']) {
    const entity = await spotifyEntity(path);
    if (path.startsWith('artist/') && entity.uri !== `spotify:artist:${SPOTIFY_ARTIST_ID}`) throw new Error('Spotify returned the wrong artist.');
    entity.trackList.forEach(add);
  }
  const html = (await request(SPOTIFY_ARTIST)).toString();
  const initial = html.match(/<script[^>]*id="initialState"[^>]*>([\s\S]*?)<\/script>/);
  if (!initial) throw new Error('Spotify artist discography metadata missing.');
  const publicState = JSON.parse(Buffer.from(initial[1], 'base64').toString());
  const albums = new Map();
  const collect = value => {
    if (!value || typeof value !== 'object') return;
    if (value.uri?.startsWith('spotify:album:') && !found.has(musicTitle(value.name))) albums.set(value.uri, value.name);
    Object.values(value).forEach(collect);
  };
  collect(publicState.entities);
  for (const uri of albums.keys()) {
    const entity = await spotifyEntity(`album/${uri.split(':')[2]}`);
    entity.trackList?.forEach(add);
  }
  return found;
}

async function lookup(entity) {
  const url = `https://itunes.apple.com/lookup?id=${ARTIST_ID}&entity=${entity}&limit=${limit}&country=ZA`;
  let lastError;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const data = JSON.parse((await request(url)).toString());
      if (!Array.isArray(data.results) || !data.results.length) throw new Error(`Empty ${entity} lookup.`);
      if (data.resultCount >= limit) throw new Error(`The ${entity} catalogue reached the API limit. Extend the updater before publishing a truncated catalogue.`);
      if (!data.results.some(item => item.wrapperType === 'artist' && item.artistId === ARTIST_ID && item.artistName === ARTIST_NAME)) {
        throw new Error(`Artist verification failed for ${entity} lookup.`);
      }
      return data.results;
    } catch (error) {
      lastError = error;
      console.error(`Lookup attempt ${attempt + 1}/3: ${error.message}`);
      if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 1500 * (attempt + 1)));
    }
  }
  throw lastError;
}

const albums = await lookup('album');
const tracks = await lookup('song');
const releases = normalizeReleases(albums, tracks);
const songs = normalizeSongs(releases, tracks);
const previews = await spotifyTracks();
for (const entry of [...releases, ...songs]) {
  entry.previewSource = 'Apple Music';
  const match = previews.get(musicTitle(entry.title));
  if (match) Object.assign(entry, match);
}
for (const release of releases.slice(0, 3)) {
  if (release.previewSource !== 'Spotify') throw new Error(`Spotify preview not yet available for featured release: ${release.title}. Retry after Spotify indexes the release.`);
}
let previous = null;
try {
  previous = validateCatalogue(JSON.parse(await readFile(destination, 'utf8')));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
if (previous) {
  const newIds = new Set(releases.map(release => release.id));
  const missing = previous.releases.filter(release => !newIds.has(release.id));
  if (missing.length) {
    throw new Error(`Refusing to silently remove ${missing.length} existing releases. Review Apple Music availability before replacing the catalogue.`);
  }
  if (previous.songs) {
    const newTrackIds = new Set(songs.map(song => song.trackId));
    const missingSongs = previous.songs.filter(song => !newTrackIds.has(song.trackId));
    if (missingSongs.length) throw new Error(`Refusing to silently remove ${missingSongs.length} songs.`);
  }
  const oldById = new Map(previous.releases.map(release => [release.id, release]));
  for (const release of releases) {
    if (!release.previewUrl) release.previewUrl = oldById.get(release.id)?.previewUrl ?? null;
  }
}
await mkdir(new URL('../assets/covers/', import.meta.url), { recursive: true });
let nextCover = 0;
await Promise.all(Array.from({ length: 4 }, async () => {
  while (nextCover < releases.length) {
    const release = releases[nextCover++];
    const path = new URL(`../assets/covers/${release.id}.jpg`, import.meta.url);
    try {
      await access(path);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      const bytes = await request(release.artwork.replace('/600x600bb.', '/400x400bb.'));
      if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes.length < 1000) throw new Error(`Invalid cover image for ${release.title}.`);
      await writeFile(path, bytes);
    }
    release.cover = `./assets/covers/${release.id}.jpg`;
  }
}));
for (const song of songs) song.cover = `./assets/covers/${song.releaseId}.jpg`;
const data = validateCatalogue({
  artist: { id: ARTIST_ID, name: ARTIST_NAME, appleMusicUrl: APPLE_ARTIST, spotifyPlaylistUrl: SPOTIFY_PLAYLIST, spotifyArtistUrl: SPOTIFY_ARTIST },
  updatedAt: new Date().toISOString(),
  source: 'Apple Music catalogue, South Africa; Spotify public embed previews',
  releases,
  songs
});
await mkdir(new URL('../data/', import.meta.url), { recursive: true });
await writeFile(destination, `${JSON.stringify(data, null, 2)}\n`);
console.log(`Saved ${songs.length} songs across ${releases.length} releases, all with local covers. ${songs.filter(song => song.previewSource === 'Spotify').length} Spotify previews; remaining previews are labelled Apple Music.`);
