import { Image, Pressable } from 'react-native';
import { useRouter } from 'expo-router';

// Logo Gjizë en haut à gauche de chaque page : ramène à l'accueil.
export function LogoButton() {
  const router = useRouter();
  return (
    <Pressable
      onPress={() => {
        // Ferme les pages ouvertes par-dessus les onglets, puis va sur Accueil.
        if (router.canDismiss()) router.dismissAll();
        router.navigate('/');
      }}
      accessibilityRole="link"
      accessibilityLabel="Gjizë, retour à l'accueil"
      hitSlop={8}
      style={({ pressed }) => pressed && { opacity: 0.7 }}
    >
      {/* Ratio de l'image : 1262 × 600 (chat cuisinier + « Gjizë ») */}
      <Image source={require('../assets/logo.png')} style={{ width: 97, height: 46 }} resizeMode="contain" />
    </Pressable>
  );
}
