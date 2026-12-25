import { createContext, useContext } from 'react';
import { Text, type TextProps } from 'react-native';
import { MOODS, type MoodKey } from '../sky/moods';

export const FONT = { display: 'AnybodyBold', body: 'Onest', strong: 'OnestStrong' } as const;
export const MoodContext = createContext<MoodKey>('home');
export const useMood = () => MOODS[useContext(MoodContext)];
/** Guest screens are read at arm's length, so their words are centred. */
export const CentreContext = createContext(false);

const STYLES = {
  title: { fontFamily: FONT.display, fontSize: 29, lineHeight: 36, letterSpacing: -0.6 },
  heading: { fontFamily: FONT.strong, fontSize: 18, lineHeight: 26, letterSpacing: -0.2 },
  lead: { fontFamily: FONT.body, fontSize: 17, lineHeight: 26 },
  body: { fontFamily: FONT.body, fontSize: 15.5, lineHeight: 23 },
  strong: { fontFamily: FONT.strong, fontSize: 15.5, lineHeight: 23 },
} as const;

export function T({ kind = 'body', color, soft, style, ...rest }: TextProps & { kind?: keyof typeof STYLES; color?: string; soft?: boolean }) {
  const mood = useMood();
  const centre = useContext(CentreContext);
  const heading = kind === 'title';
  return (
    <Text
      role={heading ? 'heading' : undefined}
      maxFontSizeMultiplier={heading ? 1.15 : 1.5}
      {...rest}
      style={[STYLES[kind], { color: color ?? (soft ? mood.soft : mood.text), textAlign: centre ? 'center' : 'auto' }, style]}
    />
  );
}
