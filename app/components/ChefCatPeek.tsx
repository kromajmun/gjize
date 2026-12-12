import Svg, { Ellipse, G, Path } from 'react-native-svg';
import { colors } from '../lib/theme';

const OUTLINE = colors.text;
const PINK = '#F2B8C2';
const RED = colors.accent;
const WHITE = '#FFFFFF';

/**
 * Tête de chat cuisinier (toque) qui dépasse d'un bloc, les deux pattes posées
 * sur son bord : le placer en absolu pour que le bas des pattes descende de
 * quelques pixels sur le bloc.
 */
export const CHEF_CAT_RATIO = 96 / 104; // hauteur / largeur du viewBox

export function ChefCatPeek({ width = 84 }: { width?: number }) {
  return (
    <Svg width={width} height={width * CHEF_CAT_RATIO} viewBox="0 0 104 96">
      <G stroke={OUTLINE} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
        {/* Oreilles */}
        <Path d="M24 50 22 26c0-3 2.6-4.2 4.8-2.4L42 36" fill={WHITE} />
        <Path d="M80 50 82 26c0-3-2.6-4.2-4.8-2.4L62 36" fill={WHITE} />
        <Path d="M27.5 42 26.6 30.5 35.5 37.5" fill={PINK} stroke="none" />
        <Path d="M76.5 42 77.4 30.5 68.5 37.5" fill={PINK} stroke="none" />

        {/* Tête */}
        <Path d="M16 66c0-19 16-31 36-31s36 12 36 31c0 13-14 21-36 21S16 79 16 66Z" fill={WHITE} />

        {/* Tache rouge sur le front, façon chat porte-bonheur */}
        <Path d="M64 38c6 1 11 4 14 9-5 1-10-1-14-4-1.5-1.3-1.6-3.6 0-5Z" fill={RED} stroke="none" />

        {/* Toque : bandeau puis bouffant */}
        <Path d="M36 40V28h32v12c-10 2.5-22 2.5-32 0Z" fill={WHITE} />
        <Path d="M38 34c9 1.6 19 1.6 28 0" fill="none" strokeWidth={1.8} />
        <Path
          d="M35 28c-8 .6-11.5-8.6-5-12.5 0-8 9.5-11 14.5-6.5 4-6.5 14-6.5 18 0 5.5-4.5 15-1 14.5 6.5 6.5 4 3 13.1-5 12.5Z"
          fill={WHITE}
        />
        <Path d="M44.5 9c-.5 4 .5 8 3 11M59.5 9c.5 4-.5 8-3 11" fill="none" strokeWidth={1.8} />

        {/* Yeux fermés et heureux */}
        <Path d="M34 60c2-3.6 6.5-3.6 8.5 0M61.5 60c2-3.6 6.5-3.6 8.5 0" fill="none" strokeWidth={2.6} />

        {/* Joues */}
        <Ellipse cx={30} cy={69} rx={5} ry={3.2} fill={PINK} stroke="none" />
        <Ellipse cx={74} cy={69} rx={5} ry={3.2} fill={PINK} stroke="none" />

        {/* Truffe et bouche « ω » */}
        <Path d="M49.5 64.5h5L52 67.5Z" fill={RED} strokeWidth={1.6} />
        <Path d="M46.5 70c1.5 2.6 4.5 2.6 5.5 0 1 2.6 4 2.6 5.5 0" fill="none" strokeWidth={2} />

        {/* Moustaches */}
        <Path d="M6 62.5c5-.4 9 .2 12.5 1.6M7 71.5c4-1.6 8-2.1 11.5-1.8M98 62.5c-5-.4-9 .2-12.5 1.6M97 71.5c-4-1.6-8-2.1-11.5-1.8" fill="none" strokeWidth={1.8} />

        {/* Pattes posées sur le bord du bloc */}
        <Path d="M27 94c-1-7 3-11 9-11s10 4 9 11Z" fill={WHITE} />
        <Path d="M59 94c-1-7 3-11 9-11s10 4 9 11Z" fill={WHITE} />
        <Path d="M33 88v4M39 88v4M65 88v4M71 88v4" fill="none" strokeWidth={1.6} />
      </G>
    </Svg>
  );
}
