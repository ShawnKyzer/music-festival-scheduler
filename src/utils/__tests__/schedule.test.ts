import {
  ALL_DAYS,
  SET_TIME_TBA_TITLE,
  groupScheduleByDay,
  getScheduleDays,
  resolveSelectedDay,
  filterSectionsByDay,
} from '../schedule';
import type { ScheduleEntry } from '../../types';

function makeEntry(overrides: Partial<ScheduleEntry> & { id: number; artist: string }): ScheduleEntry {
  return {
    showId: overrides.id,
    description: '',
    stageName: 'Main Stage',
    stageLocation: 'North',
    startTime: '2026-07-08T20:00:00',
    endTime: '2026-07-08T21:00:00',
    ...overrides,
  };
}

describe('schedule day filtering and fallback', () => {
  const wedShow1 = makeEntry({
    id: 1,
    artist: 'FOO FIGHTERS',
    startTime: '2026-07-08T22:00:00',
    endTime: '2026-07-09T00:30:00',
  });
  const wedShow2 = makeEntry({
    id: 2,
    artist: 'MOBY',
    startTime: '2026-07-08T22:40:00',
    endTime: '2026-07-09T00:30:00',
  });
  const wedLateNightShow = makeEntry({
    id: 3,
    artist: 'LATE NIGHT ACT',
    startTime: '2026-07-09T00:30:00', // belongs to 2026-07-08 festival day
    endTime: '2026-07-09T01:30:00',
  });
  const thuShow = makeEntry({
    id: 4,
    artist: 'FLORENCE + THE MACHINE',
    startTime: '2026-07-09T22:00:00',
    endTime: '2026-07-09T23:30:00',
  });
  const friShow = makeEntry({
    id: 5,
    artist: 'LORDE',
    startTime: '2026-07-10T21:00:00',
    endTime: '2026-07-10T22:30:00',
  });
  const tbaShow = makeEntry({
    id: 6,
    artist: 'TBA ARTIST',
    stageName: null,
    stageLocation: null,
    startTime: null,
    endTime: null,
  });

  describe('getScheduleDays', () => {
    it('extracts unique sorted festival days and ignores TBA shows', () => {
      const sections = groupScheduleByDay([friShow, wedShow1, wedLateNightShow, thuShow, tbaShow]);
      expect(getScheduleDays(sections)).toEqual(['2026-07-08', '2026-07-09', '2026-07-10']);
    });

    it('returns an empty array when only TBA shows are scheduled', () => {
      const sections = groupScheduleByDay([tbaShow]);
      expect(getScheduleDays(sections)).toEqual([]);
    });
  });

  describe('resolveSelectedDay', () => {
    it('falls back to ALL_DAYS when removing the last show of the selected day (two-day schedule)', () => {
      // Reproduce issue #10: Wed + Thu saved, user selects Wed, removes Wed show.
      const beforeSections = groupScheduleByDay([wedShow1, thuShow]);
      const beforeDays = getScheduleDays(beforeSections);
      expect(beforeDays).toEqual(['2026-07-08', '2026-07-09']);

      const selectedDay = resolveSelectedDay('2026-07-08', beforeDays);
      expect(selectedDay).toBe('2026-07-08');

      // After removing the Wednesday show, only Thursday remains.
      const afterSections = groupScheduleByDay([thuShow]);
      const afterDays = getScheduleDays(afterSections);
      expect(afterDays).toEqual(['2026-07-09']);

      const nextSelectedDay = resolveSelectedDay(selectedDay, afterDays);
      expect(nextSelectedDay).toBe(ALL_DAYS);

      // Remaining Thursday show is visible under the resolved filter.
      const visible = filterSectionsByDay(afterSections, nextSelectedDay);
      expect(visible).toHaveLength(1);
      expect(visible[0].data).toEqual([thuShow]);
    });

    it('falls back to ALL_DAYS when removing the last show of the selected day with 3+ days', () => {
      const afterSections = groupScheduleByDay([thuShow, friShow]);
      const afterDays = getScheduleDays(afterSections);

      const nextSelectedDay = resolveSelectedDay('2026-07-08', afterDays);
      expect(nextSelectedDay).toBe(ALL_DAYS);

      const visible = filterSectionsByDay(afterSections, nextSelectedDay);
      expect(visible.flatMap((s) => s.data)).toEqual([thuShow, friShow]);
    });

    it('falls back to ALL_DAYS when a post-midnight show was the only show on the selected day', () => {
      const beforeSections = groupScheduleByDay([wedLateNightShow, thuShow]);
      expect(getScheduleDays(beforeSections)).toEqual(['2026-07-08', '2026-07-09']);

      const afterSections = groupScheduleByDay([thuShow]);
      const nextSelectedDay = resolveSelectedDay('2026-07-08', getScheduleDays(afterSections));
      expect(nextSelectedDay).toBe(ALL_DAYS);
    });

    it('keeps the selected day when that day still has saved shows', () => {
      const afterSections = groupScheduleByDay([wedShow2, thuShow]);
      const afterDays = getScheduleDays(afterSections);

      const nextSelectedDay = resolveSelectedDay('2026-07-08', afterDays);
      expect(nextSelectedDay).toBe('2026-07-08');

      const visible = filterSectionsByDay(afterSections, nextSelectedDay);
      expect(visible).toHaveLength(1);
      expect(visible[0].data).toEqual([wedShow2]);
    });

    it('keeps ALL_DAYS regardless of available schedule days', () => {
      expect(resolveSelectedDay(ALL_DAYS, ['2026-07-08', '2026-07-09'])).toBe(ALL_DAYS);
      expect(resolveSelectedDay(ALL_DAYS, ['2026-07-09'])).toBe(ALL_DAYS);
      expect(resolveSelectedDay(ALL_DAYS, [])).toBe(ALL_DAYS);
    });

    it('falls back to ALL_DAYS when all timed shows are removed, leaving TBA shows visible', () => {
      const afterSections = groupScheduleByDay([tbaShow]);
      const nextSelectedDay = resolveSelectedDay('2026-07-08', getScheduleDays(afterSections));
      expect(nextSelectedDay).toBe(ALL_DAYS);

      const visible = filterSectionsByDay(afterSections, nextSelectedDay);
      expect(visible).toHaveLength(1);
      expect(visible[0].title).toBe(SET_TIME_TBA_TITLE);
      expect(visible[0].data).toEqual([tbaShow]);
    });

    it('falls back to ALL_DAYS when the schedule becomes completely empty', () => {
      expect(resolveSelectedDay('2026-07-08', [])).toBe(ALL_DAYS);
    });
  });

  describe('filterSectionsByDay', () => {
    it('returns all sections when ALL_DAYS is selected', () => {
      const sections = groupScheduleByDay([wedShow1, thuShow, tbaShow]);
      expect(filterSectionsByDay(sections, ALL_DAYS)).toEqual(sections);
    });

    it('returns only sections matching the selected festival day', () => {
      const sections = groupScheduleByDay([wedShow1, wedLateNightShow, thuShow, tbaShow]);
      const filtered = filterSectionsByDay(sections, '2026-07-08');
      expect(filtered).toHaveLength(1);
      expect(filtered[0].data).toEqual([wedShow1, wedLateNightShow]);
    });
  });
});
