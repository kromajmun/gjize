import Svg, { Circle, Defs, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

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

export function MinusIcon({ size = 20, color, strokeWidth = 2.4 }: IconProps) {
  return (
    <Svg {...base(size)} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round">
      <Path d="M5 12h14" />
    </Svg>
  );
}

export function PencilIcon({ size = 16, color, strokeWidth = 2.1 }: IconProps) {
  return (
    <Svg {...base(size)} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M4 20h4L19 9a2.83 2.83 0 0 0-4-4L4 16v4Z" />
      <Path d="m13.5 6.5 4 4" />
    </Svg>
  );
}

export function ChevronDownIcon({ size = 14, color, strokeWidth = 2.4 }: IconProps) {
  return (
    <Svg {...base(size)} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      <Path d="m6 9 6 6 6-6" />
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


// --- Fiche recette -----------------------------------------------------------

/** Partager : trois nœuds reliés. */
export function ShareIcon({ size = 20, color, strokeWidth = 2 }: IconProps) {
  // Partage façon iOS : boîte ouverte en haut, flèche qui en sort vers le haut.
  return (
    <Svg {...base(size)} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M8.5 9.5H7a2 2 0 0 0-2 2V19a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7.5a2 2 0 0 0-2-2h-1.5" />
      <Path d="M12 14.5V2.8M8.4 6.3 12 2.8l3.6 3.5" />
    </Svg>
  );
}

export function LinkIcon({ size = 18, color, strokeWidth = 2.1 }: IconProps) {
  return (
    <Svg {...base(size)} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1" />
      <Path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1" />
    </Svg>
  );
}

/** Poignée ⠿ : « attraper pour déplacer ». */
export function GripIcon({ size = 14, color }: IconProps) {
  return (
    <Svg {...base(size)} fill={color}>
      {[6, 12, 18].map((y) => (
        <G key={y}>
          <Circle cx="9" cy={y} r="1.7" />
          <Circle cx="15" cy={y} r="1.7" />
        </G>
      ))}
    </Svg>
  );
}

/** Caddie : « chercher au Drive ». */
export function CartIcon({ size = 18, color, strokeWidth = 2.1 }: IconProps) {
  return (
    <Svg {...base(size)} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M3 4h2.2l2.3 10.4a1.5 1.5 0 0 0 1.5 1.1h8.3a1.5 1.5 0 0 0 1.5-1.1L20.5 8H6.3" />
      <Circle cx="9.5" cy="19.5" r="1.3" />
      <Circle cx="17" cy="19.5" r="1.3" />
    </Svg>
  );
}

/** Deux feuilles superposées : « copier ». */
export function CopyIcon({ size = 18, color, strokeWidth = 2.1 }: IconProps) {
  return (
    <Svg {...base(size)} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      <Rect x="9" y="9" width="11" height="11" rx="2.5" />
      <Path d="M15 9V6.5A2.5 2.5 0 0 0 12.5 4h-6A2.5 2.5 0 0 0 4 6.5v6A2.5 2.5 0 0 0 6.5 15H9" />
    </Svg>
  );
}

/** Bulle Messenger (éclair stylisé dans une bulle). */
export function MessengerIcon({ size = 18, color, strokeWidth = 2 }: IconProps) {
  return (
    <Svg {...base(size)} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M12 3C7 3 3 6.7 3 11.4c0 2.6 1.2 4.9 3.2 6.5V21l3-1.6c.9.3 1.8.4 2.8.4 5 0 9-3.7 9-8.4S17 3 12 3z" />
      <Path d="M7.5 13.5l3-3.2 2.3 2 3.7-2.8-3 3.2-2.3-2z" />
    </Svg>
  );
}

/** Four : façade, porte vitrée et boutons. */
export function OvenIcon({ size = 18, color, strokeWidth = 2 }: IconProps) {
  return (
    <Svg {...base(size)} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      <Rect x={3.5} y={3.5} width={17} height={17} rx={3} />
      <Path d="M3.5 8h17" />
      <Rect x={7} y={11} width={10} height={6} rx={1.5} />
      <Path d="M7 5.8h.01M10 5.8h.01M15 5.8h2" />
    </Svg>
  );
}

export function TrashIcon({ size = 16, color, strokeWidth = 2 }: IconProps) {
  return (
    <Svg {...base(size)} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 12.5h9l1-12.5M10.3 11v5M13.7 11v5" />
    </Svg>
  );
}

export function CheckIcon({ size = 14, color, strokeWidth = 3 }: IconProps) {
  return (
    <Svg {...base(size)} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M5 12.5l4.5 4.5L19 7.5" />
    </Svg>
  );
}

// --- Icônes de classement (saisons, régimes, profils) ------------------------

const lineSvg = (size: number, color: string, strokeWidth: number) => ({
  ...base(size),
  stroke: color,
  strokeWidth,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
});

/** Barre diagonale « sans … » commune à sans gluten / sans lactose. */
const NoBar = () => <Path d="M4 20L20 4" />;

export function SpringIcon({ size = 20, color, strokeWidth = 1.9 }: IconProps) {
  // Tulipe
  return (
    <Svg {...lineSvg(size, color, strokeWidth)}>
      <Path d="M7 4.5l2.6 2.2L12 3.5l2.4 3.2L17 4.5V9a5 5 0 0 1-10 0V4.5Z" />
      <Path d="M12 14v7" />
      <Path d="M12 20c-.4-2.4-2-3.9-4.6-4.2.3 2.5 2 4 4.6 4.2ZM12 18.5c.5-1.8 1.8-2.9 3.8-3.1-.3 1.9-1.6 3-3.8 3.1Z" />
    </Svg>
  );
}

export function SummerIcon({ size = 20, color, strokeWidth = 1.9 }: IconProps) {
  return (
    <Svg {...lineSvg(size, color, strokeWidth)}>
      <Circle cx={12} cy={12} r={4} />
      <Path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6" />
    </Svg>
  );
}

export function AutumnIcon({ size = 20, color, strokeWidth = 1.9 }: IconProps) {
  // Feuille d'érable simplifiée
  return (
    <Svg {...lineSvg(size, color, strokeWidth)}>
      <Path d="M12 2.5l1.6 3.6 2.6-1-.6 3.7 3.6-.9-1.3 3 2.6 1.2-4.5 3 .6 2.1-4.6-.9-4.6.9.6-2.1-4.5-3 2.6-1.2-1.3-3 3.6.9-.6-3.7 2.6 1z" />
      <Path d="M12 9v12.5" />
    </Svg>
  );
}

export function WinterIcon({ size = 20, color, strokeWidth = 1.9 }: IconProps) {
  return (
    <Svg {...lineSvg(size, color, strokeWidth)}>
      <Path d="M12 2.5v19M3.8 7.25l16.4 9.5M3.8 16.75l16.4-9.5" />
      <Path d="M9.5 3.8L12 6l2.5-2.2M9.5 20.2L12 18l2.5 2.2M3.6 10.4l3.2-1-.7-3.3M20.4 13.6l-3.2 1 .7 3.3M3.6 13.6l3.2 1-.7 3.3M20.4 10.4l-3.2-1 .7-3.3" />
    </Svg>
  );
}

export function VegetarianIcon({ size = 20, color, strokeWidth = 1.9 }: IconProps) {
  // Jeune pousse à deux feuilles
  return (
    <Svg {...lineSvg(size, color, strokeWidth)}>
      <Path d="M12 21.5c0-5 .3-8.5-1-11.5" />
      <Path d="M11 10C10.5 5.5 6.5 3.5 2.5 4c.3 4.6 4 7.3 8.5 6z" />
      <Path d="M11.8 14.5c.5-4.4 4.3-6.9 9.2-6.5-.5 4.6-4.5 7.4-9.2 6.5z" />
    </Svg>
  );
}

export function VeganIcon({ size = 20, color, strokeWidth = 1.9 }: IconProps) {
  // Plante en coupe à trois feuilles (lotus)
  return (
    <Svg {...lineSvg(size, color, strokeWidth)}>
      <Path d="M2 9a10 10 0 1 0 20 0" />
      <Path d="M12 19a10 10 0 0 1 10-10" />
      <Path d="M2 9a10 10 0 0 1 10 10" />
      <Path d="M12 4a9.7 9.7 0 0 1 2.99 7.5" />
      <Path d="M9.01 11.5A9.7 9.7 0 0 1 12 4" />
    </Svg>
  );
}

export function GlutenFreeIcon({ size = 20, color, strokeWidth = 1.9 }: IconProps) {
  // Épi de blé barré
  return (
    <Svg {...lineSvg(size, color, strokeWidth)}>
      <Path d="M12 21.5V8" />
      <Path d="M12 8c-1.8-.6-2.4-2.3-2-4 1.8.6 2.4 2.3 2 4zM12 8c1.8-.6 2.4-2.3 2-4-1.8.6-2.4 2.3-2 4z" />
      <Path d="M12 12.5c-2.2-.3-3.3-2-3.2-3.9 2.2.3 3.3 2 3.2 3.9zM12 12.5c2.2-.3 3.3-2 3.2-3.9-2.2.3-3.3 2-3.2 3.9z" />
      <Path d="M12 17c-2.2-.3-3.3-2-3.2-3.9 2.2.3 3.3 2 3.2 3.9zM12 17c2.2-.3 3.3-2 3.2-3.9-2.2.3-3.3 2-3.2 3.9z" />
      <NoBar />
    </Svg>
  );
}

export function LactoseFreeIcon({ size = 20, color, strokeWidth = 1.9 }: IconProps) {
  // Bouteille de lait barrée
  return (
    <Svg {...lineSvg(size, color, strokeWidth)}>
      <Path d="M9.5 2.5h5M10 2.5v3L8 8.5V20a1.5 1.5 0 0 0 1.5 1.5h5A1.5 1.5 0 0 0 16 20V8.5l-2-3v-3" />
      <Path d="M8 12h8" />
      <NoBar />
    </Svg>
  );
}

export function HealthyIcon({ size = 20, color, strokeWidth = 1.9 }: IconProps) {
  // Pomme
  return (
    <Svg {...lineSvg(size, color, strokeWidth)}>
      <Path d="M12 7.5c-1.5-1.2-5.5-1.5-7 1.8-1.6 3.6.8 9.2 3.6 11 1.3.8 2.4.4 3.4-.1 1 .5 2.1.9 3.4.1 2.8-1.8 5.2-7.4 3.6-11-1.5-3.3-5.5-3-7-1.8z" />
      <Path d="M12 7.5c0-2 .8-3.8 2.5-5M12.5 5.5c1.5-.3 3-1.4 3.4-3" />
    </Svg>
  );
}

export function BalancedIcon({ size = 20, color, strokeWidth = 1.9 }: IconProps) {
  // Balance
  return (
    <Svg {...lineSvg(size, color, strokeWidth)}>
      <Path d="M12 3.5v17M8 20.5h8M5 6.5h14M12 5l-7 1.5M12 5l7 1.5" />
      <Path d="M5 6.5L2.5 13a2.5 2.5 0 0 0 5 0zM19 6.5L16.5 13a2.5 2.5 0 0 0 5 0z" />
    </Svg>
  );
}

export function IndulgentIcon({ size = 20, color, strokeWidth = 1.9 }: IconProps) {
  // Part de gâteau avec cerise
  return (
    <Svg {...lineSvg(size, color, strokeWidth)}>
      <Path d="M3 12.5L19.5 8.5 21 12.5v7a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z" />
      <Path d="M3 12.5h18M3 16.5h18" />
      <Circle cx={15} cy={5.5} r={1.8} />
    </Svg>
  );
}

/** Caméra vidéo : source YouTube / Instagram. */
export function VideoCameraIcon({ size = 20, color, strokeWidth = 2 }: IconProps) {
  return (
    <Svg {...base(size)} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      <Rect x={2.5} y={6.5} width={13} height={11} rx={2.5} />
      <Path d="M15.5 10.5l5-3v9l-5-3z" />
    </Svg>
  );
}

/** Globe : source page web. */
export function GlobeIcon({ size = 20, color, strokeWidth = 2 }: IconProps) {
  return (
    <Svg {...base(size)} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      <Circle cx={12} cy={12} r={8.5} />
      <Path d="M3.5 12h17M12 3.5c2.4 2.4 3.5 5.2 3.5 8.5s-1.1 6.1-3.5 8.5c-2.4-2.4-3.5-5.2-3.5-8.5s1.1-6.1 3.5-8.5z" />
    </Svg>
  );
}

/** Fouet : temps de préparation. */
export function WhiskIcon({ size = 18, color, strokeWidth = 1.8 }: IconProps) {
  // Fouet : boucles en ballon et manche, légèrement incliné.
  return (
    <Svg {...base(size)} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      <G transform="rotate(30 12 12)" fill="none">
        <Path d="M12 14C5.6 10.5 5.6 2 12 2s6.4 8.5 0 12Z" />
        <Path d="M12 14C8.9 10.8 8.9 5 12 2M12 14c3.1-3.2 3.1-9 0-12" />
        <Path d="M10.8 16.5h2.4v4.3a1.2 1.2 0 0 1-2.4 0v-4.3Z" />
        <Path d="M12 14v2.5" />
      </G>
    </Svg>
  );
}

/** Flamme : temps de cuisson. */
export function FlameIcon({ size = 18, color, strokeWidth = 2 }: IconProps) {
  return (
    <Svg {...base(size)} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M12 21c-3.9 0-6.5-2.6-6.5-6.2 0-3.4 2.4-5.4 3.6-8 .5 1.6 1.3 2.6 2.4 3.2C11.6 6.6 13 4.3 15 3c-.2 3.3 3.5 5.6 3.5 11.2 0 4-2.7 6.8-6.5 6.8z" />
      <Path d="M12 21c-1.6 0-2.7-1.1-2.7-2.6 0-1.6 1.4-2.4 1.9-3.9 1.6.9 3.5 2.3 3.5 4 0 1.5-1.1 2.5-2.7 2.5z" />
    </Svg>
  );
}

/** Deux silhouettes : portions. */
export function PeopleIcon({ size = 18, color, strokeWidth = 2 }: IconProps) {
  return (
    <Svg {...base(size)} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      <Circle cx={9} cy={8} r={3.5} />
      <Path d="M2.5 20c.4-3.7 3-6 6.5-6s6.1 2.3 6.5 6" />
      <Path d="M15.5 4.8a3.5 3.5 0 0 1 0 6.4M18 14.4c2 .8 3.3 2.9 3.5 5.6" />
    </Svg>
  );
}

/** Sablier : temps de repos (frigo, levée, marinade…). */
export function HourglassIcon({ size = 18, color, strokeWidth = 2 }: IconProps) {
  return (
    <Svg {...base(size)} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M6 3h12M6 21h12" />
      <Path d="M7 3c0 4.5 5 6 5 9s-5 4.5-5 9M17 3c0 4.5-5 6-5 9s5 4.5 5 9" />
      <Path d="M9.5 18.5h5" />
    </Svg>
  );
}

/** Trois points : ouvre un menu d'actions. */
export function MoreIcon({ size = 20, color }: IconProps) {
  return (
    <Svg {...base(size)} fill={color}>
      <Circle cx={5.5} cy={12} r={1.9} />
      <Circle cx={12} cy={12} r={1.9} />
      <Circle cx={18.5} cy={12} r={1.9} />
    </Svg>
  );
}

export function CloseIcon({ size = 20, color, strokeWidth = 2.4 }: IconProps) {
  return (
    <Svg {...base(size)} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round">
      <Path d="M6 6l12 12M18 6L6 18" />
    </Svg>
  );
}

/** Flèche en diagonale : lien qui ouvre une page externe. */
export function ArrowUpRightIcon({ size = 16, color, strokeWidth = 2.2 }: IconProps) {
  return (
    <Svg {...base(size)} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M7 17L17 7M9 7h8v8" />
    </Svg>
  );
}

export function ArrowLeftIcon({ size = 22, color, strokeWidth = 2.2 }: IconProps) {
  return (
    <Svg {...base(size)} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M20 12H4M10 6l-6 6 6 6" />
    </Svg>
  );
}

export function ChevronLeftIcon({ size = 20, color, strokeWidth = 2.6 }: IconProps) {
  return (
    <Svg {...base(size)} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M15 5l-7 7 7 7" />
    </Svg>
  );
}

export function ChevronRightIcon({ size = 20, color, strokeWidth = 2.6 }: IconProps) {
  return (
    <Svg {...base(size)} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M9 5l7 7-7 7" />
    </Svg>
  );
}

/** Minuteur de cuisine (chrono à bouton). */
export function TimerIcon({ size = 18, color, strokeWidth = 2.2 }: IconProps) {
  return (
    <Svg {...base(size)} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      <Circle cx={12} cy={13.5} r={7.5} />
      <Path d="M12 13.5V9.5M10 2.5h4M18.5 6.5l1.2-1.2" />
    </Svg>
  );
}

export function PauseIcon({ size = 18, color, strokeWidth = 2.6 }: IconProps) {
  return (
    <Svg {...base(size)} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round">
      <Path d="M9 6v12M15 6v12" />
    </Svg>
  );
}

export function PlayIcon({ size = 18, color }: IconProps) {
  return (
    <Svg {...base(size)}>
      <Path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z" fill={color} />
    </Svg>
  );
}

export function SortIcon({ size = 18, color, strokeWidth = 2.2 }: IconProps) {
  return (
    <Svg {...base(size)} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M8 5v14M4.5 8.5 8 5l3.5 3.5M16 19V5M12.5 15.5 16 19l3.5-3.5" />
    </Svg>
  );
}

export function SpeakerIcon({ size = 20, color, strokeWidth = 2.2 }: IconProps) {
  return (
    <Svg {...base(size)} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
      <Path d="M15.5 9a4 4 0 010 6M18.5 6.5a7.5 7.5 0 010 11" />
    </Svg>
  );
}

export function SpeakerOffIcon({ size = 20, color, strokeWidth = 2.2 }: IconProps) {
  return (
    <Svg {...base(size)} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
      <Path d="M16 9.5l5 5M21 9.5l-5 5" />
    </Svg>
  );
}

/** Flèche sortant d'une boîte : le lien s'ouvre dans un nouvel onglet. */
export function ExternalLinkIcon({ size = 18, color, strokeWidth = 2.1 }: IconProps) {
  return (
    <Svg {...base(size)} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M14 4h6v6M20 4l-9 9M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4" />
    </Svg>
  );
}

/** Logo YouTube (couleurs de la marque) : source d'une recette vidéo. */
export function YouTubeLogo({ size = 28 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Rect x={1} y={4.5} width={22} height={15} rx={4.5} fill="#FF0000" />
      <Path d="M10 8.8v6.4l5.6-3.2z" fill="#FFFFFF" />
    </Svg>
  );
}

/** Logo Instagram (dégradé de la marque) : source d'une recette vidéo. */
export function InstagramLogo({ size = 28 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Defs>
        <LinearGradient id="igGradient" x1="0" y1="1" x2="1" y2="0">
          <Stop offset="0" stopColor="#FEDA75" />
          <Stop offset="0.3" stopColor="#FA7E1E" />
          <Stop offset="0.55" stopColor="#D62976" />
          <Stop offset="0.8" stopColor="#962FBF" />
          <Stop offset="1" stopColor="#4F5BD5" />
        </LinearGradient>
      </Defs>
      <Rect x={1.5} y={1.5} width={21} height={21} rx={6} fill="url(#igGradient)" />
      <Rect x={6} y={6} width={12} height={12} rx={3.6} fill="none" stroke="#FFFFFF" strokeWidth={1.8} />
      <Circle cx={12} cy={12} r={2.9} fill="none" stroke="#FFFFFF" strokeWidth={1.8} />
      <Circle cx={16.1} cy={7.9} r={0.95} fill="#FFFFFF" />
    </Svg>
  );
}

/** Une personne : filtre par compte (influenceur, chaîne). */
export function PersonIcon({ size = 18, color, strokeWidth = 2.1 }: IconProps) {
  return (
    <Svg {...base(size)} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      <Circle cx={12} cy={8} r={4} />
      <Path d="M4.5 20.5c.6-4 3.6-6.5 7.5-6.5s6.9 2.5 7.5 6.5" />
    </Svg>
  );
}
