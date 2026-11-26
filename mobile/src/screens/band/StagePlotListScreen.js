import { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { mediumImpact, successNotification } from '../../utils/haptics';
import { Ionicons } from '@expo/vector-icons';
import ErrorState from '../../components/ErrorState';
import PressableRow from '../../components/PressableRow';
import api from '../../services/api';
import ActionSheet from '../../components/ActionSheet';
import { format } from 'date-fns';
import { useLayout } from '../../hooks/useLayout';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export default function StagePlotListScreen({ navigation, route }) {
  const { workspaceId } = route.params;
  const { colors } = useTheme();
  const { isTablet, contentMaxWidth } = useLayout();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();

  const [plots, setPlots] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [selectedPlot, setSelectedPlot] = useState(null);
  const [showActions, setShowActions] = useState(false);

  const loadPlots = useCallback(async () => {
    setLoadError(null);
    try {
      const data = await api.getStagePlots(workspaceId);
      setPlots(data);
    } catch (err) {
      setLoadError('Could not load stage plots');
    } finally {
      setLoading(false);
    }
  }, [workspaceId]);

  useEffect(() => {
    loadPlots();
  }, [loadPlots]);

  useEffect(() => {
    const unsub = navigation.addListener('focus', loadPlots);
    return unsub;
  }, [navigation, loadPlots]);

  // Guards the FAB / empty-state button against a double tap creating two
  // "Untitled Stage Plot" records.
  const creatingRef = useRef(false);
  const handleCreate = useCallback(async () => {
    if (creatingRef.current) return;
    creatingRef.current = true;
    try {
      const plot = await api.createStagePlot(workspaceId, { title: 'Untitled Stage Plot' });
      navigation.navigate('StagePlotEditor', { plotId: plot.id, workspaceId });
    } catch (err) {
      Alert.alert('Error', err.message || 'Failed to create stage plot');
    } finally {
      creatingRef.current = false;
    }
  }, [workspaceId, navigation]);

  const handleDuplicate = useCallback(async (plot) => {
    try {
      await api.duplicateStagePlot(plot.id);
      successNotification();
      loadPlots();
    } catch (err) {
      Alert.alert('Error', err.message || 'Failed to duplicate');
    }
  }, [loadPlots]);

  const handleDelete = useCallback((plot) => {
    Alert.alert(
      'Delete Stage Plot',
      `Delete "${plot.title}"?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await api.deleteStagePlot(plot.id);
              successNotification();
              loadPlots();
            } catch (err) {
              Alert.alert('Error', err.message || 'Failed to delete');
            }
          },
        },
      ]
    );
  }, [loadPlots]);

  const handleLongPress = useCallback((plot) => {
    mediumImpact();
    setSelectedPlot(plot);
    setShowActions(true);
  }, []);

  const renderItem = useCallback(({ item }) => {
    const creatorName = item.createdBy?.displayName || item.removedCreatorName || 'Unknown';
    return (
      <PressableRow
        style={[styles.plotItem, { backgroundColor: colors.bgSecondary, borderColor: colors.border }]}
        onPress={() => navigation.navigate('StagePlotEditor', { plotId: item.id, workspaceId })}
        onLongPress={() => handleLongPress(item)}
        delayLongPress={250}
        accessibilityRole="button"
        accessibilityLabel={`Stage plot: ${item.title}`}
      >
        <View style={styles.plotIcon}>
          <Ionicons name="map-outline" size={24} color={colors.primary} />
        </View>
        <View style={styles.plotInfo}>
          <Text style={[styles.plotTitle, { color: colors.textPrimary }]} numberOfLines={1}>
            {item.title}
          </Text>
          <Text style={[styles.plotMeta, { color: colors.textSecondary }]}>
            {creatorName} {'\u00B7'} {format(new Date(item.updatedAt), 'MMM d, yyyy')}
          </Text>
          {item.gig && (
            <Text style={[styles.plotGig, { color: colors.primary }]} numberOfLines={1}>
              <Ionicons name="musical-notes-outline" size={13} color={colors.primary} /> {item.gig.title}
            </Text>
          )}
        </View>
        <Text style={[styles.plotArrow, { color: colors.textSecondary }]}>{'\u203A'}</Text>
      </PressableRow>
    );
  }, [colors, navigation, workspaceId, handleLongPress]);

  if (loading) {
    return (
      <View style={[styles.container, { backgroundColor: colors.bgPrimary }, isTablet && styles.tabletContainer]}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      </View>
    );
  }

  if (loadError && plots.length === 0) {
    return (
      <View style={[styles.container, { backgroundColor: colors.bgPrimary }, isTablet && styles.tabletContainer]}>
        <ErrorState
          iconName="map-outline"
          title="Couldn't load stage plots"
          message={loadError}
          onRetry={() => { setLoadError(null); loadPlots(); }}
        />
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.bgPrimary }, isTablet && styles.tabletContainer]}>
      {plots.length === 0 ? (
        <View style={styles.emptyState}>
          <Ionicons name="map-outline" size={48} color={colors.textSecondary} style={{ marginBottom: 12 }} />
          <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>No stage plots yet</Text>
          <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
            Create stage plots to plan your equipment layout for gigs.
          </Text>
          <TouchableOpacity
            style={[styles.createButton, { backgroundColor: '#16a34a' }]}
            onPress={handleCreate}
            activeOpacity={0.7}
          >
            <Text style={styles.createButtonText}>+ Create Stage Plot</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <>
          <FlatList
            data={plots}
            keyExtractor={(item) => item.id}
            renderItem={renderItem}
            contentInsetAdjustmentBehavior="automatic"
            // Room for the FAB + the system nav bar (edge-to-edge on Android).
            contentContainerStyle={[styles.listContent, { paddingBottom: insets.bottom + 96 }, isTablet && { maxWidth: contentMaxWidth, alignSelf: 'center', width: '100%' }]}
          />
          <TouchableOpacity
            style={[styles.fab, { backgroundColor: colors.primary, bottom: insets.bottom + 24 }]}
            onPress={handleCreate}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Create stage plot"
          >
            <Ionicons name="add" size={28} color="#ffffff" />
          </TouchableOpacity>
        </>
      )}

      <ActionSheet
        visible={showActions}
        onClose={() => setShowActions(false)}
        title={selectedPlot?.title}
        actions={[
          {
            label: 'Export PDF',
            onPress: () => {
              setShowActions(false);
              if (selectedPlot) {
                navigation.navigate('StagePlotEditor', { plotId: selectedPlot.id, workspaceId, autoExport: true });
              }
            },
          },
          {
            label: 'Duplicate',
            onPress: () => {
              setShowActions(false);
              if (selectedPlot) handleDuplicate(selectedPlot);
            },
          },
          {
            label: 'Delete',
            destructive: true,
            onPress: () => {
              setShowActions(false);
              if (selectedPlot) handleDelete(selectedPlot);
            },
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  tabletContainer: { maxWidth: 700, width: '100%', alignSelf: 'center' },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  listContent: {
    padding: 16,
    gap: 10,
  },
  plotItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  plotIcon: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: 'rgba(139, 92, 246, 0.15)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  plotIconText: {
    fontSize: 22,
  },
  plotInfo: {
    flex: 1,
  },
  plotTitle: {
    fontSize: 16,
    fontWeight: '600',
  },
  plotMeta: {
    fontSize: 13,
    marginTop: 2,
  },
  plotGig: {
    fontSize: 13,
    marginTop: 2,
  },
  plotArrow: {
    fontSize: 24,
    fontWeight: '300',
    marginLeft: 8,
  },
  emptyState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32,
  },
  emptyIcon: {
    fontSize: 48,
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 8,
  },
  emptyText: {
    fontSize: 14,
    textAlign: 'center',
    marginBottom: 20,
    lineHeight: 20,
  },
  createButton: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 8,
  },
  createButtonText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '600',
  },
  fab: {
    position: 'absolute',
    right: 20,
    bottom: 24,
    width: 56,
    height: 56,
    borderRadius: 28,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 8,
  },
});
