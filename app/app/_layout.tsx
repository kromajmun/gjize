import { Stack } from 'expo-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import {
  useFonts,
  BricolageGrotesque_600SemiBold,
  BricolageGrotesque_800ExtraBold,
} from '@expo-google-fonts/bricolage-grotesque';
import { DMSans_400Regular, DMSans_500Medium, DMSans_600SemiBold, DMSans_700Bold } from '@expo-google-fonts/dm-sans';
import { LogoButton } from '../components/LogoButton';
import { colors, fonts } from '../lib/theme';

export default function RootLayout() {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            retry: 1,
          },
        },
      }),
  );

  const [fontsLoaded, fontError] = useFonts({
    BricolageGrotesque_600SemiBold,
    BricolageGrotesque_800ExtraBold,
    DMSans_400Regular,
    DMSans_500Medium,
    DMSans_600SemiBold,
    DMSans_700Bold,
  });

  // On attend les polices (ou leur échec) pour éviter un flash en police système.
  if (!fontsLoaded && !fontError) return null;

  return (
    <QueryClientProvider client={queryClient}>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.bg },
          headerShadowVisible: false,
          // Logo cliquable en haut à gauche de chaque page (retour à l'accueil).
          headerTitle: () => <LogoButton />,
          headerTitleAlign: 'left',
          headerTitleStyle: {
            fontFamily: fonts.display,
            fontSize: 18,
            color: colors.text,
          },
          headerBackTitleStyle: { fontFamily: fonts.medium },
          headerTintColor: colors.accent,
          contentStyle: { backgroundColor: colors.bg },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ title: 'Gjizë' }} />
        <Stack.Screen
          name="inspiration"
          options={{
            headerShown: false,
            // Carte posée sur l'écran d'accueil assombri (pas plein écran).
            presentation: 'transparentModal',
            animation: 'fade',
            contentStyle: { backgroundColor: 'transparent' },
          }}
        />
        <Stack.Screen
          name="import"
          options={{
            headerShown: false,
            // Grande modale posée sur l'écran assombri, avec la pluie de chats.
            presentation: 'transparentModal',
            animation: 'fade',
            contentStyle: { backgroundColor: 'transparent' },
          }}
        />
        <Stack.Screen name="recipe/[id]" options={{ title: '' }} />
        <Stack.Screen name="ingredients/[id]" options={{ title: '' }} />
        <Stack.Screen name="frigo" options={{ title: 'On a quoi dans le frigo ?' }} />
        <Stack.Screen
          name="frigo-choix"
          options={{
            headerShown: false,
            // Grande modale posée sur l'écran assombri, comme l'import.
            presentation: 'transparentModal',
            animation: 'fade',
            contentStyle: { backgroundColor: 'transparent' },
          }}
        />
        <Stack.Screen
          name="courses"
          options={{ headerShown: false, presentation: 'fullScreenModal', animation: 'slide_from_bottom' }}
        />
        <Stack.Screen
          name="cuisine/[id]"
          options={{ headerShown: false, presentation: 'fullScreenModal', animation: 'slide_from_bottom' }}
        />
      </Stack>
    </QueryClientProvider>
  );
}
