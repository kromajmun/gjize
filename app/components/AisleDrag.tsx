import { createContext, RefObject, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { CheckIcon, GripIcon } from './Icons';
import { colors, fonts, radii, shadows, spacing } from '../lib/theme';

/**
 * Glisser-déposer d'un article de la liste de courses vers un autre rayon.
 *
 * On attrape l'article par sa poignée (⠿) : la ligne se détache et suit le
 * doigt ou la souris, à sa taille, et la carte du rayon survolé s'allume. La
 * liste défile toute seule près du haut ou du bas. Les rayons encore vides
 * s'affichent dans un bandeau fixe en bas de l'écran, sans décaler la liste.
 *
 * Chaque rayon s'enregistre avec `ref={zoneRef(key)}` (ou `zoneRef(key, true)`
 * pour une zone fixe du bandeau) ; le parent branche `scrollProps` sur son
 * ScrollView et l'enveloppe dans `frameProps`.
 */

export type DragItem = {
  key: string;
  extraId: string | null;
  name: string;
  quantity: string | null;
  checked: boolean;
  /** Rayon de départ. */
  from: string;
};

type Ctx = {
  dragging: DragItem | null;
  target: string | null;
  start: (item: DragItem, x: number, y: number, row: View | null) => void;
  move: (x: number, y: number) => void;
  end: (cancelled: boolean, x?: number, y?: number) => void;
};

const DragContext = createContext<Ctx | null>(null);
export { DragContext };

/** On ne dépose pas un article dans son propre rayon. */
export function canDrop(item: DragItem, zone: string) {
  return zone !== item.from;
}

const EDGE = 70; // px du bord où la liste se met à défiler
const SCROLL_STEP = 12;

type Rect = { left: number; width: number; top: number; height: number; scrollAt: number; fixed: boolean };
/** Position de la ligne glissée, relative à la liste, et où on l'a attrapée. */
export type GhostBox = { left: number; width: number; height: number; grabDy: number };

export function useAisleDrag(onDrop: (item: DragItem, zone: string) => void) {
  const [dragging, setDragging] = useState<DragItem | null>(null);
  const [target, setTarget] = useState<string | null>(null);
  const [pointer, setPointer] = useState(0); // y du doigt, relatif à la liste
  const [trayY, setTrayY] = useState<number | null>(null); // haut du bandeau, relatif à la liste
  const [box, setBox] = useState<GhostBox | null>(null);

  const scrollRef = useRef<ScrollView>(null);
  const frameRef = useRef<View>(null);
  const trayRef = useRef<View>(null);
  // Vues des rayons et leur position à l'écran, mesurée pendant le glissé
  // (sur le web, onLayout ne signale pas un simple déplacement).
  const zoneViews = useRef(new Map<string, { view: View; fixed: boolean }>());
  const zoneRects = useRef(new Map<string, Rect>());
  const scrollY = useRef(0);
  const frame = useRef({ left: 0, top: 0, height: 0 });
  const trayTop = useRef(Infinity);
  const pointerY = useRef(0);
  const pointerX = useRef(0);
  const current = useRef<{ item: DragItem | null; target: string | null }>({ item: null, target: null });
  const onDropRef = useRef(onDrop);
  onDropRef.current = onDrop;

  const locate = useCallback((x: number, y: number) => {
    const item = current.current.item;
    if (!item) return;
    // Au-dessus du bandeau : les cartes de la liste ; dans le bandeau : ses rayons.
    const inTray = y >= trayTop.current;
    let found: string | null = null;
    let nearest = Infinity;
    for (const [key, z] of zoneRects.current) {
      if (!zoneViews.current.has(key) || z.fixed !== inTray || !canDrop(item, key)) continue;
      // Position actuelle = position mesurée, corrigée du défilement depuis.
      const top = z.fixed ? z.top : z.top - (scrollY.current - z.scrollAt);
      const dx = Math.max(z.left - x, 0, x - (z.left + z.width));
      const dy = Math.max(top - y, 0, y - (top + z.height));
      // Dans la liste : la carte sous le doigt. Dans le bandeau : le rayon le
      // plus proche, pour ne pas viser au pixel près entre deux pastilles.
      const d = Math.hypot(dx, dy);
      if (inTray ? d < nearest : d === 0) {
        nearest = d;
        found = key;
      }
    }
    current.current.target = found;
    setTarget(found);
    setPointer(y - frame.current.top);
  }, []);

  const measure = useCallback(() => {
    frameRef.current?.measureInWindow((left, top, _w, height) => {
      frame.current = { left, top, height };
    });
    if (trayRef.current) {
      trayRef.current.measureInWindow((_x, top, _w, height) => {
        trayTop.current = height > 0 ? top : Infinity;
        setTrayY(height > 0 ? top - frame.current.top : null);
      });
    } else {
      trayTop.current = Infinity;
      setTrayY(null);
    }
    const scrollAt = scrollY.current;
    for (const [key, { view, fixed }] of zoneViews.current) {
      view.measureInWindow((left, top, width, height) => {
        if (zoneViews.current.get(key)?.view === view) {
          zoneRects.current.set(key, { left, width, top, height, scrollAt, fixed });
        }
        locate(pointerX.current, pointerY.current);
      });
    }
  }, [locate]);

  const start = useCallback(
    (item: DragItem, x: number, y: number, row: View | null) => {
      current.current = { item, target: null };
      pointerX.current = x;
      pointerY.current = y;
      setBox(null);
      setDragging(item);
      measure();
      // La ligne garde sa taille et reste sous le doigt là où on l'a prise.
      row?.measureInWindow((x, top, width, height) => {
        setBox({ left: x - frame.current.left, width, height, grabDy: y - top });
      });
      locate(x, y);
    },
    [locate, measure],
  );

  const move = useCallback(
    (x: number, y: number) => {
      pointerX.current = x;
      pointerY.current = y;
      locate(x, y);
    },
    [locate],
  );

  const end = useCallback(
    (cancelled: boolean, x?: number, y?: number) => {
      if (x !== undefined && y !== undefined) locate(x, y);
      const { item, target: t } = current.current;
      current.current = { item: null, target: null };
      setDragging(null);
      setTarget(null);
      setBox(null);
      setTrayY(null);
      if (!cancelled && item && t) onDropRef.current(item, t);
    },
    [locate],
  );

  // Pendant le glissé : nouvelle mesure régulière (le bandeau apparaît) et
  // défilement automatique près du haut, ou juste au-dessus du bandeau.
  useEffect(() => {
    if (!dragging) return;
    let tick = 0;
    const id = setInterval(() => {
      if (tick++ % 8 === 0) measure();
      const { top, height } = frame.current;
      const bottom = Math.min(top + height, trayTop.current);
      const y = pointerY.current;
      let dy = 0;
      if (y < top + EDGE) dy = -SCROLL_STEP;
      else if (y > bottom - EDGE && y < bottom) dy = SCROLL_STEP;
      if (!dy) return;
      const next = Math.max(0, scrollY.current + dy);
      if (next === scrollY.current) return;
      scrollRef.current?.scrollTo({ y: next, animated: false });
      scrollY.current = next;
      locate(pointerX.current, y);
    }, 16);
    return () => clearInterval(id);
  }, [dragging, locate, measure]);

  const ctx = useMemo<Ctx>(() => ({ dragging, target, start, move, end }), [dragging, target, start, move, end]);

  return {
    dragging,
    target,
    pointer,
    trayY,
    box,
    ctx,
    trayRef: trayRef as RefObject<View>,
    frameProps: { ref: frameRef as RefObject<View>, style: { flex: 1 } },
    scrollProps: {
      ref: scrollRef as RefObject<ScrollView>,
      scrollEnabled: !dragging,
      scrollEventThrottle: 16,
      onScroll: (e: { nativeEvent: { contentOffset: { y: number } } }) => {
        scrollY.current = e.nativeEvent.contentOffset.y;
      },
    },
    // React rappelle la ref (null puis la vue) à chaque rendu : on garde la
    // dernière mesure, et une zone disparue est ignorée tant qu'elle n'a pas de vue.
    zoneRef: (key: string, fixed = false) => (view: View | null) => {
      if (view) zoneViews.current.set(key, { view, fixed });
      else zoneViews.current.delete(key);
    },
  };
}

/** Poignée ⠿ : on attrape l'article ici pour le glisser vers un autre rayon. */
export function DragHandle({ item, rowRef }: { item: DragItem; rowRef: RefObject<View | null> }) {
  const ctx = useContext(DragContext);
  const ctxRef = useRef(ctx);
  ctxRef.current = ctx;
  const itemRef = useRef(item);
  itemRef.current = item;

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: (_e, g) => ctxRef.current?.start(itemRef.current, g.x0, g.y0, rowRef.current),
      onPanResponderMove: (_e, g) => ctxRef.current?.move(g.moveX, g.moveY),
      onPanResponderRelease: (_e, g) =>
        ctxRef.current?.end(false, g.moveY ? g.moveX : undefined, g.moveY ? g.moveY : undefined),
      onPanResponderTerminate: () => ctxRef.current?.end(true),
    }),
  ).current;

  return (
    <View
      {...responder.panHandlers}
      style={[styles.handle, Platform.OS === 'web' && (webGrab as object)]}
      accessibilityLabel={`Glisser ${item.name} vers un autre rayon`}
      accessibilityHint="Maintiens et glisse vers un rayon"
    >
      <GripIcon color={colors.textMuted} size={16} />
    </View>
  );
}

