import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
import {
  formatSeedModule,
  formatSummary,
  parseLineupEvent,
  wallClock,
} from '../../../scripts/primaveraParser';

const REPO_ROOT = resolve(__dirname, '../../..');
const SCRIPT_PATH = join(REPO_ROOT, 'scripts/scrape-primavera.mjs');

// Helper: build epoch ms strings matching Europe/Madrid summer time (UTC+2).
function madridSummerMs(isoLocal: string): string {
  return String(Date.parse(`${isoLocal}+02:00`));
}

function utcNoonMs(dateStr: string): string {
  return String(Date.parse(`${dateStr}T12:00:00Z`));
}

describe('parseLineupEvent', () => {
  it('drops placeholder noon times when showDateTime is false and preserves announced days', () => {
    const result = parseLineupEvent({
      timezone: 'Europe/Madrid',
      showDate: true,
      showDateTime: false,
      artists: [
        {
          artistName: 'ABHIR',
          venues: [
            {
              duration: 60,
              dateTimeStartReal: madridSummerMs('2027-06-05T12:00:00'),
              dateTimeStartHuman: utcNoonMs('2027-06-05'),
            },
          ],
        },
        {
          artistName: 'DJ Stingray 313 live',
          venues: [
            {
              duration: 60,
              dateTimeStartReal: madridSummerMs('2027-06-05T12:00:00'),
              dateTimeStartHuman: utcNoonMs('2027-06-05'),
            },
            {
              duration: 60,
              dateTimeStartReal: madridSummerMs('2027-06-03T12:00:00'),
              dateTimeStartHuman: utcNoonMs('2027-06-03'),
            },
          ],
        },
      ],
    });

    expect(result.shows).toEqual([
      { artist: 'ABHIR', day: '2027-06-05', startTime: null, endTime: null },
      { artist: 'DJ Stingray 313 live', day: '2027-06-03', startTime: null, endTime: null },
      { artist: 'DJ Stingray 313 live', day: '2027-06-05', startTime: null, endTime: null },
    ]);
    expect(result.summary).toEqual({
      total: 3,
      dayOnly: 3,
      withTime: 0,
      withoutDayOrTime: 0,
    });
  });

  it('drops placeholder noon times even if showDateTime is true when all entries are 12:00 / 60m', () => {
    const result = parseLineupEvent({
      timezone: 'Europe/Madrid',
      showDate: true,
      showDateTime: true,
      artists: [
        {
          artistName: 'ADÉLA',
          venues: [
            {
              duration: 60,
              dateTimeStartReal: madridSummerMs('2027-06-05T12:00:00'),
              dateTimeStartHuman: utcNoonMs('2027-06-05'),
            },
          ],
        },
        {
          artistName: 'AKRIILA',
          venues: [
            {
              duration: 60,
              dateTimeStartReal: madridSummerMs('2027-06-04T12:00:00'),
              dateTimeStartHuman: utcNoonMs('2027-06-04'),
            },
          ],
        },
      ],
    });

    expect(result.shows).toEqual([
      { artist: 'ADÉLA', day: '2027-06-05', startTime: null, endTime: null },
      { artist: 'AKRIILA', day: '2027-06-04', startTime: null, endTime: null },
    ]);
    expect(result.summary).toEqual({
      total: 2,
      dayOnly: 2,
      withTime: 0,
      withoutDayOrTime: 0,
    });
  });

  it.each([
    ['null', { showDateTime: null as null }],
    ['missing', {}],
  ])(
    'fails safely on mixed placeholder and non-placeholder slots when showDateTime is %s',
    (_label, showDateTimeField) => {
      const result = parseLineupEvent({
        timezone: 'Europe/Madrid',
        showDate: true,
        ...showDateTimeField,
        artists: [
          {
            artistName: 'Placeholder Act',
            venues: [
              {
                duration: 60,
                dateTimeStartReal: madridSummerMs('2027-06-04T12:00:00'),
                dateTimeStartHuman: utcNoonMs('2027-06-04'),
              },
            ],
          },
          {
            artistName: 'Evening Act',
            venues: [
              {
                duration: 90,
                dateTimeStartReal: madridSummerMs('2027-06-04T20:00:00'),
                dateTimeStartHuman: utcNoonMs('2027-06-04'),
              },
            ],
          },
        ],
      });

      expect(result.shows).toEqual([
        { artist: 'Evening Act', day: '2027-06-04', startTime: null, endTime: null },
        { artist: 'Placeholder Act', day: '2027-06-04', startTime: null, endTime: null },
      ]);
      expect(result.summary).toEqual({
        total: 2,
        dayOnly: 2,
        withTime: 0,
        withoutDayOrTime: 0,
      });
    }
  );

  it('emits real set times (including late-night and genuine noon daytime sets) when timetable is published', () => {
    const result = parseLineupEvent({
      timezone: null, // falls back to Europe/Madrid
      showDate: true,
      showDateTime: true,
      artists: [
        {
          artistName: '4am Kru',
          venues: [
            {
              duration: 60,
              dateTimeStartReal: madridSummerMs('2025-06-07T03:50:00'),
              dateTimeStartHuman: utcNoonMs('2025-06-06'),
            },
          ],
        },
        {
          artistName: 'Maria Somerville',
          venues: [
            {
              duration: 60,
              dateTimeStartReal: madridSummerMs('2025-06-07T12:00:00'),
              dateTimeStartHuman: utcNoonMs('2025-06-07'),
            },
          ],
        },
        {
          artistName: 'Amaia',
          venues: [
            {
              duration: 65,
              dateTimeStartReal: madridSummerMs('2025-06-07T20:00:00'),
              dateTimeStartHuman: utcNoonMs('2025-06-07'),
            },
          ],
        },
      ],
    });

    expect(result.shows).toEqual([
      {
        artist: '4am Kru',
        day: '2025-06-06',
        startTime: '2025-06-07T03:50:00',
        endTime: '2025-06-07T04:50:00',
      },
      {
        artist: 'Amaia',
        day: '2025-06-07',
        startTime: '2025-06-07T20:00:00',
        endTime: '2025-06-07T21:05:00',
      },
      {
        artist: 'Maria Somerville',
        day: '2025-06-07',
        startTime: '2025-06-07T12:00:00',
        endTime: '2025-06-07T13:00:00',
      },
    ]);
    expect(result.summary).toEqual({
      total: 3,
      dayOnly: 0,
      withTime: 3,
      withoutDayOrTime: 0,
    });
  });

  it('handles mixed timed, day-only, and completely TBA entries', () => {
    const result = parseLineupEvent({
      timezone: 'Europe/Madrid',
      showDate: true,
      showDateTime: true,
      artists: [
        {
          artistName: 'Headliner',
          venues: [
            {
              duration: 90,
              dateTimeStartReal: madridSummerMs('2027-06-03T22:00:00'),
              dateTimeStartHuman: utcNoonMs('2027-06-03'),
            },
          ],
        },
        {
          artistName: 'Day Only Act',
          venues: [
            {
              duration: 60,
              dateTimeStartReal: 'tbd',
              dateTimeStartHuman: utcNoonMs('2027-06-04'),
            },
          ],
        },
        {
          artistName: 'Zero Duration Act',
          venues: [
            {
              duration: 0,
              dateTimeStartReal: madridSummerMs('2027-06-05T19:00:00'),
              dateTimeStartHuman: utcNoonMs('2027-06-05'),
            },
          ],
        },
        {
          artistName: 'Unscheduled Act',
          venues: [
            {
              duration: 60,
              dateTimeStartReal: 'tbd',
              dateTimeStartHuman: 'tbd',
            },
          ],
        },
        {
          artistName: 'Empty String Timestamp',
          venues: [
            {
              duration: 60,
              dateTimeStartReal: '',
              dateTimeStartHuman: null,
            },
          ],
        },
      ],
    });

    expect(result.shows).toEqual([
      { artist: 'Day Only Act', day: '2027-06-04', startTime: null, endTime: null },
      { artist: 'Empty String Timestamp', day: null, startTime: null, endTime: null },
      {
        artist: 'Headliner',
        day: '2027-06-03',
        startTime: '2027-06-03T22:00:00',
        endTime: '2027-06-03T23:30:00',
      },
      { artist: 'Unscheduled Act', day: null, startTime: null, endTime: null },
      { artist: 'Zero Duration Act', day: '2027-06-05', startTime: null, endTime: null },
    ]);
    expect(result.summary).toEqual({
      total: 5,
      dayOnly: 2,
      withTime: 1,
      withoutDayOrTime: 2,
    });
  });

  it('omits both day and time when showDate is false', () => {
    const result = parseLineupEvent({
      timezone: 'Europe/Madrid',
      showDate: false,
      showDateTime: false,
      artists: [
        {
          artistName: 'Arca',
          venues: [
            {
              duration: 60,
              dateTimeStartReal: madridSummerMs('2027-06-05T12:00:00'),
              dateTimeStartHuman: utcNoonMs('2027-06-05'),
            },
          ],
        },
      ],
    });

    expect(result.shows).toEqual([
      { artist: 'Arca', day: null, startTime: null, endTime: null },
    ]);
    expect(result.summary).toEqual({
      total: 1,
      dayOnly: 0,
      withTime: 0,
      withoutDayOrTime: 1,
    });
  });

  it('falls back to dateTimeStartReal for day when dateTimeStartHuman is missing', () => {
    const placeholder = parseLineupEvent({
      timezone: 'Europe/Madrid',
      showDate: true,
      showDateTime: false,
      artists: [
        {
          artistName: 'Placeholder Only',
          venues: [
            {
              duration: 60,
              dateTimeStartReal: madridSummerMs('2027-06-04T12:00:00'),
            },
          ],
        },
      ],
    });
    expect(placeholder.shows).toEqual([
      { artist: 'Placeholder Only', day: '2027-06-04', startTime: null, endTime: null },
    ]);

    const lateNight = parseLineupEvent({
      timezone: 'Europe/Madrid',
      showDate: true,
      showDateTime: true,
      artists: [
        {
          artistName: 'Late Night DJ',
          venues: [
            {
              duration: 60,
              dateTimeStartReal: madridSummerMs('2027-06-05T02:30:00'),
            },
          ],
        },
      ],
    });
    expect(lateNight.shows).toEqual([
      {
        artist: 'Late Night DJ',
        day: '2027-06-04',
        startTime: '2027-06-05T02:30:00',
        endTime: '2027-06-05T03:30:00',
      },
    ]);
  });

  it('uses the 06:00 festival-day boundary for published late-night starts even without a valid duration', () => {
    const mixedLineup = parseLineupEvent({
      timezone: 'Europe/Madrid',
      showDate: true,
      showDateTime: true,
      artists: [
        {
          artistName: 'Evening Headliner',
          venues: [
            {
              duration: 90,
              dateTimeStartReal: madridSummerMs('2027-06-04T22:00:00'),
              dateTimeStartHuman: utcNoonMs('2027-06-04'),
            },
          ],
        },
        {
          artistName: 'Late Night Zero Duration',
          venues: [
            {
              duration: 0,
              dateTimeStartReal: madridSummerMs('2027-06-05T02:30:00'),
            },
          ],
        },
        {
          artistName: 'Late Night Missing Duration',
          venues: [
            {
              duration: null,
              dateTimeStartReal: madridSummerMs('2027-06-05T03:15:00'),
            },
          ],
        },
      ],
    });
    expect(mixedLineup.shows).toEqual([
      {
        artist: 'Evening Headliner',
        day: '2027-06-04',
        startTime: '2027-06-04T22:00:00',
        endTime: '2027-06-04T23:30:00',
      },
      {
        artist: 'Late Night Missing Duration',
        day: '2027-06-04',
        startTime: null,
        endTime: null,
      },
      {
        artist: 'Late Night Zero Duration',
        day: '2027-06-04',
        startTime: null,
        endTime: null,
      },
    ]);
    expect(mixedLineup.summary).toEqual({
      total: 3,
      dayOnly: 2,
      withTime: 1,
      withoutDayOrTime: 0,
    });

    const singleLateNight = parseLineupEvent({
      timezone: 'Europe/Madrid',
      showDate: true,
      showDateTime: true,
      artists: [
        {
          artistName: 'Solo Late Night',
          venues: [
            {
              duration: 0,
              dateTimeStartReal: madridSummerMs('2027-06-05T02:30:00'),
            },
          ],
        },
      ],
    });
    expect(singleLateNight.shows).toEqual([
      {
        artist: 'Solo Late Night',
        day: '2027-06-04',
        startTime: null,
        endTime: null,
      },
    ]);
  });

  it('retains the calendar date for unpublished midnight placeholders without dateTimeStartHuman', () => {
    const unpublishedFlag = parseLineupEvent({
      timezone: 'Europe/Madrid',
      showDate: true,
      showDateTime: false,
      artists: [
        {
          artistName: 'Midnight Placeholder',
          venues: [
            {
              duration: 60,
              dateTimeStartReal: madridSummerMs('2027-06-05T00:00:00'),
            },
          ],
        },
      ],
    });
    expect(unpublishedFlag.shows).toEqual([
      { artist: 'Midnight Placeholder', day: '2027-06-05', startTime: null, endTime: null },
    ]);

    const allMidnightPlaceholders = parseLineupEvent({
      timezone: 'Europe/Madrid',
      showDate: true,
      showDateTime: true,
      artists: [
        {
          artistName: 'Midnight Missing Duration',
          venues: [
            {
              duration: null,
              dateTimeStartReal: madridSummerMs('2027-06-05T00:00:00'),
            },
          ],
        },
      ],
    });
    expect(allMidnightPlaceholders.shows).toEqual([
      {
        artist: 'Midnight Missing Duration',
        day: '2027-06-05',
        startTime: null,
        endTime: null,
      },
    ]);
  });
});

