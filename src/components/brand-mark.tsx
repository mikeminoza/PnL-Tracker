import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';

/**
 * The app's mark: the mascot's helmet with its sprout, as on the app icon. Drawn in the mascot's
 * 120-unit box; the view box is trimmed to the helmet plus the sprout above it.
 */
const BOX = { x: 20.5, y: -10, w: 79, h: 93.5 };

const OUTLINE = '#15151A';
const VISOR = { top: '#11503A', bottom: '#03150E', glow: '#7DFFC0', reflect: '#3DFFA0' };

/** `height` in points; the width follows the mark's shape. */
export function HelmetMark({ height = 56 }: { height?: number }) {
  return (
    <Svg width={(height * BOX.w) / BOX.h} height={height} viewBox={`${BOX.x} ${BOX.y} ${BOX.w} ${BOX.h}`}>
      <Defs>
        <RadialGradient id="brandmark-helmet" cx="38%" cy="26%" r="78%">
          <Stop offset="0" stopColor="#FFFFFF" />
          <Stop offset="0.55" stopColor="#EEF0F6" />
          <Stop offset="1" stopColor="#BFC2CF" />
        </RadialGradient>
        <LinearGradient id="brandmark-visor" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={VISOR.top} />
          <Stop offset="1" stopColor={VISOR.bottom} />
        </LinearGradient>
        <RadialGradient id="brandmark-eye" cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor={VISOR.glow} stopOpacity={0.55} />
          <Stop offset="1" stopColor={VISOR.glow} stopOpacity={0} />
        </RadialGradient>
        <LinearGradient id="brandmark-leaf" x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor="#1FAF66" />
          <Stop offset="1" stopColor="#8BF5BF" />
        </LinearGradient>
      </Defs>

      {/* Helmet and visor */}
      <Rect x={22} y={14} width={76} height={68} rx={33} fill="url(#brandmark-helmet)" stroke={OUTLINE} strokeWidth={2.8} />
      <Path d="M29.5 44 Q29.5 22 51 18.5" stroke="#FFFFFF" strokeWidth={2.4} strokeLinecap="round" fill="none" />
      <Circle cx={24.5} cy={50} r={2.6} fill="#D7D9E3" stroke={OUTLINE} strokeWidth={1.2} />
      <Circle cx={95.5} cy={50} r={2.6} fill="#C9CBD6" stroke={OUTLINE} strokeWidth={1.2} />
      <Rect x={31} y={26} width={58} height={44} rx={19} fill="url(#brandmark-visor)" stroke="#0B0B0F" strokeWidth={1.8} />
      <Path d="M72 66.3 Q81.5 64.5 84.5 56" stroke={VISOR.reflect} strokeOpacity={0.6} strokeWidth={2} strokeLinecap="round" fill="none" />
      <Path d="M37.5 44 Q37.5 32 49 30" stroke="#FFFFFF" strokeOpacity={0.5} strokeWidth={4} strokeLinecap="round" fill="none" />
      <Circle cx={37.8} cy={49.5} r={1.9} fill="#FFFFFF" fillOpacity={0.42} />
      <Path d="M76 30.5 L81.5 31.5" stroke="#FFFFFF" strokeOpacity={0.22} strokeWidth={2.4} strokeLinecap="round" />

      {/* Eyes */}
      <Ellipse cx={46.5} cy={49.5} rx={12} ry={11} fill="url(#brandmark-eye)" />
      <Ellipse cx={73.5} cy={49.5} rx={12} ry={11} fill="url(#brandmark-eye)" />
      <Rect x={43} y={43.5} width={7} height={12} rx={3.5} fill="#FFFFFF" />
      <Rect x={70} y={43.5} width={7} height={12} rx={3.5} fill="#FFFFFF" />
      <Circle cx={45} cy={45.5} r={1.3} fill="#121215" fillOpacity={0.55} />
      <Circle cx={72} cy={45.5} r={1.3} fill="#121215" fillOpacity={0.55} />

      {/* Sprout, a little larger than the mascot's so it reads at small sizes */}
      <G transform="translate(60 15) scale(1.3) translate(-60 -15)">
        <Path d="M60 15 Q61 10 60 5" stroke={OUTLINE} strokeWidth={3.6} fill="none" strokeLinecap="round" />
        <Path d="M60 15 Q61 10 60 5" stroke="#2DB872" strokeWidth={1.6} fill="none" strokeLinecap="round" />
        <Leaf x={60} y={7} length={11} angle={-158} />
        <Leaf x={60} y={6} length={14} angle={-24} />
      </G>
    </Svg>
  );
}

function Leaf({ x, y, length, angle }: { x: number; y: number; length: number; angle: number }) {
  const w = length * 0.42;
  return (
    <G transform={`translate(${x} ${y}) rotate(${angle})`}>
      <Path
        d={`M0 0 Q${length * 0.5} ${-w} ${length} 0 Q${length * 0.5} ${w} 0 0 Z`}
        fill="url(#brandmark-leaf)"
        stroke={OUTLINE}
        strokeWidth={1.9}
        strokeLinejoin="round"
      />
      <Path d={`M${length * 0.18} 0 L${length * 0.72} 0`} stroke="#FFFFFF" strokeOpacity={0.4} strokeWidth={1.1} strokeLinecap="round" />
    </G>
  );
}
