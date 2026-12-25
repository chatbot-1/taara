import { useIsFocused, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Animated, Platform, Pressable, View, useWindowDimensions, type HostInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { heartFigure, planetFigure, starFigure } from '../src/sky/figures';
import { MOODS } from '../src/sky/moods';
import { sky } from '../src/sky/store';
import { Headline, headlineHeight } from '../src/ui/Headline';
import { Press } from '../src/ui/Press';
import { MoodContext, T } from '../src/ui/type';

/** The lights put on a small show of their own. The star is home, so it stays longest. */
const ACTS = [
  { figure: starFigure, mood: 'home', ms: 9000, light: '#FF4FB0' },
  { figure: heartFigure, mood: 'wait', ms: 6000, light: '#FF3D7F' },
  { figure: planetFigure, mood: 'join', ms: 6000, light: '#3DD6FF' },
] as const;
const WIDE = 1080;
const COLUMN = 1560;

export default function Home() {
  const router = useRouter();
  const inset = useSafeAreaInsets();
  const focused = useIsFocused();
  const { width, height } = useWindowDimensions();
  const wide = width >= WIDE;
  const [act, setAct] = useState(0);
  const open = useRef<HostInstance>(null);
  const [box, setBox] = useState<{ y: number; h: number } | null>(null);
  const next = () => setAct((a) => (a + 1) % ACTS.length);

  useEffect(() => {
    if (!focused || (!wide && !box)) return;
    const { figure, mood } = ACTS[act]!;
    const column = Math.min(COLUMN, width - 128);
    const tall = Math.min(height * 0.94, width * 0.64);
    // On a wide screen the star stands beside the words, over a crowd as wide as the window.
    const region = wide
      ? { x: 0, y: height * 0.97 - tall, w: width, h: tall, shift: column * 0.27 }
      : { x: 0, y: box!.y, w: width, h: box!.h };
    if (sky.scene.mood === mood) sky.patch({ figure, region });
    else sky.show({ mood, figure, region });
  }, [act, focused, wide, box, width, height]);

  useEffect(() => {
    if (!focused || sky.still) return;
    const timer = setTimeout(() => { if (!sky.still) next(); }, ACTS[act]!.ms);
    return () => clearTimeout(timer);
  }, [act, focused]);

  // The words arrive once the lights have gathered.
  const rise = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(rise, { toValue: 1, duration: sky.still ? 0 : 700, delay: sky.still ? 0 : 450, useNativeDriver: Platform.OS !== 'web' }).start();
  }, [rise]);
  const arrive = { opacity: rise, transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) }] };

  const align = wide ? 'left' : 'center';
  const roomy = height >= 700;
  // As big as the space allows, in three rows, or four on a tall phone.
  const rows = wide || height < 760 ? 3 : 4;
  const most = wide ? Math.min(760, width * 0.47) : Math.min(560, width - 40);
  const room = height * (wide ? 0.43 : 0.31);
  const measure = Math.min(most, (most * room) / headlineHeight(rows, most));
  const name = <T kind="title" role="none" style={{ textAlign: align, fontSize: wide ? 26 : 22, lineHeight: 42 }}>Taara</T>;
  const words = (
    <>
      <Headline width={measure} rows={rows} light={ACTS[act]!.light} />
      {(wide || roomy) && (
        <T kind="lead" style={{ textAlign: align, maxWidth: wide ? 480 : 350, ...(wide ? { fontSize: 19, lineHeight: 30 } : null) }}>
          Guests scan your code and hold up their phones. You press start, and they all light up together.
        </T>
      )}
    </>
  );
  const buttons = (
    <View style={{ flexDirection: 'row', gap: 12, width: '100%', maxWidth: 440 }}>
      <Choice label="Join a show" main onPress={() => router.push('/join')} />
      <Choice label="Host a show" onPress={() => router.push('/host')} />
    </View>
  );
  const lights = { accessibilityRole: 'button', accessibilityLabel: 'Change the lights', onPress: next } as const;

  return (
    <MoodContext.Provider value="home">
      {wide ? (
        <View style={{ flex: 1 }}>
          <Pressable {...lights} style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: '50%' }} />
          <View pointerEvents="box-none" style={{ flex: 1, width: '100%', maxWidth: COLUMN + 128, alignSelf: 'center', paddingHorizontal: 64, justifyContent: 'center' }}>
            <Animated.View pointerEvents="box-none" style={{ ...arrive, width: '56%', gap: 22, paddingBottom: height * 0.1 }}>
              {name}
              {words}
              <View style={{ paddingTop: 10 }}>{buttons}</View>
            </Animated.View>
          </View>
        </View>
      ) : (
        <View style={{ flex: 1, paddingTop: inset.top + (roomy ? 14 : 4) }}>
          <Animated.View style={{ opacity: rise }}>{name}</Animated.View>
          <Pressable
            {...lights}
            ref={open}
            style={{ flex: 1, minHeight: 120 }}
            onLayout={() => open.current?.measureInWindow((_x, y, w, h) => { if (w && h) setBox({ y, h }); })}
          />
          <Animated.View style={{ ...arrive, alignItems: 'center', gap: 14, paddingHorizontal: 20, paddingBottom: Math.max(inset.bottom, 16) + 8 }}>
            {words}
            <View style={{ paddingTop: 10, width: '100%', alignItems: 'center' }}>{buttons}</View>
          </Animated.View>
        </View>
      )}
    </MoodContext.Provider>
  );
}

function Choice({ label, main, onPress }: { label: string; main?: boolean; onPress: () => void }) {
  return (
    <Press onPress={onPress} style={{ flex: 1, minHeight: 62, borderRadius: 31, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8, backgroundColor: main ? MOODS.home.go : '#2A2D57' }}>
      <T kind="heading" color={main ? MOODS.home.ink : MOODS.home.text} style={{ textAlign: 'center' }}>{label}</T>
    </Press>
  );
}
