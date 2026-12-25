import { createContext, useContext } from 'react';
import { Text, type TextProps } from 'react-native';
import { MOODS, type MoodKey } from '../sky/moods';

export const FONT = { display: 'PoppinsBold', body: 'Poppins', strong: 'PoppinsStrong' } as const;
export const MoodContext = createContext<MoodKey>('home');
export const useMood = () => MOODS[useContext(MoodContext)];
/** Guest screens are read at arm's length, so their words are centred. */
export const CentreContext = createContext(false);

const STYLES = {
  hero: { fontFamily: FONT.display, fontSize: 46, lineHeight: 50, letterSpacing: -1.8 },
  title: { fontFamily: FONT.display, fontSize: 30, lineHeight: 38, letterSpacing: -0.8 },
  heading: { fontFamily: FONT.strong, fontSize: 18, lineHeight: 26, letterSpacing: -0.2 },
  lead: { fontFamily: FONT.body, fontSize: 16, lineHeight: 25 },
  body: { fontFamily: FONT.body, fontSize: 14.5, lineHeight: 22 },
  strong: { fontFamily: FONT.strong, fontSize: 14.5, lineHeight: 22 },
} as const;

export function T({ kind = 'body', color, soft, style, ...rest }: TextProps & { kind?: keyof typeof STYLES; color?: string; soft?: boolean }) {
  const mood = useMood();
  const centre = useContext(CentreContext);
  const heading = kind === 'hero' || kind === 'title';
  return (
    <Text
      role={heading ? 'heading' : undefined}
      maxFontSizeMultiplier={heading ? 1.15 : 1.5}
      {...rest}
      style={[STYLES[kind], { color: color ?? (soft ? mood.soft : mood.text), textAlign: centre ? 'center' : 'auto' }, style]}
    />
  );
}
