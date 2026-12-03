import { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
  useWindowDimensions,
  Linking,
  Alert,
} from 'react-native';
import { Image } from 'expo-image';
import { SafeAreaView } from 'react-native-safe-area-context';
import { format, parseISO } from 'date-fns';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { successNotification, selectionFeedback, errorNotification } from '../../utils/haptics';
import ImageViewer from '../../components/ImageViewer';
import api from '../../services/api';
import { Ionicons } from '@expo/vector-icons';
import { useLayout } from '../../hooks/useLayout';
import ErrorState from '../../components/ErrorState';
import { isSafeUrl } from '../../utils/urlSafety';

const GAP = 2;
const TABLET_BREAKPOINT = 768;

// Matches youtube.com/watch?v=, youtube.com/shorts/, and youtu.be/ short links.
// 11-char video ID is the standard YouTube format.
const YOUTUBE_REGEX = /(?:youtube\.com\/(?:watch\?v=|shorts\/)|youtu\.be\/|m\.youtube\.com\/watch\?v=)([\w-]{11})/;

function youTubeThumb(url) {
  if (!url) return null;
  const m = url.match(YOUTUBE_REGEX);
  return m ? `https://img.youtube.com/vi/${m[1]}/hqdefault.jpg` : null;
}

export default function GigGalleryScreen({ route }) {
  const { gigId, gigTitle, isAdmin = false } = route.params;
  const { colors } = useTheme();
  const { user } = useAuth();
  const { isTablet, contentMaxWidth } = useLayout();
  const { width: screenWidth } = useWindowDimensions();

  const [media, setMedia] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [viewerVisible, setViewerVisible] = useState(false);
  const [viewerImage, setViewerImage] = useState(null);

  const numColumns = screenWidth >= TABLET_BREAKPOINT ? 5 : 3;
  const itemSize = (screenWidth - GAP * (numColumns - 1)) / numColumns;

  const loadMedia = useCallback(async () => {
    try {
      setLoadError(null);
      const data = await api.getGigMedia(gigId);
      setMedia(data);
    } catch (err) {
      setLoadError('Failed to load media');
    } finally {
      setLoading(false);
    }
  }, [gigId]);

  useEffect(() => {
    loadMedia();
  }, [loadMedia]);

  const handleItemPress = useCallback((item) => {
    if (item.type === 'image') {
      setViewerImage(item.url);
      setViewerVisible(true);
      return;
    }
    // video / youtube / link → open the URL externally (YouTube app, browser,
    // photos for a video file URL, etc.). Previously only image taps did
    // anything; everything else looked broken because the gallery cell
    // silently swallowed the tap.
    if (item.url && isSafeUrl(item.url)) {
      Linking.openURL(item.url).catch(() => {});
    }
  }, []);

  // Only the uploader or a workspace admin may remove an item — the server
  // enforces the same rule.
  const canDelete = useCallback(
    (item) => isAdmin || (!!user?.id && (item.uploadedById === user.id || item.uploadedBy?.id === user.id)),
    [isAdmin, user?.id]
  );

  const handleDelete = useCallback((item) => {
    selectionFeedback();
    Alert.alert(
      'Remove attachment?',
      item.type === 'image' ? 'This photo will be removed from the event for everyone.'
        : 'This attachment will be removed from the event for everyone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            try {
              await api.deleteGigMedia(gigId, item.id);
              setMedia(prev => prev.filter(m => m.id !== item.id));
              successNotification();
            } catch (err) {
              errorNotification();
              Alert.alert('Error', err.message || 'Failed to remove attachment');
            }
          },
        },
      ]
    );
  }, [gigId]);

  const renderItem = useCallback(({ item }) => {
    const isImage = item.type === 'image';
    const isVideo = item.type === 'video';
    // 'youtube' is the canonical type, but be tolerant of older 'link' rows
    // that happen to be YouTube URLs — render them with the YouTube thumbnail
    // so they don't show up as nondescript link icons in the grid.
    const ytThumb = (item.type === 'youtube' || item.type === 'link') ? youTubeThumb(item.url) : null;
    const isYouTube = !!ytThumb;

    const uploaderName = item.uploadedBy?.displayName || 'Unknown';
    const uploadDate = item.createdAt
      ? format(parseISO(item.createdAt), 'dd-MMM')
      : '';

    const kindLabel = isImage ? 'Photo' : isYouTube ? 'YouTube video' : isVideo ? 'Video' : 'Link';

    return (
      <TouchableOpacity
        style={[styles.gridItem, { width: itemSize, height: itemSize }]}
        onPress={() => handleItemPress(item)}
        onLongPress={canDelete(item) ? () => handleDelete(item) : undefined}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityHint={canDelete(item) ? 'Long press to remove' : undefined}
        accessibilityLabel={`${kindLabel}${item.caption ? `: ${item.caption}` : ''} by ${uploaderName}`}
      >
        {isImage ? (
          <Image
            source={{ uri: item.url }}
            style={styles.thumbnail}
            contentFit="cover"
            accessibilityLabel={item.caption || 'Gig photo'}
          />
        ) : isYouTube ? (
          <View style={styles.thumbnail}>
            <Image
              source={{ uri: ytThumb }}
              style={styles.thumbnail}
              contentFit="cover"
              accessibilityLabel={item.caption || 'YouTube video thumbnail'}
            />
            <View style={styles.playOverlay} pointerEvents="none">
              <View style={styles.playIconContainer}>
                <Text style={styles.playIcon}>{'▶'}</Text>
              </View>
            </View>
          </View>
        ) : isVideo ? (
          <View style={[styles.thumbnail, styles.videoPlaceholder, { backgroundColor: colors.bgTertiary }]}>
            <View style={styles.playIconContainer}>
              <Text style={styles.playIcon}>{'\u25B6'}</Text>
            </View>
          </View>
        ) : (
          <View style={[styles.thumbnail, { backgroundColor: colors.bgTertiary, justifyContent: 'center', alignItems: 'center' }]}>
            <Ionicons name="link-outline" size={24} color={colors.textSecondary} />
          </View>
        )}
        {/* Overlay with uploader info */}
        <View style={styles.overlay}>
          <Text style={styles.overlayText} numberOfLines={1}>
            {uploaderName}
          </Text>
          {uploadDate ? (
            <Text style={styles.overlayDate}>{uploadDate}</Text>
          ) : null}
        </View>
      </TouchableOpacity>
    );
  }, [itemSize, colors, handleItemPress, canDelete, handleDelete]);

  if (loading) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.bgPrimary }, isTablet && styles.tabletContainer]} edges={['bottom']}>
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      </SafeAreaView>
    );
  }

  if (loadError) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.bgPrimary }, isTablet && styles.tabletContainer]} edges={['bottom']}>
        <ErrorState message={loadError} onRetry={loadMedia} iconName="images-outline" />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.bgPrimary }, isTablet && styles.tabletContainer]} edges={['bottom']}>
      <FlatList
        data={media}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        key={numColumns}
        numColumns={numColumns}
        columnWrapperStyle={styles.row}
        contentContainerStyle={[styles.listContent, isTablet && { maxWidth: contentMaxWidth, alignSelf: 'center', width: '100%' }]}
        ListFooterComponent={media.some(canDelete) ? (
          <Text maxFontSizeMultiplier={1.5} style={[styles.hintText, { color: colors.textSecondary }]}>
            Touch and hold an item to remove it.
          </Text>
        ) : null}
        ListEmptyComponent={
          <View style={styles.centered}>
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
              No photos or videos yet
            </Text>
          </View>
        }
      />

      <ImageViewer
        visible={viewerVisible}
        imageUrl={viewerImage}
        onClose={() => {
          setViewerVisible(false);
          setViewerImage(null);
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  tabletContainer: { maxWidth: 700, width: '100%', alignSelf: 'center' },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 40 },
  listContent: { flexGrow: 1 },
  row: { gap: GAP },
  gridItem: {
    position: 'relative',
    overflow: 'hidden',
    marginBottom: GAP,
  },
  thumbnail: {
    width: '100%',
    height: '100%',
  },
  videoPlaceholder: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  // Absolute-positioned play-button overlay on top of a YouTube thumbnail.
  playOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
  },
  playIconContainer: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  playIcon: {
    color: '#ffffff',
    fontSize: 18,
    marginLeft: 3,
  },
  overlay: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(0,0,0,0.5)',
    paddingHorizontal: 6,
    paddingVertical: 3,
  },
  overlayText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '600',
  },
  overlayDate: {
    color: 'rgba(255,255,255,0.7)',
    fontSize: 10,
  },
  emptyText: { fontSize: 15 },
  hintText: { fontSize: 12, textAlign: 'center', paddingVertical: 12 },
});
