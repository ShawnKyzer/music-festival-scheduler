import React, { useEffect, useMemo, useState } from 'react';
import { View, FlatList, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { ShowCard } from '../../src/components/ShowCard';
import { DaySelector, ALL_DAYS } from '../../src/components/DaySelector';
import { SearchBar } from '../../src/components/SearchBar';
import { Colors } from '../../src/constants/theme';
import { useFestival } from '../../src/context/FestivalContext';
import { useLineup } from '../../src/hooks/useLineup';
import { filterShowsByArtist, getLineupEmptyMessage } from '../../src/utils/lineupSearch';

export default function LineupScreen() {
  const { festival } = useFestival();
  const [searchQuery, setSearchQuery] = useState('');
  const {
    days,
    selectedDay,
    setSelectedDay,
    shows,
    scheduledIds,
    loading,
    isRefreshingScheduledIds,
    handleToggle,
  } = useLineup(festival.id, ALL_DAYS);

  useEffect(() => {
    setSearchQuery('');
  }, [festival.id]);

  const filteredShows = useMemo(
    () => filterShowsByArtist(shows, searchQuery),
    [shows, searchQuery]
  );

  const hasSearchQuery = searchQuery.trim() !== '';
  const isDayFiltered = days.length > 0 && selectedDay !== ALL_DAYS;

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={Colors.primary} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <SearchBar value={searchQuery} onChangeText={setSearchQuery} />
      {days.length > 0 ? (
        <DaySelector days={days} selectedDay={selectedDay} onSelect={setSelectedDay} showAll />
      ) : (
        <Text style={styles.tbaNote}>
          {hasSearchQuery
            ? `${filteredShows.length} of ${shows.length} artists · stages and set times TBA`
            : `${shows.length} artists announced · stages and set times TBA`}
        </Text>
      )}
      <FlatList
        data={filteredShows}
        keyExtractor={(item) => item.id.toString()}
        renderItem={({ item }) => (
          <ShowCard
            show={item}
            isScheduled={scheduledIds.has(item.id)}
            onToggle={handleToggle}
            toggleDisabled={isRefreshingScheduledIds}
          />
        )}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        ListEmptyComponent={
          <Text style={styles.emptyText}>
            {getLineupEmptyMessage(searchQuery, isDayFiltered)}
          </Text>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: Colors.background,
  },
  list: {
    paddingHorizontal: 16,
    paddingBottom: 20,
  },
  emptyText: {
    color: Colors.textSecondary,
    textAlign: 'center',
    marginTop: 40,
    fontSize: 15,
  },
  tbaNote: {
    color: Colors.textSecondary,
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
    paddingVertical: 12,
  },
});
