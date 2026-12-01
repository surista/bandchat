import { useState, useEffect, useCallback } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';
import { useSocket } from '../context/SocketContext';
import api from '../services/api';
import { MIN_TOUCH_TARGET } from '../utils/touchTarget';

/**
 * Channel-list reminder: open Scheduler items the current user has not
 * answered. Shown as soon as the workspace opens (i.e. on login) and stays
 * until they answer or the item is closed. Web twin:
 * client/src/components/band/SchedulerPendingBanner.jsx.
 */
export default function SchedulerPendingBanner({ workspaceId, onOpen }) {
  const { colors } = useTheme();
  const { socket } = useSocket();
  const [pending, setPending] = useState([]);

  const load = useCallback(() => {
    api.getPendingDatePolls(workspaceId).then(setPending).catch(() => {});
  }, [workspaceId]);

  // On open, and again whenever the user comes back to the list (e.g. after
  // answering in the Scheduler).
  useFocusEffect(load);

  // Any change to a date poll can change what is pending, so just re-ask.
  useEffect(() => {
    if (!socket) return;
    const events = ['datePoll:created', 'datePoll:updated', 'datePoll:deleted', 'connect'];
    events.forEach(e => socket.on(e, load));
    return () => events.forEach(e => socket.off(e, load));
  }, [socket, load]);

  if (pending.length === 0) return null;

  const first = pending[0];
  const proposer = first.createdBy?.displayName || first.removedCreatorName;
  const headline = pending.length === 1 ? first.title : `${pending.length} dates to answer`;
  const detail = pending.length === 1
    ? `${proposer ? `${proposer} is asking` : 'Someone is asking'} which dates work for you`
    : pending.map(p => p.title).join(' \u00B7 ');

  return (
    <Pressable
      onPress={onOpen}
      style={({ pressed }) => [styles.banner, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`${headline}. ${detail}`}
      accessibilityHint="Opens the Scheduler"
    >
      <Ionicons name="calendar-number-outline" size={20} color="#d97706" />
      <View style={styles.text}>
        <Text style={[styles.headline, { color: colors.textPrimary }]} numberOfLines={1} maxFontSizeMultiplier={1.6}>{headline}</Text>
        <Text style={[styles.detail, { color: colors.textSecondary }]} numberOfLines={1} maxFontSizeMultiplier={1.5}>{detail}</Text>
      </View>
      <Text style={styles.action} maxFontSizeMultiplier={1.4}>Answer</Text>
      <Ionicons name="chevron-forward" size={16} color="#d97706" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 12,
    marginTop: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minHeight: MIN_TOUCH_TARGET,
    borderRadius: 10,
    borderWidth: 1,
    backgroundColor: 'rgba(234,179,8,0.15)',
    borderColor: 'rgba(234,179,8,0.4)',
  },
  pressed: { opacity: 0.6 },
  text: { flex: 1 },
  headline: { fontSize: 13, fontWeight: '600' },
  detail: { fontSize: 12, marginTop: 1 },
  action: { fontSize: 13, fontWeight: '700', color: '#d97706' },
});
