import { Tabs } from 'expo-router';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { Image, type ImageSourcePropType, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts } from '../../lib/theme';

// Chaque onglet a son chat porte-bonheur (images en couleur, fond transparent).
const TABS: Record<string, { label: string; image: ImageSourcePropType }> = {
  index: { label: 'Accueil', image: require('../../assets/tabs/accueil.png') },
  recherche: { label: 'Recettes', image: require('../../assets/tabs/recettes.png') },
  planning: { label: 'Planning', image: require('../../assets/tabs/planning.png') },
  ingredients: { label: 'Ingrédients', image: require('../../assets/tabs/ingredients.png') },
};

// Barre d'onglets ancrée en bas, compacte (≈ 56 px + zone de sécurité) :
// icône + petit libellé sous chaque onglet ; l'onglet actif a une pastille
// rose poudré derrière son icône.
function TabBar({ state, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 6) }]}>
      {state.routes.map((route, index) => {
        const tab = TABS[route.name];
        if (!tab) return null;
        const focused = state.index === index;
        const { image, label } = tab;
        const tint = focused ? colors.accent : colors.textMuted;

        const onPress = () => {
          const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
          if (!focused && !event.defaultPrevented) navigation.navigate(route.name, route.params);
        };

        return (
          <Pressable
            key={route.key}
            onPress={onPress}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={label}
            style={styles.item}
          >
            <View style={[styles.pill, focused && styles.pillActive]}>
              <Image source={image} style={[styles.cat, !focused && styles.catIdle]} />
              <Text numberOfLines={1} style={[styles.label, { color: tint }, focused && styles.labelActive]}>
                {label}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function TabsLayout() {
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <TabBar {...props} />}>
      <Tabs.Screen name="index" options={{ title: 'Accueil' }} />
      <Tabs.Screen name="recherche" options={{ title: 'Recettes' }} />
      <Tabs.Screen name="planning" options={{ title: 'Planning' }} />
      <Tabs.Screen name="ingredients" options={{ title: 'Ingrédients' }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingTop: 5,
  },
  item: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 50,
  },
  // Pastille qui englobe l'icône et le libellé de l'onglet actif.
  pill: {
    minWidth: 64,
    alignItems: 'center',
    gap: 0,
    paddingHorizontal: 10,
    paddingTop: 3,
    paddingBottom: 4,
    borderRadius: 16,
  },
  pillActive: { backgroundColor: colors.accentMuted },
  cat: { width: 32, height: 32 },
  catIdle: { opacity: 0.75 },
  label: { fontSize: 11, fontFamily: fonts.medium },
  labelActive: { fontFamily: fonts.bold },
});
