import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import type { Reflection } from '../api/fear-diary';
import { colors, radii, spacing } from '../ui/theme';

export const accent = '#126E5D';

const paths = {
  back: 'M15 5l-7 7 7 7',
  close: 'M6 6l12 12M6 18L18 6',
  next: 'M5 12h14m-6-6 6 6-6 6',
  cards: 'M7 7h13v13H7zM4 16V4h12M10 11h7m-7 4h4',
  diary: 'M6 3h13v18H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm-2 16a2 2 0 0 1 2-2h13M9 7h6M9 11h4',
  edit: 'M4 20l4-1 12-12-3-3L5 16l-1 4ZM14 7l3 3',
  check: 'M4 12l5 5L20 6',
  chart: 'M3 4v16h18M6 13l4-5 4 4 6-7',
  spark: 'M10 4Q9 11 3 12q6 1 7 8 1-7 7-8-6-1-7-8ZM19 2v6m-3-3h6',
};

export function DiaryIcon({ name, color = accent, size = 19 }: {
  name: keyof typeof paths;
  color?: string;
  size?: number;
}) {
  return <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d={paths[name]} stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>;
}

// A small, non-interactive landscape shared by the diary and its reflection pages.
export function DiaryLandscape({ width = 112 }: { width?: number }) {
  return <Svg width={width} height={width * 0.7} viewBox="0 0 148 104">
    <Circle cx={87} cy={52} r={47} fill="#DDF2E9" />
    <Circle cx={91} cy={34} r={17} fill="#F4BD72" />
    <Path d="M21 73 Q42 30 77 55 T141 66 Q116 99 51 90 Z" fill="#96CEBD" />
    <Path d="M6 84 Q39 61 67 73 Q119 96 147 76 Q137 102 54 97 Z" fill="#4AAB92" />
    <Path d="M55 97 Q100 82 75 75 Q64 71 93 61 Q78 72 86 74 Q115 87 75 98 Z" fill="#F9F4DD" />
    <Path d="M110 67V26M28 83V55" stroke="#165F50" strokeWidth={2.5} strokeLinecap="round" />
    <Path d="M110 25Q83 30 108 57Q128 36 110 25 M109 60Q129 36 138 50Q134 66 109 60 M109 53Q88 26 82 47Q85 58 109 53M28 73Q12 63 19 52Q33 54 28 73M29 75Q29 56 42 60Q48 72 29 75" fill="#237A66" />
    <Path d="M110 34v25m0-9L95 45m15 12 16-5M28 76v-8" stroke="#B8E5CE" strokeWidth={1.6} strokeLinecap="round" />
    <Path d="M33 29q7-3 11 3 4-8 11-7M56 14q4-1 7 3l6-5" stroke="#406F62" strokeWidth={1.9} fill="none" strokeLinecap="round" />
  </Svg>;
}

export function ReflectionSummary({ note, reflection }: { note: string; reflection: Reflection }) {
  const rows = [
    ['当时的情境', note],
    ['脑海里的念头', reflection.thought],
    ['我的感受', reflection.feeling],
    ['我的行动', reflection.action],
    ['后来发生的事', reflection.outcome],
  ];
  return <View style={v.summary}>
    {rows.map(([label, value]) => value ? <View key={label} style={v.line}>
      <View style={v.marker} />
      <View style={v.textColumn}>
        <Text style={v.caption}>{label}</Text>
        <Text style={v.content} selectable>{value}</Text>
      </View>
    </View> : null)}
    {!!reflection.perspective && <View style={v.message}>
      <Text style={v.green}>留给自己的一句话</Text>
      <Text style={v.content} selectable>{reflection.perspective}</Text>
    </View>}
  </View>;
}

const v = StyleSheet.create({
  summary: { gap: spacing.sm },
  line: { flexDirection: 'row', gap: spacing.sm },
  marker: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#69B49E', marginTop: 6 },
  textColumn: { flex: 1, gap: 2 },
  caption: { fontSize: 13, lineHeight: 19, color: colors.muted },
  content: { fontSize: 15, lineHeight: 23, color: colors.ink },
  message: { borderRadius: radii.md, backgroundColor: colors.primarySoft, gap: 5, padding: 15 },
  green: { color: accent, fontWeight: '600', fontSize: 13 },
});
