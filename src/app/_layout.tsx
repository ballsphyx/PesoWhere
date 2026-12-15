import { FamiljenGrotesk_400Regular } from '@expo-google-fonts/familjen-grotesk/400Regular';
import { FamiljenGrotesk_500Medium } from '@expo-google-fonts/familjen-grotesk/500Medium';
import { FamiljenGrotesk_600SemiBold } from '@expo-google-fonts/familjen-grotesk/600SemiBold';
import { FamiljenGrotesk_700Bold } from '@expo-google-fonts/familjen-grotesk/700Bold';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useFonts } from 'expo-font';
import { DarkTheme, SplashScreen, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { colors, space } from '@/components/theme';
import { T } from '@/components/ui/text';
import { db, prepareDatabase } from '@/db/client';
import { DataProvider } from '@/db/provider';
import { LockGate } from '@/device/lock';
import { syncReminders } from '@/device/reminders';

SplashScreen.preventAutoHideAsync();

const theme = {
  ...DarkTheme,
  colors: { ...DarkTheme.colors, background: colors.ink, card: colors.ink, text: colors.text, border: colors.line, primary: colors.gold },
};

export default function RootLayout() {
  const [fontsReady, fontError] = useFonts({
    FamiljenGrotesk_400Regular, FamiljenGrotesk_500Medium, FamiljenGrotesk_600SemiBold, FamiljenGrotesk_700Bold, ...MaterialCommunityIcons.font,
  });
  const [database, setDatabase] = useState<'loading' | 'ready' | Error>('loading');

  useEffect(() => {
    prepareDatabase()
      .then(() => setDatabase('ready'))
      .catch((error) => setDatabase(error instanceof Error ? error : new Error(String(error))));
  }, []);

  const ready = (fontsReady || fontError) && database !== 'loading';
  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);

  if (!ready) return null;
  if (database instanceof Error) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: space.xl, gap: space.md, backgroundColor: colors.ink }}>
        <T variant="title">Your data couldn’t be opened</T>
        <T color={colors.muted}>Nothing was deleted. Close the app and open it again. If this keeps happening, don’t uninstall the app, because that would erase your data.</T>
        <T variant="small" color={colors.muted}>
          {database.message}
        </T>
      </View>
    );
  }
  return (
    <ThemeProvider value={theme}>
      <StatusBar style="light" />
      <DataProvider db={db} onChange={syncReminders}>
        <LockGate>
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.ink } }}>
            <Stack.Screen name="add" options={{ animation: 'slide_from_bottom' }} />
            <Stack.Screen name="pay/[id]" options={{ animation: 'slide_from_bottom' }} />
          </Stack>
        </LockGate>
      </DataProvider>
    </ThemeProvider>
  );
}
