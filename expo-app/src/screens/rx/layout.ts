import { space } from '../../ui/tokens';

/** Fields side by side while each keeps its smallest useful width, then below each other. */
export const row = { flexDirection: 'row', flexWrap: 'wrap', gap: space.m } as const;
/** At most two across. */
export const wide = { flexGrow: 3, flexShrink: 1, flexBasis: 240, minWidth: '34%' } as const;
export const narrow = { flexGrow: 1, flexShrink: 1, flexBasis: 96 } as const;
