import { useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import QR from 'qrcode/lib/core/qrcode';

/** The join code in soft dots, full enough for a cheap camera in bad light. */
export function QrCard({ url, size, ink }: { url: string; size: number; ink: string }) {
  const { n, on } = useMemo(() => {
    const { modules } = QR.create(url, { errorCorrectionLevel: 'M' });
    return { n: modules.size, on: modules.data };
  }, [url]);
  const QUIET = 4;
  const full = n + QUIET * 2;
  const corner = (r: number, c: number) => (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
  const dots = [];
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    if (on[r * n + c] && !corner(r, c)) dots.push(<Rect key={r * n + c} x={c} y={r} width={1} height={1} rx={0.36} />);
  }
  const eye = (x: number, y: number) => (
    <Path key={`${x}-${y}`} fillRule="evenodd" d={`M${x + 2} ${y}h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2h-3a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2zM${x + 2} ${y + 1}a1 1 0 0 0-1 1v3a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-3a1 1 0 0 0-1-1zM${x + 3.5} ${y + 2}h.6a.9 .9 0 0 1 .9 .9v1.2a.9 .9 0 0 1-.9 .9h-1.2a.9 .9 0 0 1-.9-.9v-1.2a.9 .9 0 0 1 .9-.9z`} />
  );
  return (
    <View accessible accessibilityRole="image" accessibilityLabel="QR code guests scan to join">
      <Svg width={size} height={size} viewBox={`${-QUIET} ${-QUIET} ${full} ${full}`} fill={ink}>
        <Rect x={-QUIET} y={-QUIET} width={full} height={full} fill="#FFFFFF" />
        {dots}
        {eye(0, 0)}{eye(n - 7, 0)}{eye(0, n - 7)}
      </Svg>
    </View>
  );
}
