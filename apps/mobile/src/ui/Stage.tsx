import { useRouter } from 'expo-router';
import { useEffect, useRef, type ReactNode } from 'react';
import { Animated, Platform, ScrollView, View, useWindowDimensions, type GestureResponderEvent, type HostInstance, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Figure } from '../sky/figures';
import type { MoodKey } from '../sky/moods';
import { sky, type Rect } from '../sky/store';
import { Actions, type Action } from './Actions';
import { Press } from './Press';
import { CentreContext, MoodContext, T } from './type';

const WIDE = 900;
const COLUMN = 480;

interface Props {
  mood: MoodKey;
  figure: Figure;
  children?: ReactNode;
  actions?: Action[];
  back?: { label: string; onPress?: () => void };
  /** Lets long content scroll, and gives the sky a fixed share of the height instead of what is left. */
  skyShare?: number;
  /** Long content goes back to its top whenever this changes. */
  topOn?: unknown;
  /** Called with a 0-1 position when the open sky is tapped. */
  onSky?: (x: number, y: number) => void;
  skyLabel?: string;
}

/**
 * A screen: words and actions in front, lights in whatever space they leave.
 * Words sit in a
 * centred column. On wide screens, long content moves beside the lights.
 */
export function Stage({ mood, figure, children, actions = [], back, skyShare, topOn, onSky, skyLabel }: Props) {
  const router = useRouter();
  const inset = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const scrolls = skyShare !== undefined;
  const wide = scrolls && width >= WIDE;
  const open = useRef<HostInstance>(null);
  const region = useRef<Rect>({ x: 0, y: 0, w: width, h: height / 2 });
  const shown = useRef<MoodKey | null>(null);
  const latest = useRef({ mood, figure });
  latest.current = { mood, figure };
  const fade = useRef(new Animated.Value(0)).current;

  const scroll = useRef<ScrollViewInstance>(null);
  useEffect(() => { scroll.current?.scrollTo({ y: 0, animated: !sky.still }); }, [topOn]);

  const measure = () => open.current?.measureInWindow((x, y, w, h) => {
    if (!w || !h) return;
    region.current = { x, y, w, h };
    sky.patch({ region: region.current });
  });

  useEffect(() => {
    if (shown.current === mood) sky.patch({ figure });
    else {
      // Measure first so the new formation gathers in its own place.
      const go = () => sky.show({ mood: latest.current.mood, figure: latest.current.figure, region: region.current });
      if (open.current) open.current.measureInWindow((x, y, w, h) => { if (w && h) region.current = { x, y, w, h }; go(); });
      else go();
      shown.current = mood;
      fade.setValue(0);
      Animated.timing(fade, {
        toValue: 1, duration: sky.still ? 0 : 380, delay: sky.still ? 0 : 120, useNativeDriver: Platform.OS !== 'web',
      }).start();
    }
  }, [mood, figure, fade]);

  const onOpen = (e: GestureResponderEvent) => {
    const { x, y, w, h } = region.current;
    const clamp = (v: number) => Math.min(1, Math.max(0, v));
    onSky?.(clamp((e.nativeEvent.pageX - x) / w), clamp((e.nativeEvent.pageY - y) / h));
  };

  const centre = !scrolls;
  const column = { width: '100%', maxWidth: COLUMN, alignSelf: 'center' } as const;
  const header = (
    <View style={{ minHeight: 60, justifyContent: 'center', alignItems: 'flex-start', paddingHorizontal: 16 }}>
      {back && (
        <Press
          onPress={back.onPress ?? (() => (router.canGoBack() ? router.back() : router.replace('/')))}
          style={{ minHeight: 44, borderRadius: 22, justifyContent: 'center', paddingHorizontal: 18, backgroundColor: '#1B1D3A' }}
        >
          <T kind="strong">{back.label}</T>
        </Press>
      )}
    </View>
  );
  const skyView = (style: object) => (
    <View
      ref={open}
      onLayout={measure}
      accessible={!!skyLabel}
      accessibilityLabel={skyLabel}
      style={[style, { cursor: onSky ? 'pointer' : 'auto' } as object]}
      {...(onSky ? { onStartShouldSetResponder: () => true, onResponderGrant: onOpen, onResponderMove: onOpen } : {})}
    />
  );
  const words = scrolls
    ? <ScrollView ref={scroll} style={{ flex: 1 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>{children}</ScrollView>
    : <View style={{ paddingHorizontal: 24, paddingBottom: 12, paddingTop: 12, gap: 8 }}>{children}</View>;

  return (
    <MoodContext.Provider value={mood}>
      <CentreContext.Provider value={centre}>
        <View style={{ flex: 1, flexDirection: wide ? 'row' : 'column', ...(wide ? { width: '100%', maxWidth: 1240, alignSelf: 'center' } : null) }}>
          {wide ? (
            <>
              <View style={{ width: COLUMN }}>
                <Animated.View style={{ flex: 1, opacity: fade }}>
                  {header}
                  {words}
                </Animated.View>
                <Actions actions={actions} />
              </View>
              {skyView({ flex: 1, margin: 32 })}
            </>
          ) : (
            <>
              <Animated.View style={{ paddingTop: inset.top, opacity: fade }}>{header}</Animated.View>
              {skyView(scrolls ? { height: height * skyShare, marginHorizontal: 8 } : { flex: 1, minHeight: 120, ...(onSky ? { width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: 16 } : null) })}
              <Animated.View style={{ ...column, opacity: fade, ...(scrolls ? { flex: 1 } : null) }}>{words}</Animated.View>
              <View style={column}><Actions actions={actions} /></View>
            </>
          )}
        </View>
      </CentreContext.Provider>
    </MoodContext.Provider>
  );
}
