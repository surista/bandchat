import { useCallback, useRef } from 'react';
import { Alert } from 'react-native';

/**
 * Back-button guard for forms shown in an RN <Modal>.
 *
 * Android's hardware back / back gesture fires the Modal's `onRequestClose`,
 * which these forms wired straight to "close" — one stray back swipe threw
 * away everything typed. Screen-level forms have `useDiscardChangesGuard`;
 * this is the equivalent for modal forms.
 *
 *   const requestClose = useModalDiscardGuard(showModal, [name, notes], close);
 *   <Modal visible={showModal} onRequestClose={requestClose}>
 *
 * The form values are snapshotted on the render where `visible` turns true, so
 * set them in the same handler that opens the modal. The explicit Cancel
 * button should keep calling `close` directly.
 */
export default function useModalDiscardGuard(visible, values, close) {
  const snapshotRef = useRef(null);
  const wasVisibleRef = useRef(false);
  const current = JSON.stringify(values);

  if (visible && !wasVisibleRef.current) snapshotRef.current = current;
  wasVisibleRef.current = visible;

  const currentRef = useRef(current);
  currentRef.current = current;
  const closeRef = useRef(close);
  closeRef.current = close;

  return useCallback(() => {
    if (snapshotRef.current === currentRef.current) {
      closeRef.current();
      return;
    }
    Alert.alert('Discard changes?', 'What you entered will be lost.', [
      { text: 'Keep Editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => closeRef.current() },
    ]);
  }, []);
}
