import { Modal, Platform, Pressable, ScrollView, StatusBar, useColorScheme, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { noteUse } from '../inUse';
import { KeyboardSpace } from './keyboard';
import type { SheetProps } from './Sheet.types';
import { SheetHeader } from './SheetHeader';
import { radius, space, themed } from './tokens';
import { useReducedMotion } from './useReducedMotion';

/** iPhone: the system's page sheet, closed by swiping down. Android: a bottom sheet, closed by Back. */
export function Sheet({ visible, title, icon, onClose, done, full = false, footer, part, children }: SheetProps) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const card = Platform.OS === 'ios' && !full;
  const dark = useColorScheme() === 'dark';
  const bottom = Platform.OS === 'android' && !full;
  const body = (
    <>
      <SheetHeader title={title} onClose={onClose} {...(icon && { icon })} {...(done && { done })} />
      {full ? (
        <View style={styles.fullContent}>{children}</View>
      ) : (
        <ScrollView key={part} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
          {children}
        </ScrollView>
      )}
      {footer && <View style={styles.footer}>{footer}</View>}
    </>
  );
  return (
    <Modal
      visible={visible}
      onRequestClose={onClose}
      animationType={reduced ? 'none' : 'slide'}
      presentationStyle={card ? 'pageSheet' : bottom ? 'overFullScreen' : 'fullScreen'}
      allowSwipeDismissal={card}
      transparent={bottom}
      statusBarTranslucent
      navigationBarTranslucent
      supportedOrientations={['portrait', 'landscape']}
    >
      {bottom ? (
        <KeyboardSpace>
          <Pressable aria-label="Close" role="button" onPress={onClose} style={[styles.scrim, { minHeight: insets.top + 56 }]} />
          <View onTouchStart={noteUse} style={[styles.bottom, { paddingBottom: insets.bottom }]}>
            <View style={styles.handle} />
            {body}
          </View>
        </KeyboardSpace>
      ) : (
        <View
          onTouchStart={noteUse}
          style={[
            styles.screen,
            {
              paddingTop: full ? insets.top : 0,
              paddingBottom: insets.bottom,
              paddingLeft: insets.left,
              paddingRight: insets.right,
            },
          ]}
        >
          {full && <StatusBar barStyle={dark ? 'light-content' : 'dark-content'} />}
          {body}
        </View>
      )}
    </Modal>
  );
}

const useStyles = themed((c) => ({
  screen: { flex: 1, backgroundColor: c.surface },
  content: { padding: space.l, paddingTop: 0, gap: space.m },
  fullContent: { flex: 1, padding: space.l, paddingTop: 0, gap: space.m },
  footer: { paddingHorizontal: space.l, paddingVertical: space.m, borderTopWidth: 1, borderColor: c.line },
  scrim: { flex: 1, backgroundColor: c.scrim },
  bottom: {
    flexShrink: 1,
    marginTop: -radius.sheet,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    backgroundColor: c.surface,
  },
  handle: { alignSelf: 'center', width: 36, height: 5, marginTop: space.s, borderRadius: radius.full, backgroundColor: c.line },
}));
