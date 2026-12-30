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
  MAX_SHARE_IMAGE_HEIGHT_PX,
  MAX_SHARE_SHOWS,
  SHARE_LAYOUT,
  getShareLayoutWidth,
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
  maxHeightPx?: number;
  pixelRatio?: number;
}

export const ShareableSchedule = forwardRef<View, ShareableScheduleProps>(
  function ShareableSchedule(
    {
      festival,
      sections,
      dayFilter,
      onLayout,
      maxShows = MAX_SHARE_SHOWS,
      maxHeightPx = MAX_SHARE_IMAGE_HEIGHT_PX,
      pixelRatio,
    },
    ref
  ) {
    const dpr = normalizePixelRatio(pixelRatio ?? PixelRatio.get());
    const styles = useMemo(() => createStyles(dpr), [dpr]);

    const canFilterByDay = !dayFilter && sections.length > 1;
    const headerTitle = festival.name.toUpperCase();
    const headerSubtitle = `${formatDateRange(festival.startDate, festival.endDate)} · ${festival.city}`;

    const dayLabel = dayFilter
      ? new Date(dayFilter + 'T12:00:00').toLocaleDateString([], {
          weekday: 'long',
          month: 'long',
          day: 'numeric',
        })
      : null;

    const { sections: visibleSections, omittedCount } = useMemo(
      () =>
        limitShareSections(sections, {
          maxShows,
          maxHeightPx,
          headerTitle,
          headerSubtitle,
          dayLabel,
          canFilterByDay,
        }),
      [
        sections,
        maxShows,
        maxHeightPx,
        headerTitle,
        headerSubtitle,
        dayLabel,
        canFilterByDay,
      ]
    );

    return (
      <View
        ref={ref}
        style={styles.container}
        collapsable={false}
        onLayout={onLayout}
      >
        {/* Branded Header */}
        <View style={styles.header}>
          <Text
            allowFontScaling={false}
            numberOfLines={SHARE_LAYOUT.headerTitleMaxLines}
            ellipsizeMode="tail"
            style={styles.headerTitle}
          >
            {headerTitle}
          </Text>
          <Text
            allowFontScaling={false}
            numberOfLines={SHARE_LAYOUT.headerSubtitleMaxLines}
            ellipsizeMode="tail"
            style={styles.headerSubtitle}
          >
            {headerSubtitle}
          </Text>
          {dayLabel && (
            <Text
              allowFontScaling={false}
              numberOfLines={SHARE_LAYOUT.headerDayMaxLines}
              ellipsizeMode="tail"
              style={styles.headerDay}
            >
              {dayLabel}
            </Text>
          )}
          <View style={styles.headerDivider} />
          <Text
            allowFontScaling={false}
            numberOfLines={SHARE_LAYOUT.headerLabelMaxLines}
            style={styles.headerLabel}
          >
            MY SCHEDULE
          </Text>
        </View>

        {/* Schedule Content */}
        {visibleSections.map((section) => (
          <View key={section.title} style={styles.section}>
            <Text
              allowFontScaling={false}
              numberOfLines={SHARE_LAYOUT.sectionTitleMaxLines}
              ellipsizeMode="tail"
              style={styles.sectionTitle}
            >
              {section.title}
            </Text>
            {section.data.map((item) => (
              <View key={item.id} style={styles.showRow}>
                <View style={styles.timeColumn}>
                  {item.startTime ? (
                    <>
                      <Text
                        allowFontScaling={false}
                        numberOfLines={1}
                        style={styles.timeText}
                      >
                        {formatSetTime(item.startTime)}
                      </Text>
                      <Text
                        allowFontScaling={false}
                        numberOfLines={1}
                        style={styles.timeDivider}
                      >
                        –
                      </Text>
                      <Text
                        allowFontScaling={false}
                        numberOfLines={1}
                        style={styles.timeText}
                      >
                        {formatSetTime(item.endTime)}
                      </Text>
                    </>
                  ) : (
                    <Text
                      allowFontScaling={false}
                      numberOfLines={1}
                      style={styles.timeText}
                    >
                      TBA
                    </Text>
                  )}
                </View>
                <View style={styles.showDetails}>
                  <Text
                    allowFontScaling={false}
                    numberOfLines={SHARE_LAYOUT.artistMaxLines}
                    ellipsizeMode="tail"
                    style={styles.artistName}
                  >
                    {item.artist}
                  </Text>
                  <Text
                    allowFontScaling={false}
                    numberOfLines={SHARE_LAYOUT.stageMaxLines}
                    ellipsizeMode="tail"
                    style={styles.stageName}
                  >
                    {item.stageName ?? 'Stage TBA'}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        ))}

        {/* Truncation notice when schedule is capped by show count or height */}
        {omittedCount > 0 && (
          <View style={styles.truncationBanner}>
            <Text
              allowFontScaling={false}
              numberOfLines={SHARE_LAYOUT.truncationTextMaxLines}
              ellipsizeMode="tail"
              style={styles.truncationText}
            >
              +{omittedCount} more {omittedCount === 1 ? 'show' : 'shows'} not shown
            </Text>
            {canFilterByDay && (
              <Text
                allowFontScaling={false}
                numberOfLines={SHARE_LAYOUT.truncationSubtextMaxLines}
                ellipsizeMode="tail"
                style={styles.truncationSubtext}
              >
                Filter by day to share your full schedule
              </Text>
            )}
          </View>
        )}

        {/* Footer */}
        <View style={styles.footer}>
          <View style={styles.footerDivider} />
          <Text
            allowFontScaling={false}
            numberOfLines={SHARE_LAYOUT.footerTextMaxLines}
            style={styles.footerText}
          >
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
      backgroundColor: Colors.background,
      padding: s(SHARE_LAYOUT.containerPadding),
    },
    header: {
      alignItems: 'center',
      marginBottom: s(SHARE_LAYOUT.headerMarginBottom),
    },
    headerTitle: {
      color: Colors.primary,
      fontSize: s(SHARE_LAYOUT.headerTitleFontSize),
      lineHeight: s(SHARE_LAYOUT.headerTitleLineHeight),
      fontWeight: '800',
      letterSpacing: s(SHARE_LAYOUT.headerTitleLetterSpacing),
      textAlign: 'center',
      includeFontPadding: false,
    },
    headerSubtitle: {
      color: Colors.textSecondary,
      fontSize: s(SHARE_LAYOUT.headerSubtitleFontSize),
      lineHeight: s(SHARE_LAYOUT.headerSubtitleLineHeight),
      fontWeight: '500',
      marginTop: s(SHARE_LAYOUT.headerSubtitleMarginTop),
      textAlign: 'center',
      includeFontPadding: false,
    },
    headerDay: {
      color: Colors.primaryLight,
      fontSize: s(SHARE_LAYOUT.headerDayFontSize),
      lineHeight: s(SHARE_LAYOUT.headerDayLineHeight),
      fontWeight: '700',
      marginTop: s(SHARE_LAYOUT.headerDayMarginTop),
      textAlign: 'center',
      includeFontPadding: false,
    },
    headerDivider: {
      width: s(120),
      height: s(SHARE_LAYOUT.headerDividerHeight),
      backgroundColor: Colors.primary,
      borderRadius: s(2),
      marginTop: s(SHARE_LAYOUT.headerDividerMarginTop),
    },
    headerLabel: {
      color: Colors.text,
      fontSize: s(SHARE_LAYOUT.headerLabelFontSize),
      lineHeight: s(SHARE_LAYOUT.headerLabelLineHeight),
      fontWeight: '700',
      letterSpacing: s(SHARE_LAYOUT.headerLabelLetterSpacing),
      marginTop: s(SHARE_LAYOUT.headerLabelMarginTop),
      includeFontPadding: false,
    },
    section: {
      marginBottom: s(SHARE_LAYOUT.sectionMarginBottom),
    },
    sectionTitle: {
      color: Colors.primaryLight,
      fontSize: s(SHARE_LAYOUT.sectionTitleFontSize),
      lineHeight: s(SHARE_LAYOUT.sectionTitleLineHeight),
      fontWeight: '700',
      marginBottom: s(SHARE_LAYOUT.sectionTitleMarginBottom),
      paddingBottom: s(SHARE_LAYOUT.sectionTitlePaddingBottom),
      borderBottomWidth: s(SHARE_LAYOUT.sectionTitleBorderBottomWidth),
      borderBottomColor: Colors.surfaceLight,
      includeFontPadding: false,
    },
    showRow: {
      flexDirection: 'row',
      backgroundColor: Colors.surface,
      borderRadius: s(16),
      padding: s(SHARE_LAYOUT.showRowPadding),
      marginBottom: s(SHARE_LAYOUT.showRowMarginBottom),
      alignItems: 'center',
      borderWidth: s(SHARE_LAYOUT.showRowBorderWidth),
      borderColor: Colors.border,
    },
    timeColumn: {
      alignItems: 'center',
      width: s(SHARE_LAYOUT.timeColumnWidth),
      marginRight: s(SHARE_LAYOUT.timeColumnMarginRight),
    },
    timeText: {
      color: Colors.primaryLight,
      fontSize: s(SHARE_LAYOUT.timeTextFontSize),
      lineHeight: s(SHARE_LAYOUT.timeTextLineHeight),
      fontWeight: '600',
      includeFontPadding: false,
    },
    timeDivider: {
      color: Colors.textSecondary,
      fontSize: s(SHARE_LAYOUT.timeDividerFontSize),
      lineHeight: s(SHARE_LAYOUT.timeDividerLineHeight),
      marginVertical: s(SHARE_LAYOUT.timeDividerMarginVertical),
      includeFontPadding: false,
    },
    showDetails: {
      flex: 1,
    },
    artistName: {
      color: Colors.text,
      fontSize: s(SHARE_LAYOUT.artistFontSize),
      lineHeight: s(SHARE_LAYOUT.artistLineHeight),
      fontWeight: '700',
      marginBottom: s(SHARE_LAYOUT.artistMarginBottom),
      includeFontPadding: false,
    },
    stageName: {
      color: Colors.textSecondary,
      fontSize: s(SHARE_LAYOUT.stageFontSize),
      lineHeight: s(SHARE_LAYOUT.stageLineHeight),
      includeFontPadding: false,
    },
    truncationBanner: {
      alignItems: 'center',
      backgroundColor: Colors.surface,
      borderRadius: s(16),
      paddingVertical: s(SHARE_LAYOUT.truncationPaddingVertical),
      paddingHorizontal: s(SHARE_LAYOUT.truncationPaddingHorizontal),
      marginBottom: s(SHARE_LAYOUT.truncationMarginBottom),
      borderWidth: s(SHARE_LAYOUT.truncationBorderWidth),
      borderColor: Colors.border,
    },
    truncationText: {
      color: Colors.primaryLight,
      fontSize: s(SHARE_LAYOUT.truncationTextFontSize),
      lineHeight: s(SHARE_LAYOUT.truncationTextLineHeight),
      fontWeight: '700',
      textAlign: 'center',
      includeFontPadding: false,
    },
    truncationSubtext: {
      color: Colors.textSecondary,
      fontSize: s(SHARE_LAYOUT.truncationSubtextFontSize),
      lineHeight: s(SHARE_LAYOUT.truncationSubtextLineHeight),
      marginTop: s(SHARE_LAYOUT.truncationSubtextMarginTop),
      textAlign: 'center',
      includeFontPadding: false,
    },
    footer: {
      alignItems: 'center',
      marginTop: s(SHARE_LAYOUT.footerMarginTop),
      paddingTop: s(SHARE_LAYOUT.footerPaddingTop),
    },
    footerDivider: {
      width: s(80),
      height: s(SHARE_LAYOUT.footerDividerHeight),
      backgroundColor: Colors.surfaceLight,
      borderRadius: s(2),
      marginBottom: s(SHARE_LAYOUT.footerDividerMarginBottom),
    },
    footerText: {
      color: Colors.textSecondary,
      fontSize: s(SHARE_LAYOUT.footerTextFontSize),
      lineHeight: s(SHARE_LAYOUT.footerTextLineHeight),
      fontWeight: '500',
      includeFontPadding: false,
    },
  });
}