describe('formatSeedModule and formatSummary', () => {
  it('formats seed rows with day kept separate from startTime/endTime', () => {
    const output = formatSeedModule(
      [
        { artist: 'ABHIR', day: '2027-06-05', startTime: null, endTime: null },
        {
          artist: 'Amaia',
          day: '2025-06-07',
          startTime: '2025-06-07T20:00:00',
          endTime: '2025-06-07T21:05:00',
        },
      ],
      { event: 'primavera-sound-2027-barcelona', date: '2026-12-30' }
    );

    expect(output).toContain('import type { SeedShow } from \'../../types\';');
    expect(output).toContain(
      '  { artist: "ABHIR", day: "2027-06-05", startTime: null, endTime: null },'
    );
    expect(output).toContain(
      '  { artist: "Amaia", day: "2025-06-07", startTime: "2025-06-07T20:00:00", endTime: "2025-06-07T21:05:00" },'
    );
  });

  it('reports day-only and real-time counts in summary output', () => {
    expect(
      formatSummary(
        { total: 153, dayOnly: 153, withTime: 0, withoutDayOrTime: 0 },
        'src/db/seeds/primavera2027.ts'
      )
    ).toBe('Wrote 153 shows (153 day only, 0 with set times) to src/db/seeds/primavera2027.ts');

    expect(
      formatSummary(
        { total: 5, dayOnly: 2, withTime: 1, withoutDayOrTime: 2 },
        'out.ts'
      )
    ).toBe('Wrote 5 shows (2 day only, 1 with set times, 2 without day or time) to out.ts');
  });

  it('converts epoch ms to wall-clock ISO string in the target timezone', () => {
    expect(wallClock(Date.parse('2027-06-05T10:00:00Z'), 'Europe/Madrid')).toBe(
      '2027-06-05T12:00:00'
    );
  });
});

