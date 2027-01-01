import React from 'react';
import { View, FlatList, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { ShowCard } from '../../src/components/ShowCard';
import { DaySelector, ALL_DAYS } from '../../src/components/DaySelector';
import { Colors } from '../../src/constants/theme';
import { useFestival } from '../../src/context/FestivalContext';
import { useLineup } from '../../src/hooks/useLineup';

export default function LineupScreen() {
  const { festival } = useFestival();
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

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={Colors.primary} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {days.length > 0 ? (
        <DaySelector days={days} selectedDay={selectedDay} onSelect={setSelectedDay} showAll />
      ) : (
        <Text style={styles.tbaNote}>
          {shows.length} artists announced · stages and set times TBA
        </Text>
      )}
      <FlatList
        data={shows}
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
        ListEmptyComponent={
          <Text style={styles.emptyText}>No shows on this day.</Text>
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
