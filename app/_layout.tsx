import { useEffect } from 'react';
import { Platform } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Colors } from '../src/constants/theme';
import { FestivalProvider } from '../src/context/FestivalContext';
import { cleanupUpdateApk } from '../src/hooks/useAppUpdate';

export default function RootLayout() {
  useEffect(() => {
    if (Platform.OS === 'android') {
      void cleanupUpdateApk();
    }
  }, []);

  return (
    <FestivalProvider>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: Colors.background },
          headerTintColor: Colors.text,
          headerTitleStyle: { fontWeight: '700' },
          contentStyle: { backgroundColor: Colors.background },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      </Stack>
    </FestivalProvider>
  );
}
