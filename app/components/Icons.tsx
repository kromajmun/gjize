import Svg, { Circle, G, Path, Rect } from 'react-native-svg';

type IconProps = { size?: number; color: string; strokeWidth?: number };

const base = (size: number) => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
});

export function PotIcon({ size = 22, color, strokeWidth = 2 }: IconProps) {
  return (
    <Svg {...base(size)} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M4 11h16a8 8 0 0 1-16 0z" />
      <Path d="M9 7c0-1.5 1-2 1-3.5M13 7c0-1.5 1-2 1-3.5" />
    </Svg>
  );
}

// --- Chats porte-bonheur de la barre d'onglets -------------------------------
// Style « maneki-neko » au trait : tête ronde, oreilles pointues, yeux fermés
// qui sourient, petite bouche. Chaque onglet ajoute son accessoire.

/** Tête de chat commune (haut de l'icône), pour Recettes, Planning, Ingrédients. */
function CatHead({ color }: { color: string }) {
  return (
    <G>
      <Path d="M8.6 5 6 2.4 5.4 7C5 10 7.4 12.6 12 12.6S19 10 18.6 7L18 2.4 15.4 5Q12 4.2 8.6 5Z" />
      <Path d="M8.6 8.3q1-1 2 0M13.4 8.3q1-1 2 0" />
      <Circle cx={12} cy={9.3} r={0.45} fill={color} stroke="none" />
      <Path d="M11.1 10.2q.45.6.9 0 .45.6.9 0" />
    </G>
  );
}

const catSvg = (size: number, color: string, strokeWidth: number) => ({
  ...base(size),
  stroke: color,
  strokeWidth,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
});

/** Accueil : chat porte-bonheur qui salue de la patte, collier et grelot. */
export function LuckyCatIcon({ size = 22, color, strokeWidth = 1.6 }: IconProps) {
  return (
    <Svg {...catSvg(size, color, strokeWidth)}>
      <Path d="M6.6 6.4 4.2 3.8 3.6 8.6c-.4 4 2.2 7 5.7 7s6.1-3 5.7-7l-.6-4.8L12 6.4Q9.3 5.6 6.6 6.4Z" />
      <Path d="M5.9 10.1q1-1 2 0M10.7 10.1q1-1 2 0" />
      <Circle cx={9.3} cy={11.4} r={0.45} fill={color} stroke="none" />
      <Path d="M8.4 12.3q.45.6.9 0 .45.6.9 0" />
      {/* Patte levée qui salue */}
      <Rect x={16.2} y={3.4} width={4} height={10.6} rx={2} />
      <Path d="M17.6 3.6v1.3M18.8 3.6v1.3" />
      {/* Collier et grelot */}
      <Path d="M5.2 15q4.1 1.9 8.2 0" />
      <Circle cx={9.3} cy={17.9} r={1.4} />
      <Path d="M9.3 18.5v.8" />
    </Svg>
  );
}

/** Recettes : chat qui tient une marmite. */
export function CatPotIcon({ size = 22, color, strokeWidth = 1.6 }: IconProps) {
  return (
    <Svg {...catSvg(size, color, strokeWidth)}>
      <CatHead color={color} />
      <Path d="M4.5 14.2h15M5.2 14.2v4.3a2.5 2.5 0 0 0 2.5 2.5h8.6a2.5 2.5 0 0 0 2.5-2.5v-4.3M5.2 15.8H3.6M18.8 15.8h1.6" />
      <Path d="M7.6 14.2c0-1.3 2-1.3 2 0M14.4 14.2c0-1.3 2-1.3 2 0" />
    </Svg>
  );
}

/** Planning : chat qui passe la tête au-dessus d'un calendrier. */
export function CatCalendarIcon({ size = 22, color, strokeWidth = 1.6 }: IconProps) {
  return (
    <Svg {...catSvg(size, color, strokeWidth)}>
      <CatHead color={color} />
      <Rect x={4} y={14.2} width={16} height={7} rx={2} />
      <Path d="M7.6 14.2c0-1.3 2-1.3 2 0M14.4 14.2c0-1.3 2-1.3 2 0" />
      <Circle cx={8} cy={18} r={0.75} fill={color} stroke="none" />
      <Circle cx={12} cy={18} r={0.75} fill={color} stroke="none" />
      <Circle cx={16} cy={18} r={0.75} fill={color} stroke="none" />
    </Svg>
  );
}

/** Ingrédients : chat qui tient une carotte. */
export function CatCarrotIcon({ size = 22, color, strokeWidth = 1.6 }: IconProps) {
  return (
    <Svg {...catSvg(size, color, strokeWidth)}>
      <CatHead color={color} />
      <Path d="M18 14.6c1.4 0 2.3 1 2.3 2.2S19.4 19 18 19L5.2 17.6a.8.8 0 0 1 0-1.6z" />
      <Path d="M20.3 16.8l2-1.7M20.3 16.8l2.2.3M20.3 16.8l1.3 2.1" />
      <Path d="M8 14.8c0-1.3 2-1.3 2 0M14 14.5c0-1.3 2-1.3 2 0" />
    </Svg>
  );
}

