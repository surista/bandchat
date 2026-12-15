import { View, Text, Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';
import { MIN_TOUCH_TARGET } from '../utils/touchTarget';

const MAX_ROWS = 4;
const AMBER = '#d97706';

const KINDS = {
  announcement: { icon: 'megaphone-outline', action: 'Read', route: 'Announcements', label: 'Announcement' },
  poll: { icon: 'checkbox-outline', action: 'Vote', route: 'Polls', label: 'Poll' },
  datePoll: { icon: 'calendar-number-outline', action: 'Answer', route: 'Scheduler', label: 'Scheduler' },
};

/**
 * Channel-list block listing everything still waiting on the current user:
 * announcements to acknowledge, polls to vote in, Scheduler items to answer.
 * Shown as soon as the workspace opens and sits outside the collapsible
 * sections so it can't be hidden by accident. Each row opens the screen where
 * it can be dealt with. Web twin:
 * client/src/components/band/WaitingForYouBanner.jsx.
 */
export default function WaitingForYouBanner({ items, onOpen }) {
  const { colors } = useTheme();
  if (!items || items.length === 0) return null;

  const rows = items.slice(0, MAX_ROWS).filter(item => KINDS[item.type]);
  const extra = items.length - rows.length;

  return (
    <View style={styles.banner}>
      <View style={styles.header} accessible accessibilityRole="header" accessibilityLabel={`Waiting for you, ${items.length} ${items.length === 1 ? 'item' : 'items'}`}>
        <Text style={styles.title} maxFontSizeMultiplier={1.4}>WAITING FOR YOU</Text>
        <View style={styles.count}>
          <Text style={styles.countText} maxFontSizeMultiplier={1.3}>{items.length}</Text>
        </View>
      </View>
      {rows.map(item => {
        const kind = KINDS[item.type];
        const detail = item.from ? `${kind.label} · ${item.from}` : kind.label;
        return (
          <Pressable
            key={`${item.type}-${item.id}`}
            onPress={() => onOpen?.(kind.route)}
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={`${kind.label}: ${item.title}${item.from ? `, from ${item.from}` : ''}`}
            accessibilityHint={`Opens ${kind.route}`}
          >
            <Ionicons name={kind.icon} size={20} color={AMBER} />
            <View style={styles.text}>
              <Text style={[styles.headline, { color: colors.textPrimary }]} numberOfLines={1} maxFontSizeMultiplier={1.6}>{item.title}</Text>
              <Text style={[styles.detail, { color: colors.textSecondary }]} numberOfLines={1} maxFontSizeMultiplier={1.5}>{detail}</Text>
            </View>
            <Text style={styles.action} maxFontSizeMultiplier={1.4}>{kind.action}</Text>
            <Ionicons name="chevron-forward" size={16} color={AMBER} />
          </Pressable>
        );
      })}
      {extra > 0 && (
        <Text style={[styles.more, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>
          +{extra} more {'—'} see the badges in the Band menu
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    marginHorizontal: 12,
    marginTop: 12,
    borderRadius: 10,
    borderWidth: 1,
    backgroundColor: 'rgba(234,179,8,0.15)',
    borderColor: 'rgba(234,179,8,0.4)',
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 2,
  },
  title: { flex: 1, fontSize: 12, fontWeight: '700', letterSpacing: 0.5, color: AMBER },
  count: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#ef4444',
  },
  countText: { fontSize: 12, fontWeight: '700', color: '#fff' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
    minHeight: MIN_TOUCH_TARGET,
  },
  pressed: { opacity: 0.6 },
  text: { flex: 1 },
  headline: { fontSize: 13, fontWeight: '600' },
  detail: { fontSize: 12, marginTop: 1 },
  action: { fontSize: 13, fontWeight: '700', color: AMBER },
  more: { fontSize: 12, paddingHorizontal: 12, paddingBottom: 8 },
});
