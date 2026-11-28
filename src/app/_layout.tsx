import { Stack } from 'expo-router';
import { DarkTheme, DefaultTheme, ThemeProvider } from 'expo-router/react-navigation';
import * as SplashScreen from 'expo-splash-screen';
import { useColorScheme } from 'react-native';

import { AnimatedSplashOverlay } from '@/components/animated-icon';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const colorScheme = useColorScheme();

  const customDarkTheme = {
    ...DarkTheme,
    colors: {
      ...DarkTheme.colors,
      background: '#0B1325',
      card: '#1C2541',
      text: '#FFFFFF',
      border: '#3066BE',
      notification: '#FFD200',
    },
  };

  const customLightTheme = {
    ...DefaultTheme,
    colors: {
      ...DefaultTheme.colors,
      background: '#FFFFFF',
      card: '#F1F5F9',
      text: '#0F172A',
      border: '#CBD5E1',
      notification: '#B45309',
    },
  };

  return (
    <ThemeProvider value={colorScheme === 'dark' ? customDarkTheme : customLightTheme}>
      <AnimatedSplashOverlay />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="(auth)/login" />
        <Stack.Screen name="(auth)/register" />
        <Stack.Screen name="(home)/choose-assistance" />
        <Stack.Screen name="(home)/visual-home" />
        <Stack.Screen name="(home)/auditory-home" />
        <Stack.Screen name="(home)/navigation-active" />
        <Stack.Screen name="(home)/reading-options" />
        <Stack.Screen name="(home)/visual-profile" />
        <Stack.Screen name="(home)/visual-settings" />
        <Stack.Screen name="(home)/visual-contacts" />
        <Stack.Screen name="(home)/auditory-contacts" />
        <Stack.Screen name="(home)/auditory-phrases" />
        <Stack.Screen name="(home)/auditory-profile" />
      </Stack>
    </ThemeProvider>
  );
}