export function ChefCatIcon({ size = 22, color, strokeWidth = 1.5 }: IconProps) {
  // Petit chat cuisinier, style dessin à la main : grande toque (bouffant
  // nuageux + haut bandeau), tête large, petits yeux, joues roses, bouche « ω ».
  return (
    <Svg {...base(size)} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      {/* Toque : bouffant à deux bosses avec un pli bouclé, puis bandeau haut */}
      <Path d="M9.1 6.3C6.4 6.4 5.4 3.3 7.6 2.4c.9-1.7 3.4-1.9 4.6-.6 1.5-1.2 4.1-.6 4.5 1.3 1.9.8 1.4 3.4-.8 3.3" />
      <Path d="M9.4 4.4c.7.9 1.7.8 2.3-.2.6 1.1 1.8 1.2 2.6.2" />
      <Path d="M9.1 6.2v3.9M15.9 6.2v3.9M9.6 8.4h5.8" />
      {/* Tête large et oreilles */}
      <Path d="M9.1 10.1 5.5 7.6l-1.1 4.9c-.9 4.4 2.7 8.4 7.6 8.4s8.5-4 7.6-8.4l-1.1-4.9-3.6 2.5" />
      {/* Joues roses (teinte légère) */}
      <Circle cx={7.6} cy={16.1} r={1.2} fill={color} opacity={0.25} stroke="none" />
      <Circle cx={16.4} cy={16.1} r={1.2} fill={color} opacity={0.25} stroke="none" />
      {/* Petits yeux, truffe, bouche « ω » */}
      <Circle cx={9.3} cy={13.8} r={0.85} fill={color} stroke="none" />
      <Circle cx={14.7} cy={13.8} r={0.85} fill={color} stroke="none" />
      <Circle cx={12} cy={15.3} r={0.6} fill={color} stroke="none" />
      <Path d="M10.4 16.3c.5.9 1.4.9 1.6 0 .2.9 1.1.9 1.6 0" />
      {/* Moustaches */}
      <Path d="M1.5 14.6c1.3-.1 2.4.1 3.4.5M1.8 17.2c1.1-.5 2.2-.7 3.2-.6M22.5 14.6c-1.3-.1-2.4.1-3.4.5M22.2 17.2c-1.1-.5-2.2-.7-3.2-.6" />
    </Svg>
  );
}

export function HomeIcon({ size = 22, color, strokeWidth = 2.1 }: IconProps) {
  return (
    <Svg {...base(size)} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M4 10.5L12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z" />
    </Svg>
  );
}

export function CalendarIcon({ size = 22, color, strokeWidth = 2.2 }: IconProps) {
  return (
    <Svg {...base(size)} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      <Rect x={4} y={5} width={16} height={15} rx={3} />
      <Path d="M4 10h16M9 3v4M15 3v4" />
    </Svg>
  );
}

export function SearchIcon({ size = 22, color, strokeWidth = 2.2 }: IconProps) {
  return (
    <Svg {...base(size)} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round">
      <Circle cx={11} cy={11} r={7} />
      <Path d="M20 20l-3.5-3.5" />
    </Svg>
  );
}

export function CarrotIcon({ size = 22, color, strokeWidth = 2 }: IconProps) {
  return (
    <Svg {...base(size)} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      {/* Corps de la carotte, en diagonale, puis ses fanes */}
      <Path d="M14.6 9.4c-1.9-1.9-4.9-1.8-6.7.1L3.6 18.9a1.1 1.1 0 0 0 1.5 1.5l9.4-4.3c1.9-1.8 2-4.8.1-6.7z" />
      <Path d="M8.5 13.5l1.3 1.3M10.8 11.2l1 1" />
      <Path d="M14.6 9.4L16.5 4M14.6 9.4L20 7.5M14.6 9.4l4-4" />
    </Svg>
  );
}

export function PlusIcon({ size = 20, color, strokeWidth = 2.4 }: IconProps) {
  return (
    <Svg {...base(size)} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round">
      <Path d="M12 5v14M5 12h14" />
    </Svg>
  );
}

export function ClockIcon({ size = 16, color, strokeWidth = 2.2 }: IconProps) {
  return (
    <Svg {...base(size)} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      <Circle cx={12} cy={12} r={8.5} />
      <Path d="M12 7.5V12l3 2" />
    </Svg>
  );
}

export function FilterIcon({ size = 18, color, strokeWidth = 2.2 }: IconProps) {
  return (
    <Svg {...base(size)} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round">
      <Path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
      <Circle cx={16} cy={7} r={2} />
      <Circle cx={10} cy={17} r={2} />
    </Svg>
  );
}

/** Cœur des favoris : plein quand `filled`, contour sinon. */
export function HeartIcon({ size = 20, color, strokeWidth = 2.1, filled = false }: IconProps & { filled?: boolean }) {
  return (
    <Svg {...base(size)} stroke={color} fill={filled ? color : 'none'} strokeWidth={strokeWidth} strokeLinejoin="round">
      <Path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.3a4.3 4.3 0 0 1 7.5 2.5C19.5 15.4 12 20 12 20z" />
    </Svg>
  );
}

