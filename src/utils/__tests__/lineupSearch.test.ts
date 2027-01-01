import PRIMAVERA_2027_SHOWS from '../../db/seeds/primavera2027';
import type { Show } from '../../types';
import {
  filterShowsByArtist,
  getLineupEmptyMessage,
  normalizeSearchText,
} from '../lineupSearch';

function makeShow(id: number, artist: string): Show {
  return {
    id,
    artist,
    description: '',
    stageId: null,
    stageName: null,
    stageLocation: null,
    startTime: null,
    endTime: null,
  };
}

describe('normalizeSearchText', () => {
  it('lowercases text and removes diacritics', () => {
    expect(normalizeSearchText('ADÉLA')).toBe('adela');
    expect(normalizeSearchText('Alcalá Norte')).toBe('alcala norte');
    expect(normalizeSearchText('Carré')).toBe('carre');
    expect(normalizeSearchText('TRISTÁN!')).toBe('tristan!');
    expect(normalizeSearchText('Al·lèrgiques al pol·len')).toBe('al·lergiques al pol·len');
    expect(normalizeSearchText('ÑÓò')).toBe('noo');
  });

  it('normalizes NFC and NFD accented input identically', () => {
    const nfc = 'AD\u00C9LA';
    const nfd = 'ADE\u0301LA';
    expect(normalizeSearchText(nfc)).toBe('adela');
    expect(normalizeSearchText(nfd)).toBe('adela');
  });
});

describe('filterShowsByArtist', () => {
  const sampleShows: Show[] = [
    makeShow(1, 'ADÉLA'),
    makeShow(2, 'Alcalá Norte'),
    makeShow(3, 'Carré'),
    makeShow(4, 'FOO FIGHTERS'),
    makeShow(5, 'TRISTÁN!'),
  ];

  it('returns the input array unchanged when the query is empty or whitespace', () => {
    expect(filterShowsByArtist(sampleShows, '')).toBe(sampleShows);
    expect(filterShowsByArtist(sampleShows, '   ')).toBe(sampleShows);
  });

  it('filters case-insensitively and ignores accents', () => {
    expect(filterShowsByArtist(sampleShows, 'adela').map((s) => s.artist)).toEqual(['ADÉLA']);
    expect(filterShowsByArtist(sampleShows, 'ADÉLA').map((s) => s.artist)).toEqual(['ADÉLA']);
    expect(filterShowsByArtist(sampleShows, 'alcala').map((s) => s.artist)).toEqual([
      'Alcalá Norte',
    ]);
    expect(filterShowsByArtist(sampleShows, 'CARRE').map((s) => s.artist)).toEqual(['Carré']);
    expect(filterShowsByArtist(sampleShows, 'tristan').map((s) => s.artist)).toEqual(['TRISTÁN!']);
    expect(filterShowsByArtist(sampleShows, 'foo').map((s) => s.artist)).toEqual(['FOO FIGHTERS']);
  });

  it('trims surrounding whitespace in the query', () => {
    expect(filterShowsByArtist(sampleShows, '  adela  ').map((s) => s.artist)).toEqual(['ADÉLA']);
  });

  it('returns an empty list when no artist matches', () => {
    expect(filterShowsByArtist(sampleShows, 'nonexistent artist')).toEqual([]);
  });

  it('finds accented artists across the full Primavera 2027 offline seed', () => {
    const primaveraShows = PRIMAVERA_2027_SHOWS.map((s, idx) => makeShow(idx + 1, s.artist));
    expect(filterShowsByArtist(primaveraShows, 'adela').map((s) => s.artist)).toEqual(['ADÉLA']);
    expect(filterShowsByArtist(primaveraShows, 'alcala').map((s) => s.artist)).toEqual([
      'Alcalá Norte',
    ]);
    expect(filterShowsByArtist(primaveraShows, 'carre').map((s) => s.artist)).toEqual(['Carré']);
    expect(filterShowsByArtist(primaveraShows, 'tristan').map((s) => s.artist)).toEqual([
      'TRISTÁN!',
    ]);
  });
});

describe('getLineupEmptyMessage', () => {
  it('returns the default message when there is no search query', () => {
    expect(getLineupEmptyMessage('')).toBe('No shows on this day.');
    expect(getLineupEmptyMessage('   ', true)).toBe('No shows on this day.');
  });

  it('returns a search-specific message when a query has no matches', () => {
    expect(getLineupEmptyMessage('zzzz')).toBe('No artists matching "zzzz".');
    expect(getLineupEmptyMessage('  adela  ')).toBe('No artists matching "adela".');
  });

  it('mentions the day filter when both search and day filters are active', () => {
    expect(getLineupEmptyMessage('adela', true)).toBe(
      'No artists matching "adela" on this day.'
    );
  });
});
