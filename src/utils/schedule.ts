import { festivalDay } from './festivalDay';
import type { ScheduleEntry } from '../types';

export const ALL_DAYS = 'all';
export const SET_TIME_TBA_TITLE = 'Set Time TBA';

export interface ScheduleSection {
  title: string;
  data: ScheduleEntry[];
}

function formatSectionTitle(dateStr: string): string {
  const date = new Date(dateStr + 'T12:00:00');
  return date.toLocaleDateString([], {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });
}

// Shows without a published set time (sorted last by the query) go into a
// trailing "Set Time TBA" section.
export function groupScheduleByDay(entries: ScheduleEntry[]): ScheduleSection[] {
  const map = new Map<string, ScheduleEntry[]>();
  for (const entry of entries) {
    const title = entry.startTime
      ? formatSectionTitle(festivalDay(entry.startTime))
      : SET_TIME_TBA_TITLE;
    if (!map.has(title)) map.set(title, []);
    map.get(title)!.push(entry);
  }
  return Array.from(map.entries()).map(([title, data]) => ({ title, data }));
}

// Extract unique sorted festival days from schedule sections (timed shows only).
export function getScheduleDays(sections: ScheduleSection[]): string[] {
  const daySet = new Set<string>();
  for (const section of sections) {
    for (const entry of section.data) {
      if (entry.startTime) daySet.add(festivalDay(entry.startTime));
    }
  }
  return Array.from(daySet).sort();
}

// Fall back to ALL_DAYS when the selected day no longer has any saved shows.
export function resolveSelectedDay(
  selectedDay: string,
  scheduleDays: string[]
): string {
  if (selectedDay === ALL_DAYS) return ALL_DAYS;
  return scheduleDays.includes(selectedDay) ? selectedDay : ALL_DAYS;
}

export function filterSectionsByDay(
  sections: ScheduleSection[],
  selectedDay: string
): ScheduleSection[] {
  if (selectedDay === ALL_DAYS) return sections;
  return sections.filter((section) =>
    section.data.some(
      (entry) => entry.startTime && festivalDay(entry.startTime) === selectedDay
    )
  );
}