describe('scrape-primavera.mjs CLI', () => {
  it('writes day-only rows and logs counts when API returns placeholder noon times', async () => {
    const payload = {
      data: {
        getLineupEvent: {
          timezone: 'Europe/Madrid',
          showDate: true,
          showDateTime: false,
          artists: [
            {
              artistName: '  Bad Gyal ',
              venues: [
                {
                  duration: 60,
                  dateTimeStartReal: madridSummerMs('2027-06-04T12:00:00'),
                  dateTimeStartHuman: utcNoonMs('2027-06-04'),
                },
              ],
            },
            {
              artistName: 'FKA twigs',
              venues: [
                {
                  duration: 60,
                  dateTimeStartReal: madridSummerMs('2027-06-05T12:00:00'),
                  dateTimeStartHuman: utcNoonMs('2027-06-05'),
                },
              ],
            },
          ],
        },
      },
    };

    let seenQuery = '';
    const server = createServer((req, res) => {
      const reqUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
      seenQuery = reqUrl.searchParams.get('query') ?? '';
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(payload));
    });

    await new Promise<void>((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
    const { port } = server.address() as AddressInfo;
    const tempDir = mkdtempSync(join(tmpdir(), 'scrape-primavera-test-'));
    const outFile = join(tempDir, 'primavera.ts');

    try {
      const { stdout } = await execFileAsync(
        process.execPath,
        [SCRIPT_PATH, 'primavera-sound-2027-barcelona', outFile],
        {
          encoding: 'utf8',
          env: {
            ...process.env,
            PRIMAVERA_GRAPHQL_ENDPOINT: `http://127.0.0.1:${port}/graphql`,
          },
        }
      );

      expect(seenQuery).toContain('showDate');
      expect(seenQuery).toContain('showDateTime');
      expect(seenQuery).toContain('dateTimeStartHuman');
      expect(stdout.trim()).toBe(
        `Wrote 2 shows (2 day only, 0 with set times) to ${outFile}`
      );

      const written = readFileSync(outFile, 'utf8');
      expect(written).toContain(
        '  { artist: "Bad Gyal", day: "2027-06-04", startTime: null, endTime: null },'
      );
      expect(written).toContain(
        '  { artist: "FKA twigs", day: "2027-06-05", startTime: null, endTime: null },'
      );
      expect(written).not.toContain('12:00:00');
      expect(written).not.toContain('13:00:00');
    } finally {
      server.closeAllConnections();
      await new Promise<void>((resolveClose) => server.close(() => resolveClose()));
      rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