// Sur le web : curseur « main » et pas de défilement de la page quand on tire la poignée.
const webGrab = { cursor: 'grab', touchAction: 'none', userSelect: 'none' };

/**
 * La ligne glissée : même taille que dans la liste, sous le doigt. Au-dessus
 * du bandeau des nouveaux rayons, elle s'arrête juste au-dessus pour ne pas
 * les cacher.
 */
export function DragGhost({
  item,
  pointer,
  box,
  trayY,
}: {
  item: DragItem;
  pointer: number;
  box: GhostBox | null;
  trayY: number | null;
}) {
  if (!box) return null;
  let top = pointer - box.grabDy;
  if (trayY !== null) top = Math.min(top, trayY - box.height - spacing.sm);
  return (
    <View pointerEvents="none" style={[styles.ghost, { top, left: box.left, width: box.width, height: box.height }]}>
      <View style={styles.handle}>
        <GripIcon color={colors.textMuted} size={16} />
      </View>
      <View style={[styles.checkbox, item.checked && styles.checkboxOn]}>
        {item.checked ? <CheckIcon color={colors.onAccent} size={13} /> : null}
      </View>
      <Text style={[styles.name, item.checked && styles.done]} numberOfLines={1}>
        {item.name}
      </Text>
      {item.quantity ? <Text style={[styles.qty, item.checked && styles.done]}>{item.quantity}</Text> : null}
    </View>
  );
}

