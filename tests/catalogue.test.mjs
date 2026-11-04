import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { ARTIST_ID, ARTIST_NAME, normalizeReleases, validateCatalogue, visibleReleases, filterReleases, isFirstFriday, safeUrl } from '../catalogue.mjs';

const catalogue = JSON.parse(await readFile(new URL('../data/releases.json', import.meta.url), 'utf8'));

test('published catalogue contains verified, unique, playable releases', () => {
  assert.equal(validateCatalogue(catalogue), catalogue);
  assert.ok(catalogue.releases.length >= 57);
  assert.ok(catalogue.releases.some(release => release.previewUrl));
  assert.equal(new Set(catalogue.releases.map(release => release.id)).size, catalogue.releases.length);
});

test('all 66 songs and 57 covers are present, with Spotify previews on the top three', async () => {
  assert.ok(catalogue.songs.length >= 66);
  assert.equal(new Set(catalogue.songs.map(song => song.trackId)).size, catalogue.songs.length);
  assert.ok(catalogue.songs.every(song => song.previewUrl));
  for (const release of catalogue.releases) {
    const image = await readFile(new URL(release.cover, new URL('../', import.meta.url)));
    assert.equal(image[0], 0xff);
    assert.equal(image[1], 0xd8);
    assert.ok(image.length > 1000);
    assert.equal(catalogue.songs.filter(song => song.releaseId === release.id).length, release.trackCount);
  }
  for (const release of visibleReleases(catalogue.releases).slice(0, 3)) {
    assert.equal(release.previewSource, 'Spotify');
    assert.ok(safeUrl(release.previewUrl, 'scdn.co'));
  }
});

test('normalization deduplicates, identifies formats, and matches a preview', () => {
  const artist = { wrapperType: 'artist', artistId: ARTIST_ID, artistName: ARTIST_NAME };
  const album = { wrapperType: 'collection', artistId: ARTIST_ID, collectionId: 1, collectionName: 'My Song - Single', releaseDate: '2026-01-02T08:00:00Z', artworkUrl100: 'https://is1-ssl.mzstatic.com/art/100x100bb.jpg', collectionViewUrl: 'https://music.apple.com/za/album/1', trackCount: 1 };
  const songs = [{ kind: 'song', artistId: ARTIST_ID, collectionId: 1, trackNumber: 1, previewUrl: 'https://audio-ssl.itunes.apple.com/preview.m4a' }];
  const releases = normalizeReleases([artist, album, album, { ...album, collectionId: 2, collectionName: 'More Music - EP' }, { ...album, collectionId: 3, collectionName: 'Full Album' }], songs);
  assert.equal(releases.length, 3);
  const single = releases.find(release => release.id === 1);
  assert.equal(single.title, 'My Song');
  assert.equal(single.type, 'Single');
  assert.equal(single.artwork, 'https://is1-ssl.mzstatic.com/art/600x600bb.jpg');
  assert.equal(single.previewUrl, songs[0].previewUrl);
  assert.equal(releases.find(release => release.id === 2).type, 'EP');
  assert.equal(releases.find(release => release.id === 3).type, 'Album');
  assert.ok(single.spotifyUrl.includes(encodeURIComponent('Stoepsit Stone My Song')));
});

test('wrong artists, empty data, and unsafe links are rejected', () => {
  assert.throws(() => normalizeReleases([], []), /wrong artist/);
  assert.throws(() => validateCatalogue({ ...catalogue, releases: [] }), /Invalid/);
  assert.throws(() => validateCatalogue({ ...catalogue, artist: { id: 1, name: ARTIST_NAME } }), /Invalid/);
  assert.throws(() => validateCatalogue({ ...catalogue, releases: [{ ...catalogue.releases[0], appleMusicUrl: 'javascript:alert(1)' }] }), /Invalid/);
  assert.equal(safeUrl('https://music.apple.com.evil.example/', 'music.apple.com'), false);
  assert.equal(safeUrl('https://user:pass@music.apple.com/', 'music.apple.com'), false);
});

test('latest-first ordering excludes future releases without mutating input', () => {
  const releases = [
    { id: 1, releaseDate: '2026-08-07T08:00:00Z' },
    { id: 2, releaseDate: '2026-09-04T08:00:00Z' },
    { id: 3, releaseDate: '2026-10-02T08:00:00Z' }
  ];
  assert.deepEqual(visibleReleases(releases, new Date('2026-09-04T00:01:00Z')).map(r => r.id), [2, 1]);
  assert.equal(releases[0].id, 1);
});

test('filters combine format, year, and case-insensitive title search', () => {
  const releases = [
    { title: 'Love Again', type: 'Single', releaseDate: '2026-01-01' },
    { title: 'Older Love', type: 'EP', releaseDate: '2025-01-01' },
    { title: 'Love Album', type: 'Album', releaseDate: '2026-01-01' }
  ];
  assert.equal(filterReleases(releases, { query: ' LOVE ', year: '2026' }).length, 2);
  assert.equal(filterReleases(releases, { type: 'EP' }).length, 2);
  assert.equal(filterReleases(releases, { type: 'Single', year: '2025' }).length, 0);
});

test('monthly gate accepts exactly the first Friday of every month across years', () => {
  for (let year = 2026; year <= 2030; year++) {
    for (let month = 0; month < 12; month++) {
      let accepted = 0;
      for (let day = 1; day <= 31; day++) {
        const date = new Date(Date.UTC(year, month, day));
        if (date.getUTCMonth() !== month) continue;
        if (isFirstFriday(date)) {
          accepted++;
          assert.equal(date.getUTCDay(), 5);
          assert.ok(day <= 7);
        }
      }
      assert.equal(accepted, 1, `${year}-${month + 1} must have one monthly update`);
    }
  }
  assert.equal(isFirstFriday(new Date('2026-11-06T08:00:00Z')), true);
  assert.equal(isFirstFriday(new Date('2026-11-13T08:00:00Z')), false);
});
