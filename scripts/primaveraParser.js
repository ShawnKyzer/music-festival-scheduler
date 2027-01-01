// Pure parsing and formatting helpers for scripts/scrape-primavera.mjs.
// Kept in CommonJS so both the Node ESM CLI script and Jest (ts-jest) can
// import it directly without extra transpilation config.

const DEFAULT_TIMEZONE = 'Europe/Madrid';
const FESTIVAL_DAY_OFFSET_HOURS = 6;

/**
 * Parse a numeric epoch-ms value from the Primavera GraphQL API.
 * Rejects "tbd", empty strings, null/undefined, and non-finite numbers.
 *
 * @param {unknown} value
 * @returns {number | null}
 */
function parseEpochMs(value) {
  if (value === null || value === undefined || value === '' || value === 'tbd') {
    return null;
  }
  const ms = Number(value);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Format an epoch-ms timestamp as a wall-clock ISO 8601 string (without offset)
 * in the festival's timezone.
 *
 * @param {number} epochMs
 * @param {string} [timeZone]
 * @returns {string}
 */
function wallClock(epochMs, timeZone = DEFAULT_TIMEZONE) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(new Date(epochMs))
      .map((p) => [p.type, p.value])
  );
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}`;
}

/**
 * Derive the festival day (YYYY-MM-DD) from a wall-clock ISO string using the
 * same 06:00 boundary as src/utils/festivalDay.ts so late-night sets stay on
 * the evening they belong to.
 *
 * @param {string} isoString
 * @returns {string}
 */
function festivalDayFromWallClock(isoString) {
  const [datePart, timePart = '00:00:00'] = isoString.split('T');
  const [year, month, day] = datePart.split('-').map(Number);
  const [hour = 0] = timePart.split(':').map(Number);

  const shifted = new Date(
    Date.UTC(year, month - 1, day, hour) -
      FESTIVAL_DAY_OFFSET_HOURS * 60 * 60 * 1000
  );

  const yyyy = shifted.getUTCFullYear();
  const mm = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(shifted.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Primavera's CMS fills unpublished set times with 12:00 local time and a
 * 60-minute duration (or midnight / missing duration at those placeholder
 * clock times). Individual 12:00 sets can be real daytime concerts (e.g.
 * Auditori Rockdelux) once the timetable is published, so this helper is only
 * used to detect lineups where *every* numeric entry is a placeholder.
 *
 * @param {string} startWall
 * @param {number | null} duration
 * @returns {boolean}
 */
function isPlaceholderSlot(startWall, duration) {
  const isPlaceholderTime =
    startWall.endsWith('T12:00:00') || startWall.endsWith('T00:00:00');
  return isPlaceholderTime && (duration === null || duration === 60);
}

/**
 * @typedef {{
 *   artist: string;
 *   day: string | null;
 *   startTime: string | null;
 *   endTime: string | null;
 * }} ParsedSeedShow
 *
 * @typedef {{
 *   total: number;
 *   dayOnly: number;
 *   withTime: number;
 *   withoutDayOrTime: number;
 * }} LineupSummary
 */

/**
 * Count how many parsed shows have a day only, a real set time, or neither.
 *
 * @param {ParsedSeedShow[]} shows
 * @returns {LineupSummary}
 */
function summarizeShows(shows) {
  let dayOnly = 0;
  let withTime = 0;
  let withoutDayOrTime = 0;

  for (const show of shows) {
    if (show.startTime !== null) {
      withTime += 1;
    } else if (show.day !== null) {
      dayOnly += 1;
    } else {
      withoutDayOrTime += 1;
    }
  }

  return { total: shows.length, dayOnly, withTime, withoutDayOrTime };
}

/**
 * Parse a `getLineupEvent` GraphQL object into sorted SeedShow rows + counts.
 *
 * Set times are treated as published only when:
 * 1. `event.showDate` is not `false` and `event.showDateTime === true`,
 * 2. Not every numeric `dateTimeStartReal` entry is a placeholder slot
 *    (e.g. 12:00 local time for 60 minutes), and
 * 3. The individual entry has both a valid numeric `dateTimeStartReal` and a
 *    positive numeric `duration`.
 *
 * Otherwise, `startTime` and `endTime` stay `null` while any announced `day`
 * (YYYY-MM-DD) is preserved separately.
 *
 * @param {{
 *   timezone?: string | null;
 *   showDate?: boolean | null;
 *   showDateTime?: boolean | null;
 *   artists?: Array<{
 *     artistName: string;
 *     venues?: Array<{
 *       duration?: number | null;
 *       dateTimeStartReal?: string | number | null;
 *       dateTimeStartHuman?: string | number | null;
 *     }>;
 *   }>;
 * }} event
 * @returns {{ shows: ParsedSeedShow[]; summary: LineupSummary }}
 */
function parseLineupEvent(event) {
  const timeZone = event.timezone || DEFAULT_TIMEZONE;
  const datesPublished = event.showDate !== false;
  const artists = Array.isArray(event.artists) ? event.artists : [];

  const rawEntries = artists.flatMap((artist) =>
    (artist.venues ?? []).map((venue) => {
      const startMs = parseEpochMs(venue.dateTimeStartReal);
      const humanMs = parseEpochMs(venue.dateTimeStartHuman);
      const duration =
        typeof venue.duration === 'number' &&
        Number.isFinite(venue.duration) &&
        venue.duration > 0
          ? venue.duration
          : null;
      const startWall = startMs !== null ? wallClock(startMs, timeZone) : null;

      return {
        artist: artist.artistName.trim(),
        startMs,
        humanMs,
        duration,
        startWall,
      };
    })
  );

  const timedCandidates = rawEntries.filter((entry) => entry.startWall !== null);
  const allPlaceholders =
    timedCandidates.length > 0 &&
    timedCandidates.every((entry) =>
      isPlaceholderSlot(/** @type {string} */ (entry.startWall), entry.duration)
    );
  const timesPublished =
    datesPublished && event.showDateTime === true && !allPlaceholders;

  /** @type {ParsedSeedShow[]} */
  const shows = rawEntries.map((entry) => {
    const hasPublishedStart =
      timesPublished && entry.startMs !== null && entry.startWall !== null;
    const hasRealTime = hasPublishedStart && entry.duration !== null;

    const startTime = hasRealTime ? entry.startWall : null;
    const endTime = hasRealTime
      ? wallClock(entry.startMs + entry.duration * 60_000, timeZone)
      : null;

    let day = null;
    if (datesPublished) {
      if (entry.humanMs !== null) {
        day = wallClock(entry.humanMs, timeZone).slice(0, 10);
      } else if (entry.startWall !== null) {
        day = hasPublishedStart
          ? festivalDayFromWallClock(entry.startWall)
          : entry.startWall.slice(0, 10);
      }
    }

    return {
      artist: entry.artist,
      day,
      startTime,
      endTime,
    };
  });

  shows.sort(
    (a, b) =>
      a.artist.localeCompare(b.artist, 'en', { sensitivity: 'base' }) ||
      (a.day ?? '').localeCompare(b.day ?? '') ||
      (a.startTime ?? '').localeCompare(b.startTime ?? '')
  );

  return { shows, summary: summarizeShows(shows) };
}

/**
 * Render the TypeScript seed module source for the scraped shows.
 *
 * @param {ParsedSeedShow[]} shows
 * @param {{ event: string; date?: string }} options
 * @returns {string}
 */
function formatSeedModule(shows, { event, date = new Date().toISOString().slice(0, 10) }) {
  const rows = shows
    .map(
      (s) =>
        `  { artist: ${JSON.stringify(s.artist)}, day: ${JSON.stringify(s.day)}, startTime: ${JSON.stringify(s.startTime)}, endTime: ${JSON.stringify(s.endTime)} },`
    )
    .join('\n');

  return `// Generated by scripts/scrape-primavera.mjs from the official lineup API
// (event "${event}") on ${date}. Do not edit by hand.
import type { SeedShow } from '../../types';

const SHOWS: SeedShow[] = [
${rows}
];

export default SHOWS;
`;
}

/**
 * Render the CLI summary reporting how many entries have a day only vs. a real
 * set time.
 *
 * @param {LineupSummary} summary
 * @param {string} outputPath
 * @returns {string}
 */
function formatSummary(summary, outputPath) {
  const details = [
    `${summary.dayOnly} day only`,
    `${summary.withTime} with set times`,
  ];
  if (summary.withoutDayOrTime > 0) {
    details.push(`${summary.withoutDayOrTime} without day or time`);
  }
  return `Wrote ${summary.total} shows (${details.join(', ')}) to ${outputPath}`;
}

module.exports = {
  DEFAULT_TIMEZONE,
  parseEpochMs,
  wallClock,
  parseLineupEvent,
  summarizeShows,
  formatSeedModule,
  formatSummary,
};
