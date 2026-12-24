import { StyleSheet } from 'react-native';

export const colors = {
  teal: '#0f766e',
  tealDark: '#115e59',
  tealSoft: '#e6f4f2',
  ink: '#0f172a',
  muted: '#475569',
  line: '#cbd5e1',
  /** Dark enough against white for an input's edge to be seen. */
  edge: '#7c8a9d',
  page: '#f1f5f9',
  card: '#ffffff',
  danger: '#b91c1c',
};

export const text = StyleSheet.create({
  title: { fontSize: 18, fontWeight: '700', color: colors.ink },
  body: { fontSize: 16, color: colors.ink },
  strong: { fontSize: 16, fontWeight: '600', color: colors.ink },
  small: { fontSize: 14, color: colors.muted },
  label: { fontSize: 14, fontWeight: '600', color: colors.ink, marginBottom: 4 },
});
