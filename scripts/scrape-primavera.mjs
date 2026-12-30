#!/usr/bin/env node
// Scrapes the Primavera Sound Barcelona lineup from the GraphQL API that backs
// https://www.primaverasound.com/es/barcelona/lineup and writes it as a seed
// module for the app's SQLite database.
//
//   node scripts/scrape-primavera.mjs [event] [output]
//
// Defaults: event "primavera-sound-2027-barcelona",
//           output "src/db/seeds/primavera2027.ts".
//
// Announced festival days are emitted separately in `day` (YYYY-MM-DD). Set
// times are emitted as wall-clock ISO strings (Europe/Madrid by default) only
// once the festival publishes real times (`showDateTime: true` and non-
// placeholder slots); until then `startTime` and `endTime` stay null so
// placeholder noon times are never mistaken for real set times. The lineup API
// does not expose stage names, so stage stays null.
//
// Seed modules are inserted by a database migration exactly once. If the
// lineup changes after a release, add a new migration that updates rows by
// artist instead of editing an already-shipped seed.

import { writeFileSync } from 'node:fs';
import {
  formatSeedModule,
  formatSummary,
  parseLineupEvent,
} from './primaveraParser.js';

const EVENT = process.argv[2] ?? 'primavera-sound-2027-barcelona';
const OUTPUT = process.argv[3] ?? 'src/db/seeds/primavera2027.ts';
const ENDPOINT =
  process.env.PRIMAVERA_GRAPHQL_ENDPOINT ??
  'https://graphql.primaverasound.com/prod/graphql';

const QUERY = `query Get($name: String!) {
  getLineupEvent(name: $name) {
    timezone
    showDate
    showDateTime
    artists {
      artistName
      venues { duration dateTimeStartReal dateTimeStartHuman }
    }
  }
}`;

const url = new URL(ENDPOINT);
url.searchParams.set('query', QUERY);
url.searchParams.set('operationName', 'Get');
url.searchParams.set('variables', JSON.stringify({ name: EVENT }));

const res = await fetch(url, { headers: { origin: 'https://www.primaverasound.com' } });
if (!res.ok) throw new Error(`HTTP ${res.status} from ${ENDPOINT}`);
const body = await res.json();
const lineupEvent = body?.data?.getLineupEvent;
const artists = lineupEvent?.artists;
if (!Array.isArray(artists) || artists.length === 0) {
  throw new Error(`No artists returned for ${EVENT}: ${JSON.stringify(body).slice(0, 300)}`);
}

const { shows, summary } = parseLineupEvent(lineupEvent);

writeFileSync(OUTPUT, formatSeedModule(shows, { event: EVENT }));
console.log(formatSummary(summary, OUTPUT));
