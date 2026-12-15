import { useMemo, useState } from 'react';
import { View } from 'react-native';
import Svg, { ClipPath, Defs, G, Line, Path, Rect } from 'react-native-svg';

import { colors } from './theme';

const HEIGHT = 56;
const STRANDS = 9;

/** One strand of the engraved ribbon found along the edge of a banknote. */
function strand(width: number, index: number): string {
  const shift = (index / STRANDS) * Math.PI * 2;
  const waves = Math.max(3, Math.round(width / 90));
  const points: string[] = [];
  for (let x = 0; x <= width; x += 4) {
    const t = (x / width) * Math.PI * 2 * waves;
    const swell = 0.62 + 0.38 * Math.cos(t * 0.5);
    const y = HEIGHT / 2 + Math.sin(t + shift) * swell * (HEIGHT / 2 - 3);
    points.push(`${x},${y.toFixed(1)}`);
  }
  return `M${points.join('L')}`;
}

/**
 * The lit part is the share of money left. The marker is the share of days left, so when
 * the light reaches past the marker, money is lasting longer than time.
 */
export function Braid({ money, time }: { money: number; time?: number }) {
  const [width, setWidth] = useState(0);
  const paths = useMemo(() => (width ? Array.from({ length: STRANDS }, (_, i) => strand(width, i)) : []), [width]);
  const lit = Math.min(1, Math.max(0, money)) * width;
  const at = time === undefined ? null : Math.min(width - 1, Math.max(1, time * width));
  return (
    <View
      style={{ height: HEIGHT }}
      onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants">
      {width > 0 && (
        <Svg width={width} height={HEIGHT}>
          <Defs>
            <ClipPath id="lit">
              <Rect x={0} y={0} width={lit} height={HEIGHT} />
            </ClipPath>
          </Defs>
          <G>
            {paths.map((d, i) => (
              <Path key={i} d={d} stroke={colors.line} strokeWidth={1} fill="none" />
            ))}
          </G>
          <G clipPath="url(#lit)">
            {paths.map((d, i) => (
              <Path key={i} d={d} stroke={colors.gold} strokeWidth={1.25} fill="none" />
            ))}
          </G>
          {at !== null && <Line x1={at} x2={at} y1={0} y2={HEIGHT} stroke={colors.text} strokeWidth={2} strokeLinecap="round" />}
        </Svg>
      )}
    </View>
  );
}