/** Bandeau des rayons encore vides, fixé en bas de l'écran pendant le glissé. */
export function EmptyAislesTray({
  options,
  target,
  trayRef,
  zoneRef,
}: {
  options: { key: string; label: string; emoji: string }[];
  target: string | null;
  trayRef: RefObject<View>;
  zoneRef: (key: string, fixed?: boolean) => (view: View | null) => void;
}) {
  if (options.length === 0) return null;
  return (
    <View ref={trayRef} pointerEvents="none" style={styles.tray}>
      <View style={styles.trayInner}>
        <Text style={styles.trayTitle}>Ou dans un nouveau rayon</Text>
        <View style={styles.trayChips}>
          {options.map((o) => (
            <View key={o.key} ref={zoneRef(o.key, true)} style={[styles.chip, target === o.key && styles.chipOn]}>
              <Text style={[styles.chipText, target === o.key && styles.chipTextOn]}>
                {o.emoji} {o.label}
              </Text>
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  handle: {
    width: 30,
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: -10,
  },
  ghost: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingRight: spacing.md,
    borderRadius: radii.sm,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.accent,
    ...shadows.button,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: -spacing.md,
    backgroundColor: colors.surface,
  },
  checkboxOn: { backgroundColor: colors.success, borderColor: colors.success },
  name: { flex: 1, fontFamily: fonts.medium, fontSize: 15, color: colors.text },
  qty: { fontFamily: fonts.semibold, fontSize: 14, color: colors.accent },
  done: { color: colors.textMuted, textDecorationLine: 'line-through', opacity: 0.7 },
  tray: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.lg,
    backgroundColor: colors.surface,
    borderTopLeftRadius: radii.lg,
    borderTopRightRadius: radii.lg,
    ...shadows.button,
  },
  trayInner: { width: '100%', maxWidth: 640 - 2 * spacing.lg, alignSelf: 'center', gap: spacing.sm },
  trayTitle: { fontFamily: fonts.semibold, fontSize: 12, color: colors.textMuted },
  trayChips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radii.pill,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderStyle: 'dashed',
  },
  chipOn: { borderColor: colors.accent, borderStyle: 'solid', backgroundColor: colors.accentMuted },
  chipText: { fontFamily: fonts.medium, fontSize: 13, color: colors.text },
  chipTextOn: { color: colors.accent, fontFamily: fonts.semibold },
});
