import React, { forwardRef, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  PixelRatio,
  type LayoutChangeEvent,
} from 'react-native';
import { Colors } from '../constants/theme';
import { formatDateRange, formatSetTime } from '../utils/format';
import {
  MAX_SHARE_SHOWS,
  getShareLayoutWidth,
  getShareMaxLayoutHeight,
  limitShareSections,
  normalizePixelRatio,
  scaleShareDimension,
} from '../utils/shareImage';
import type { Festival, ScheduleEntry } from '../types';

interface Section {
  title: string;
  data: ScheduleEntry[];
}

interface ShareableScheduleProps {
  festival: Festival;
  sections: Section[];
  dayFilter?: string | null;
  onLayout?: (event: LayoutChangeEvent) => void;
  maxShows?: number;
  pixelRatio?: number;
}

export const ShareableSchedule = forwardRef<View, ShareableScheduleProps>(
  function ShareableSchedule(
    { festival, sections, dayFilter, onLayout, maxShows = MAX_SHARE_SHOWS, pixelRatio },
    ref
  ) {
    const dpr = normalizePixelRatio(pixelRatio ?? PixelRatio.get());
    const styles = useMemo(() => createStyles(dpr), [dpr]);

    const { sections: visibleSections, omittedCount } = useMemo(
      () => limitShareSections(sections, maxShows),
      [sections, maxShows]
    );

    const canFilterByDay = !dayFilter && sections.length > 1;

    const dayLabel = dayFilter
      ? new Date(dayFilter + 'T12:00:00').toLocaleDateString([], {
          weekday: 'long',
          month: 'long',
          day: 'numeric',
        })
      : null;

    return (
      <View
        ref={ref}
        style={styles.container}
        collapsable={false}
        onLayout={onLayout}
      >
        {/* Branded Header */}
        <View style={styles.header}>
          <Text allowFontScaling={false} style={styles.headerTitle}>
            {festival.name.toUpperCase()}
          </Text>
          <Text allowFontScaling={false} style={styles.headerSubtitle}>
            {formatDateRange(festival.startDate, festival.endDate)} · {festival.city}
          </Text>
          {dayLabel && (
            <Text allowFontScaling={false} style={styles.headerDay}>
              {dayLabel}
            </Text>
          )}
          <View style={styles.headerDivider} />
          <Text allowFontScaling={false} style={styles.headerLabel}>
            MY SCHEDULE
          </Text>
        </View>

        {/* Schedule Content */}
        {visibleSections.map((section) => (
          <View key={section.title} style={styles.section}>
            <Text allowFontScaling={false} style={styles.sectionTitle}>
              {section.title}
            </Text>
            {section.data.map((item) => (
              <View key={item.id} style={styles.showRow}>
                <View style={styles.timeColumn}>
                  {item.startTime ? (
                    <>
                      <Text allowFontScaling={false} style={styles.timeText}>
                        {formatSetTime(item.startTime)}
                      </Text>
                      <Text allowFontScaling={false} style={styles.timeDivider}>
                        –
                      </Text>
                      <Text allowFontScaling={false} style={styles.timeText}>
                        {formatSetTime(item.endTime)}
                      </Text>
                    </>
                  ) : (
                    <Text allowFontScaling={false} style={styles.timeText}>
                      TBA
                    </Text>
                  )}
                </View>
                <View style={styles.showDetails}>
                  <Text allowFontScaling={false} style={styles.artistName}>
                    {item.artist}
                  </Text>
                  <Text allowFontScaling={false} style={styles.stageName}>
                    {item.stageName ?? 'Stage TBA'}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        ))}

        {/* Truncation notice when schedule exceeds MAX_SHARE_SHOWS */}
        {omittedCount > 0 && (
          <View style={styles.truncationBanner}>
            <Text allowFontScaling={false} style={styles.truncationText}>
              +{omittedCount} more {omittedCount === 1 ? 'show' : 'shows'} not shown
            </Text>
            {canFilterByDay && (
              <Text allowFontScaling={false} style={styles.truncationSubtext}>
                Filter by day to share your full schedule
              </Text>
            )}
          </View>
        )}

        {/* Footer */}
        <View style={styles.footer}>
          <View style={styles.footerDivider} />
          <Text allowFontScaling={false} style={styles.footerText}>
            Shared from Festival Scheduler
          </Text>
        </View>
      </View>
    );
  }
);

function createStyles(pixelRatio: number) {
  const s = (px: number) => scaleShareDimension(px, pixelRatio);

  return StyleSheet.create({
    container: {
      width: getShareLayoutWidth(pixelRatio),
      maxHeight: getShareMaxLayoutHeight(pixelRatio),
      overflow: 'hidden',
      backgroundColor: Colors.background,
      padding: s(48),
    },
    header: {
      alignItems: 'center',
      marginBottom: s(40),
    },
    headerTitle: {
      color: Colors.primary,
      fontSize: s(56),
      fontWeight: '800',
      letterSpacing: s(4),
    },
    headerSubtitle: {
      color: Colors.textSecondary,
      fontSize: s(28),
      fontWeight: '500',
      marginTop: s(8),
    },
    headerDay: {
      color: Colors.primaryLight,
      fontSize: s(32),
      fontWeight: '700',
      marginTop: s(16),
    },
    headerDivider: {
      width: s(120),
      height: s(4),
      backgroundColor: Colors.primary,
      borderRadius: s(2),
      marginTop: s(24),
    },
    headerLabel: {
      color: Colors.text,
      fontSize: s(24),
      fontWeight: '700',
      letterSpacing: s(2),
      marginTop: s(20),
    },
    section: {
      marginBottom: s(32),
    },
    sectionTitle: {
      color: Colors.primaryLight,
      fontSize: s(28),
      fontWeight: '700',
      marginBottom: s(16),
      paddingBottom: s(8),
      borderBottomWidth: s(2),
      borderBottomColor: Colors.surfaceLight,
    },
    showRow: {
      flexDirection: 'row',
      backgroundColor: Colors.surface,
      borderRadius: s(16),
      padding: s(20),
      marginBottom: s(12),
      alignItems: 'center',
      borderWidth: s(1),
      borderColor: Colors.border,
    },
    timeColumn: {
      alignItems: 'center',
      width: s(120),
      marginRight: s(20),
    },
    timeText: {
      color: Colors.primaryLight,
      fontSize: s(22),
      fontWeight: '600',
    },
    timeDivider: {
      color: Colors.textSecondary,
      fontSize: s(16),
      marginVertical: s(2),
    },
    showDetails: {
      flex: 1,
    },
    artistName: {
      color: Colors.text,
      fontSize: s(26),
      fontWeight: '700',
      marginBottom: s(4),
    },
    stageName: {
      color: Colors.textSecondary,
      fontSize: s(20),
    },
    truncationBanner: {
      alignItems: 'center',
      backgroundColor: Colors.surface,
      borderRadius: s(16),
      paddingVertical: s(20),
      paddingHorizontal: s(24),
      marginBottom: s(16),
      borderWidth: s(1),
      borderColor: Colors.border,
    },
    truncationText: {
      color: Colors.primaryLight,
      fontSize: s(24),
      fontWeight: '700',
    },
    truncationSubtext: {
      color: Colors.textSecondary,
      fontSize: s(20),
      marginTop: s(6),
    },
    footer: {
      alignItems: 'center',
      marginTop: s(32),
      paddingTop: s(24),
    },
    footerDivider: {
      width: s(80),
      height: s(3),
      backgroundColor: Colors.surfaceLight,
      borderRadius: s(2),
      marginBottom: s(16),
    },
    footerText: {
      color: Colors.textSecondary,
      fontSize: s(18),
      fontWeight: '500',
    },
  });
}
