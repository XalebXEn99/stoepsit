export const ARTIST_ID = 1669826413;
export const ARTIST_NAME = 'Stoepsit Stone';
export const APPLE_ARTIST = `https://music.apple.com/za/artist/stoepsit-stone/${ARTIST_ID}`;
export const SPOTIFY_PLAYLIST = 'https://open.spotify.com/playlist/4VCVKUJDHIv7yVdUx8pzea';
export const SPOTIFY_ARTIST_ID = '1Y0tUKRTGtclzVuhYsOyxG';
export const SPOTIFY_ARTIST = `https://open.spotify.com/artist/${SPOTIFY_ARTIST_ID}`;

export function musicTitle(title) {
  return title.replace(/\s*\(feat\.[^)]*\)/gi, '').trim().toLocaleLowerCase();
}

export function safeUrl(value, domain) {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password &&
      (url.hostname === domain || url.hostname.endsWith(`.${domain}`));
  } catch {
    return false;
  }
}

export function validateCatalogue(data) {
  if (!data || data.artist?.id !== ARTIST_ID || data.artist?.name !== ARTIST_NAME ||
      !Array.isArray(data.releases) || !data.releases.length ||
      !Number.isFinite(Date.parse(data.updatedAt))) {
    throw new Error('Invalid or empty artist catalogue.');
  }
  for (const entries of [data.releases, data.songs ?? []]) {
    const ids = new Set();
    for (const release of entries) {
    if (!Number.isSafeInteger(release.id) || ids.has(release.id) ||
        typeof release.title !== 'string' || !release.title.trim() ||
        !['Single', 'EP', 'Album'].includes(release.type) ||
        !Number.isFinite(Date.parse(release.releaseDate)) ||
        !safeUrl(release.artwork, 'mzstatic.com') ||
        !safeUrl(release.appleMusicUrl, 'music.apple.com') ||
        !safeUrl(release.spotifyUrl, 'open.spotify.com') ||
        (release.previewUrl !== null && !safeUrl(release.previewUrl, 'itunes.apple.com') && !safeUrl(release.previewUrl, 'scdn.co')) ||
        (release.cover !== undefined && release.cover !== `./assets/covers/${release.releaseId ?? release.id}.jpg`)) {
      throw new Error(`Invalid release in catalogue: ${release.id ?? 'unknown'}.`);
    }
    ids.add(release.id);
    }
  }
  return data;
}

export function normalizeSongs(releases, tracks) {
  const byId = new Map(releases.map(release => [release.id, release]));
  const songs = new Map();
  for (const track of tracks) {
    if (track.artistId !== ARTIST_ID || track.kind !== 'song') continue;
    const release = byId.get(track.collectionId);
    if (!release) throw new Error(`Song ${track.trackName} has no matching release.`);
    songs.set(track.trackId, {
      ...release,
      id: release.trackCount === 1 ? release.id : track.trackId,
      releaseId: release.id,
      trackId: track.trackId,
      title: track.trackName,
      appleMusicUrl: track.trackViewUrl,
      spotifyUrl: `https://open.spotify.com/search/${encodeURIComponent(`${ARTIST_NAME} ${track.trackName}`)}`,
      previewUrl: track.previewUrl ?? null,
      previewSource: 'Apple Music'
    });
  }
  return [...songs.values()].sort((a, b) => b.releaseDate.localeCompare(a.releaseDate) || b.id - a.id);
}

export function visibleReleases(releases, now = new Date()) {
  const today = now.toISOString().slice(0, 10);
  return releases.filter(release => release.releaseDate.slice(0, 10) <= today)
    .sort((a, b) => b.releaseDate.localeCompare(a.releaseDate) || b.id - a.id);
}

export function filterReleases(releases, { type = 'all', year = 'all', query = '' } = {}) {
  const normalized = query.trim().toLocaleLowerCase();
  return releases.filter(release =>
    (type === 'all' || (type === 'EP' ? release.type !== 'Single' : release.type === type)) &&
    (year === 'all' || release.releaseDate.slice(0, 4) === year) &&
    (!normalized || release.title.toLocaleLowerCase().includes(normalized)));
}

export function normalizeReleases(albums, songs) {
  const artist = albums.find(item => item.wrapperType === 'artist' && item.artistId === ARTIST_ID);
  if (artist?.artistName !== ARTIST_NAME) throw new Error('Apple Music returned the wrong artist.');
  const tracks = new Map();
  for (const song of songs) {
    if (song.artistId === ARTIST_ID && song.kind === 'song' && song.previewUrl &&
        (!tracks.has(song.collectionId) || song.trackNumber < tracks.get(song.collectionId).trackNumber)) {
      tracks.set(song.collectionId, song);
    }
  }
  const releases = new Map();
  for (const album of albums) {
    if (album.wrapperType !== 'collection' || album.artistId !== ARTIST_ID) continue;
    const title = album.collectionName.replace(/\s+-\s+(Single|EP)$/i, '').trim();
    const type = / - Single$/i.test(album.collectionName) ? 'Single' :
      / - EP$/i.test(album.collectionName) ? 'EP' : 'Album';
    releases.set(album.collectionId, {
      id: album.collectionId,
      title,
      type,
      releaseDate: album.releaseDate,
      artwork: album.artworkUrl100.replace(/\/100x100bb\./, '/600x600bb.'),
      appleMusicUrl: album.collectionViewUrl,
      spotifyUrl: `https://open.spotify.com/search/${encodeURIComponent(`${ARTIST_NAME} ${title}`)}`,
      previewUrl: tracks.get(album.collectionId)?.previewUrl ?? null,
      genre: album.primaryGenreName || 'Music',
      trackCount: album.trackCount
    });
  }
  return [...releases.values()].sort((a, b) => b.releaseDate.localeCompare(a.releaseDate) || b.id - a.id);
}

export function isFirstFriday(date = new Date()) {
  return date.getUTCDay() === 5 && date.getUTCDate() <= 7;
}
