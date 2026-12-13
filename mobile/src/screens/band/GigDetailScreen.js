import { useState, useEffect, useCallback, useLayoutEffect, useRef, memo } from 'react';
import {
  View,
  Text,
  ScrollView,
  TextInput,
  TouchableOpacity,
  Modal,
  Alert,
  ActivityIndicator,
  Linking,
  StyleSheet,
  Platform,
  FlatList,
  Pressable,
} from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { prepareImageForUpload } from '../../utils/prepareImageUpload';
import * as DocumentPicker from 'expo-document-picker';
import DateTimePicker from '@react-native-community/datetimepicker';
import * as Calendar from 'expo-calendar';
import { format, parseISO, formatDistanceToNow, differenceInHours } from 'date-fns';
import { useHeaderHeight } from '@react-navigation/elements';
import { usePreventRemove } from '@react-navigation/native';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useSocket } from '../../context/SocketContext';
import { useToast } from '../../context/ToastContext';
import { successNotification, selectionFeedback, errorNotification } from '../../utils/haptics';
import api from '../../services/api';
import { useLayout } from '../../hooks/useLayout';
import { useDiscardChangesGuard } from '../../hooks/useDiscardChangesGuard';
import ErrorState from '../../components/ErrorState';
import { SkeletonList } from '../../components/SkeletonLoader';
import { Image } from 'expo-image';
import getCurrencySymbol from '../../utils/getCurrencySymbol';
import { parseAmount } from '../../utils/parseAmount';
import { Ionicons } from '@expo/vector-icons';
import ActionSheet from '../../components/ActionSheet';
import PressableRow from '../../components/PressableRow';
import ReanimatedSwipeable from 'react-native-gesture-handler/ReanimatedSwipeable';
import Reanimated, { useAnimatedStyle, interpolate, Extrapolate } from 'react-native-reanimated';
import * as Clipboard from 'expo-clipboard';
import { TYPE_COLORS, STATUS_COLORS } from '../../utils/constants';
import { badgeColors } from '../../utils/badgeColors';
import { updateWidgetGigData } from '../../services/widgetService';
import { isSafeUrl } from '../../utils/urlSafety';
import { MAX_AUDIO_SIZE } from '../../utils/fileValidation';
import { MIN_TOUCH_TARGET } from '../../utils/touchTarget';
import { isMultiDay, rollEndPastMidnight } from '../../utils/gigDates';

const ATTENDEE_STATUSES = ['ATTENDING', 'MAYBE', 'NOT_ATTENDING'];
const ATTENDEE_LABELS = { ATTENDING: 'Going', MAYBE: 'Maybe', NOT_ATTENDING: 'Not Going' };
const ATTENDEE_COLORS = { ATTENDING: '#22c55e', MAYBE: '#eab308', NOT_ATTENDING: '#ef4444' };

const GIG_TYPES = ['GIG', 'REHEARSAL', 'RECORDING', 'OTHER'];
const GIG_STATUSES = ['SCHEDULED', 'COMPLETED', 'CANCELLED'];

export default function GigDetailScreen({ navigation, route }) {
  const { gigId, workspaceId, editing: startEditing, prefill } = route.params;
  const isNew = !gigId;
  // A new event can arrive part-filled (the Scheduler passes the picked date):
  // { title, date: 'YYYY-MM-DD', notes }. Ignored when opening an existing event.
  const draft = isNew ? prefill : null;
  const { user } = useAuth()
  const { isTablet, contentMaxWidth } = useLayout();
  const { colors, mode } = useTheme();
  const insets = useSafeAreaInsets();
  const { socket } = useSocket();
  const toast = useToast();
  const headerHeight = useHeaderHeight();
  const viewScrollRef = useRef(null);
  const editingCommentIdRef = useRef(null);

  const [gig, setGig] = useState(null);
  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(isNew || startEditing);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isLocked, setIsLocked] = useState(false);

  // Form
  const [title, setTitle] = useState(draft?.title || '');
  const [type, setType] = useState('GIG');
  const [status, setStatus] = useState('SCHEDULED');
  const [date, setDate] = useState(() => {
    // Build the day from its parts: new Date('YYYY-MM-DD') is UTC midnight,
    // which is the previous day in timezones behind UTC.
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(draft?.date || '');
    return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date();
  });
  const [endDate, setEndDate] = useState(null);
  const [multiDay, setMultiDay] = useState(false);
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [soundCheckTime, setSoundCheckTime] = useState('');
  const [eventStartTime, setEventStartTime] = useState('');
  const [performanceStartTime, setPerformanceStartTime] = useState('');
  const [venue, setVenue] = useState('');
  const [address, setAddress] = useState('');
  const [pay, setPay] = useState('');
  const [notes, setNotes] = useState(draft?.notes || '');

  // Currency
  const [currencySymbol, setCurrencySymbol] = useState('$');
  const [workspaceName, setWorkspaceName] = useState('');
  const [showTimePicker, setShowTimePicker] = useState(null); // 'start' | 'end' | 'soundCheck' | 'doors' | 'stage'

  // Media
  const [gigMedia, setGigMedia] = useState([]);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [showAddLink, setShowAddLink] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');

  // Comments
  const [comments, setComments] = useState([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [commentsError, setCommentsError] = useState(null);
  const [newComment, setNewComment] = useState('');
  const [commentSubmitting, setCommentSubmitting] = useState(false);
  const [editingCommentId, setEditingCommentId] = useState(null);
  const [editingCommentContent, setEditingCommentContent] = useState('');
  const [actionSheetCommentId, setActionSheetCommentId] = useState(null);

  // Pickers
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showEndDatePicker, setShowEndDatePicker] = useState(false);
  const [showTypePicker, setShowTypePicker] = useState(false);
  const [showStatusPicker, setShowStatusPicker] = useState(false);
  const [showVenuePicker, setShowVenuePicker] = useState(false);
  const [venuesList, setVenuesList] = useState([]);
  const [selectedVenueId, setSelectedVenueId] = useState(null);
  const [customVenue, setCustomVenue] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  // Setlists attached to this event, in set order (any event type).
  const [selectedSetlistIds, setSelectedSetlistIds] = useState([]);
  const [setlistsList, setSetlistsList] = useState([]);
  const [showSetlistPicker, setShowSetlistPicker] = useState(false);
  const [loadError, setLoadError] = useState(null);

  // Tentative-gig announcement — only relevant when creating a brand-new
  // gig. Confirming/rejecting an already-tentative gig is a separate action
  // (handleConfirmGig/handleRejectGig), not part of the normal save flow.
  const [isTentative, setIsTentative] = useState(false);
  const [tentativeChannelIds, setTentativeChannelIds] = useState([]);
  const [tentativeChannels, setTentativeChannels] = useState(null);
  const [showChannelPicker, setShowChannelPicker] = useState(false);
  const [confirmRejectLoading, setConfirmRejectLoading] = useState(false);

  useEffect(() => {
    if (!isNew || !isTentative || tentativeChannels !== null) return;
    api.getChannels(workspaceId)
      .then(data => setTentativeChannels(data.filter(c => !c.isDirect)))
      .catch(() => setTentativeChannels([]));
  }, [isNew, isTentative, tentativeChannels, workspaceId]);

  // Load workspace currency, admin status, and venues
  useEffect(() => {
    api.getWorkspace(workspaceId).then(ws => {
      setCurrencySymbol(getCurrencySymbol(ws.currency || 'USD'));
      setWorkspaceName(ws.name || '');
      const membership = ws.members?.find(m => m.userId === user?.id);
      setIsAdmin(membership?.role === 'ADMIN');
    }).catch(() => {});
    api.getVenues(workspaceId).then(setVenuesList).catch(() => {});
    api.getSetlists(workspaceId).then(d => setSetlistsList(Array.isArray(d) ? d : [])).catch(() => {});
  }, [workspaceId, user?.id]);

  useEffect(() => {
    if (isNew) return;
    (async () => {
      try {
        const [data, mediaData, commentsResult] = await Promise.all([
          api.getGig(gigId),
          api.getGigMedia(gigId).catch(() => []),
          api.getGigComments(gigId).then(d => ({ ok: true, data: d })).catch(err => ({ ok: false, err })),
        ]);
        setGig(data);
        setGigMedia(mediaData);
        if (commentsResult.ok) {
          setComments(Array.isArray(commentsResult.data) ? commentsResult.data : []);
          setCommentsError(null);
        } else {
          setComments([]);
          setCommentsError(commentsResult.err?.message || 'Failed to load comments');
        }
        populateForm(data);
      } catch (err) {
        setLoadError(err.message || 'Failed to load event');
      } finally {
        setLoading(false);
      }
    })();
  }, [gigId, isNew, navigation]);

  useEffect(() => {
    editingCommentIdRef.current = editingCommentId;
  }, [editingCommentId]);

  // Auto-scroll to newest comment when count grows, as long as the user
  // is already viewing near the bottom.
  const nearBottomRef = useRef(true);
  useEffect(() => {
    if (comments.length === 0) return;
    if (nearBottomRef.current && viewScrollRef.current?.scrollToEnd) {
      requestAnimationFrame(() => {
        viewScrollRef.current?.scrollToEnd({ animated: true });
      });
    }
  }, [comments.length]);

  useEffect(() => {
    if (!socket || !gigId) return;
    const onAdded = ({ gigId: incomingGigId, comment }) => {
      if (incomingGigId !== gigId || !comment) return;
      setComments(prev => prev.some(c => c.id === comment.id) ? prev : [...prev, comment]);
    };
    const onUpdated = ({ gigId: incomingGigId, comment }) => {
      if (incomingGigId !== gigId || !comment) return;
      setComments(prev => prev.map(c => c.id === comment.id ? comment : c));
      if (editingCommentIdRef.current === comment.id) {
        toast.warning('This comment was just updated by someone else. Your edits will overwrite theirs if you save.');
      }
    };
    const onDeleted = ({ gigId: incomingGigId, commentId }) => {
      if (incomingGigId !== gigId) return;
      setComments(prev => prev.filter(c => c.id !== commentId));
      if (editingCommentIdRef.current === commentId) {
        setEditingCommentId(null);
        setEditingCommentContent('');
        toast.info('The comment you were editing was deleted.');
      }
    };
    socket.on('gig:commentAdded', onAdded);
    socket.on('gig:commentUpdated', onUpdated);
    socket.on('gig:commentDeleted', onDeleted);
    return () => {
      socket.off('gig:commentAdded', onAdded);
      socket.off('gig:commentUpdated', onUpdated);
      socket.off('gig:commentDeleted', onDeleted);
    };
  }, [socket, gigId, toast]);

  // usePreventRemove (not a raw 'beforeRemove' listener + preventDefault):
  // on native-stack only this also holds back the native swipe-back / Android
  // back gesture — the listener alone let those pop the screen and lose the
  // comment.
  const hasPendingComment = !!editingCommentId || newComment.trim().length > 0;
  usePreventRemove(hasPendingComment, ({ data }) => {
    const message = editingCommentId
      ? 'You have an unsaved comment edit. Discard it?'
      : 'You have an unsent comment. Discard it?';
    Alert.alert(
      'Discard changes?',
      message,
      [
        { text: 'Keep editing', style: 'cancel' },
        {
          text: 'Discard',
          style: 'destructive',
          onPress: () => {
            setEditingCommentId(null);
            setEditingCommentContent('');
            setNewComment('');
            navigation.dispatch(data.action);
          },
        },
      ],
    );
  });

  const reloadComments = useCallback(async () => {
    if (!gigId) return;
    setCommentsLoading(true);
    try {
      const data = await api.getGigComments(gigId);
      setComments(Array.isArray(data) ? data : []);
      setCommentsError(null);
    } catch (err) {
      setCommentsError(err?.message || 'Failed to load comments');
    } finally {
      setCommentsLoading(false);
    }
  }, [gigId]);

  const handleStartEditComment = useCallback((id, content) => {
    selectionFeedback();
    setEditingCommentId(id);
    setEditingCommentContent(content);
  }, []);

  const handleCancelEditComment = useCallback(() => {
    setEditingCommentId(null);
    setEditingCommentContent('');
  }, []);

  const handleAddComment = useCallback(async () => {
    const content = newComment.trim();
    if (!content || !gigId || commentSubmitting) return;
    setCommentSubmitting(true);
    try {
      const created = await api.addGigComment(gigId, content);
      setComments(prev => prev.some(c => c.id === created.id) ? prev : [...prev, created]);
      setNewComment('');
      successNotification();
    } catch (err) {
      errorNotification();
      Alert.alert('Error', err.message || 'Failed to add comment');
    } finally {
      setCommentSubmitting(false);
    }
  }, [newComment, gigId, commentSubmitting]);

  const handleSaveEditComment = useCallback(async () => {
    const content = editingCommentContent.trim();
    if (!content || !editingCommentId || commentSubmitting) return;
    setCommentSubmitting(true);
    try {
      const updated = await api.updateGigComment(gigId, editingCommentId, content);
      setComments(prev => prev.map(c => c.id === updated.id ? updated : c));
      setEditingCommentId(null);
      setEditingCommentContent('');
      successNotification();
    } catch (err) {
      errorNotification();
      Alert.alert('Error', err.message || 'Failed to update comment');
    } finally {
      setCommentSubmitting(false);
    }
  }, [editingCommentContent, editingCommentId, gigId, commentSubmitting]);

  const handleDeleteComment = useCallback((commentId) => {
    Alert.alert('Delete Comment', 'Delete this comment?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await api.deleteGigComment(gigId, commentId);
            setComments(prev => prev.filter(c => c.id !== commentId));
            successNotification();
          } catch (err) {
            errorNotification();
            Alert.alert('Error', err.message || 'Failed to delete comment');
          }
        },
      },
    ]);
  }, [gigId]);

  const handleLongPressComment = useCallback((commentId) => {
    selectionFeedback();
    setActionSheetCommentId(commentId);
  }, []);

  const handleCopyComment = useCallback(async (commentId) => {
    const c = comments.find(x => x.id === commentId);
    if (!c?.content) return;
    try {
      await Clipboard.setStringAsync(c.content);
      toast.success('Comment copied');
    } catch {
      toast.error('Failed to copy');
    }
  }, [comments, toast]);

  const actionSheetComment = comments.find(c => c.id === actionSheetCommentId) || null;
  const actionSheetActions = actionSheetComment ? (() => {
    const isOwn = actionSheetComment.createdById === user?.id;
    const canDelete = isOwn || isAdmin;
    const out = [
      { label: 'Copy', onPress: () => handleCopyComment(actionSheetComment.id) },
    ];
    if (isOwn) {
      out.push({ label: 'Edit', onPress: () => handleStartEditComment(actionSheetComment.id, actionSheetComment.content) });
    }
    if (canDelete) {
      out.push({ label: 'Delete', destructive: true, onPress: () => handleDeleteComment(actionSheetComment.id) });
    }
    return out;
  })() : [];

  // Convert HH:mm string to Date for time picker, and back
  const timeStringToDate = (timeStr) => {
    if (!timeStr) return new Date(2000, 0, 1, 19, 0); // default 19:00
    const [h, m] = timeStr.split(':').map(Number);
    return new Date(2000, 0, 1, h || 0, m || 0);
  };
  const dateToTimeString = (d) => {
    const h = d.getHours().toString().padStart(2, '0');
    const m = d.getMinutes().toString().padStart(2, '0');
    return `${h}:${m}`;
  };

  const handleTimeChange = (field, setter) => (event, selectedDate) => {
    if (Platform.OS === 'android') setShowTimePicker(null);
    if (event.type === 'dismissed') { setShowTimePicker(null); return; }
    if (selectedDate) setter(dateToTimeString(selectedDate));
    // iOS: leave the compact picker mounted. It fires onChange for every
    // wheel tick, so unmounting here closed the popover after the first one
    // (pick the hour, picker vanishes, reopen for the minutes). Tapping the
    // row again hides it.
  };
  const toggleTimePicker = (field) => setShowTimePicker(prev => (prev === field ? null : field));

  const populateForm = useCallback((data) => {
    if (!data) return;
    setTitle(data.title || '');
    setType(data.type || 'GIG');
    setStatus(data.status || 'SCHEDULED');
    if (data.date) {
      try {
        const parsedDate = parseISO(data.date);
        setDate(parsedDate);
        // Extract time from the date field (time is embedded in the datetime)
        setStartTime(format(parsedDate, 'HH:mm'));
      } catch {
        setDate(new Date());
        setStartTime('');
      }
    }
    if (data.endDate) {
      try {
        const parsedEndDate = parseISO(data.endDate);
        setEndTime(format(parsedEndDate, 'HH:mm'));
        // Check if multi-day (different dates)
        // A late finish (21:00 → 01:00) is stored on the next day but is
        // still a single-day event.
        if (data.date && isMultiDay(parseISO(data.date), parsedEndDate)) {
          setMultiDay(true);
          setEndDate(parsedEndDate);
        } else {
          setMultiDay(false);
          setEndDate(null);
        }
      } catch {
        setEndTime('');
        setMultiDay(false);
        setEndDate(null);
      }
    } else {
      setEndTime('');
      setMultiDay(false);
      setEndDate(null);
    }
    setSelectedSetlistIds(
      [...(data.setlists || [])]
        .sort((a, b) => (a.setNumber || 0) - (b.setNumber || 0))
        .map(gs => gs.setlistId || gs.setlist?.id)
        .filter(Boolean)
    );
    setSoundCheckTime(data.soundCheckTime || '');
    setEventStartTime(data.eventStartTime || '');
    setPerformanceStartTime(data.performanceStartTime || '');
    setVenue(data.venue || '');
    setAddress(data.address || '');
    setPay(data.pay ? String(data.pay) : '');
    setNotes(data.notes || '');
    setIsLocked(data.isLocked || false);
    setSelectedVenueId(data.venueId || null);
    setCustomVenue(!data.venueId && !!(data.venue));
  }, []);

  useLayoutEffect(() => {
    if (isNew) {
      navigation.setOptions({ title: 'New Event' });
    } else if (editing) {
      navigation.setOptions({ title: 'Edit Event' });
    } else if (gig) {
      navigation.setOptions({ title: gig.title || 'Event' });
    }
  }, [navigation, isNew, editing, gig]);

  const isCreator = !gig || gig.createdById === user?.id;
  const canEdit = (!gig?.isLocked && (isCreator || isAdmin)) || isAdmin;

  useLayoutEffect(() => {
    if (!isNew && !editing && !loading && canEdit) {
      navigation.setOptions({
        headerRight: () => (
          <TouchableOpacity onPress={() => setEditing(true)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} accessibilityRole="button" accessibilityLabel="Edit event">
            <Text style={{ color: colors.primary, fontSize: 16, fontWeight: '600' }}>Edit</Text>
          </TouchableOpacity>
        ),
      });
    } else {
      navigation.setOptions({ headerRight: undefined });
    }
  }, [navigation, isNew, editing, loading, colors.primary, canEdit]);

  const handleSave = useCallback(async () => {
    const errors = {};
    const trimmedTitle = title.trim();
    if (!trimmedTitle) errors.title = 'Title is required';
    if (pay) {
      const payNum = parseAmount(pay);
      if (isNaN(payNum) || payNum < 0) errors.pay = 'Pay must be a valid number';
    }
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }
    setFieldErrors({});
    setSaving(true);
    // Combine date + time into full ISO datetimes (like web client)
    const dateStr = format(date, 'yyyy-MM-dd');
    const endDateStr = multiDay && endDate ? format(endDate, 'yyyy-MM-dd') : dateStr;
    const timeRegex = /^\d{1,2}:\d{2}$/;
    const parsedStart = startTime.trim() && timeRegex.test(startTime.trim())
      ? new Date(`${dateStr}T${startTime.trim()}`)
      : null;
    const startDateTime = (parsedStart && !isNaN(parsedStart.getTime()))
      ? parsedStart.toISOString()
      : new Date(`${dateStr}T00:00`).toISOString();
    const parsedEnd = endTime.trim() && timeRegex.test(endTime.trim())
      ? new Date(`${endDateStr}T${endTime.trim()}`)
      : null;
    // Single-day event whose end time is at/before its start runs past
    // midnight — without this it was saved ending before it began.
    const finalEnd = (parsedEnd && parsedStart && !(multiDay && endDate))
      ? rollEndPastMidnight(parsedStart, parsedEnd)
      : parsedEnd;
    const endDateTime = (finalEnd && !isNaN(finalEnd.getTime()))
      ? finalEnd.toISOString()
      : (multiDay && endDate ? new Date(`${endDateStr}T00:00`).toISOString() : null);
    const data = {
      title: trimmedTitle,
      type,
      status,
      date: startDateTime,
      endDate: endDateTime,
      soundCheckTime: soundCheckTime.trim() || null,
      eventStartTime: eventStartTime.trim() || null,
      performanceStartTime: performanceStartTime.trim() || null,
      venue: venue.trim() || null,
      address: address.trim() || null,
      venueId: selectedVenueId || null,
      pay: pay ? parseAmount(pay) : null,
      notes: notes.trim() || null,
      // Always sent, like web: an empty list detaches every setlist. (A new
      // gig with none still gets its blank one created by the server.)
      setlistIds: selectedSetlistIds,
      ...(isAdmin && { isLocked }),
      // New tentative gig: announce it into the picked channels instead of
      // creating it as a normal confirmed SCHEDULED gig.
      ...(isNew && isTentative && { status: 'PENDING', channelIds: tentativeChannelIds }),
    };
    try {
      if (isNew) {
        const created = await api.createGig(workspaceId, data);
        setGig(created);
        populateForm(created);
        setEditing(false);
        navigation.setParams({ gigId: created.id });
      } else {
        const updated = await api.updateGig(gigId, data);
        setGig(updated);
        populateForm(updated);
        setEditing(false);
      }
      updateWidgetGigData();
    } catch (err) {
      Alert.alert('Error', err.message || 'Failed to save event');
    } finally {
      setSaving(false);
    }
    // Stale-closure trap: every state value referenced in the body must be in
    // this dep array, otherwise editing ONLY that field (without also touching
    // title/venue/etc.) saves the captured INITIAL value, not what the user
    // picked. v1.07.06 and earlier shipped without the time/multiDay/lock
    // fields here, which is why sound check / doors / stage time silently
    // failed to save when they were the only thing the user changed.
  }, [title, type, status, date, multiDay, endDate, startTime, endTime, soundCheckTime, eventStartTime, performanceStartTime, venue, address, selectedVenueId, pay, notes, selectedSetlistIds, isAdmin, isLocked, isNew, isTentative, tentativeChannelIds, workspaceId, gigId, navigation, populateForm]);

  // Back gesture / button while editing would silently drop the form.
  const { leave: leaveWithoutPrompt } = useDiscardChangesGuard(navigation, {
    active: editing,
    resetKey: gig,
    values: [title, type, status, date, multiDay, endDate, startTime, endTime, soundCheckTime, eventStartTime, performanceStartTime, venue, customVenue, address, selectedVenueId, pay, notes, selectedSetlistIds, isLocked, isTentative, tentativeChannelIds],
  });

  const handleCancel = useCallback(() => {
    if (isNew) {
      leaveWithoutPrompt(() => navigation.goBack());
    } else {
      populateForm(gig);
      setEditing(false);
    }
  }, [isNew, gig, navigation, populateForm, leaveWithoutPrompt]);

  const handleConfirmGig = useCallback(async () => {
    setConfirmRejectLoading(true);
    try {
      const updated = await api.confirmGig(gigId);
      setGig(updated);
      populateForm(updated);
      successNotification();
    } catch (err) {
      Alert.alert('Error', err.message || 'Failed to confirm gig');
    } finally {
      setConfirmRejectLoading(false);
    }
  }, [gigId, populateForm]);

  const handleRejectGig = useCallback(() => {
    Alert.alert('Reject Gig', 'This removes the tentative-gig posts from the channels it was announced to. This can’t be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Reject',
        style: 'destructive',
        onPress: async () => {
          setConfirmRejectLoading(true);
          try {
            const updated = await api.rejectGig(gigId);
            setGig(updated);
            populateForm(updated);
          } catch (err) {
            Alert.alert('Error', err.message || 'Failed to reject gig');
          } finally {
            setConfirmRejectLoading(false);
          }
        },
      },
    ]);
  }, [gigId, populateForm]);

  const handleDelete = useCallback(() => {
    Alert.alert('Delete Event', `Delete "${gig?.title}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await api.deleteGig(gigId);
            updateWidgetGigData();
            // Delete lives in the edit form — bypass the unsaved-changes
            // guard, or a dirty form asks "Discard changes?" about a gig
            // that no longer exists.
            leaveWithoutPrompt(() => navigation.goBack());
          } catch (err) {
            Alert.alert('Error', 'Failed to delete event');
          }
        },
      },
    ]);
  }, [gig, gigId, navigation, leaveWithoutPrompt]);

  const openMaps = useCallback(() => {
    const query = encodeURIComponent([gig?.venue, gig?.address].filter(Boolean).join(', '));
    const url = Platform.OS === 'ios'
      ? `maps:?q=${query}`
      : `geo:0,0?q=${query}`;
    Linking.openURL(url).catch(() => {
      Linking.openURL(`https://maps.google.com/maps?q=${query}`);
    });
  }, [gig]);

  const addToCalendar = useCallback(async () => {
    try {
      const { status } = await Calendar.requestCalendarPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert(
          'Permission Required',
          'Calendar access is needed to add events.',
          [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Open Settings', onPress: () => Linking.openSettings() },
          ]
        );
        return;
      }

      // Pick a writable calendar. On iOS, getDefaultCalendarAsync() returns
      // whatever the user has marked as default — which for many users is a
      // subscribed (read-only) calendar like Holidays, Birthdays, or a synced
      // Google calendar. Writing to those throws cryptically, and the user
      // reads "Failed to add event" as "BandChat is incompatible." So filter
      // for `allowsModifications` and fall back to the first writable
      // calendar if the default isn't usable.
      const writableCalendars = (await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT))
        .filter(c => c.allowsModifications && (c.accessLevel === 'owner' || !c.accessLevel));
      if (writableCalendars.length === 0) {
        Alert.alert(
          'No writable calendar',
          'BandChat couldn\'t find a calendar it can add events to. If you only have subscribed calendars (Google, Holidays, etc.), add a local calendar in your Calendar app first.'
        );
        return;
      }
      let calendarId;
      if (Platform.OS === 'ios') {
        let defaultCal = null;
        try { defaultCal = await Calendar.getDefaultCalendarAsync(); } catch { /* unavailable, fall through */ }
        const defaultIsWritable = defaultCal && writableCalendars.some(c => c.id === defaultCal.id);
        calendarId = defaultIsWritable ? defaultCal.id : writableCalendars[0].id;
      } else {
        calendarId = writableCalendars[0].id;
      }

      // Parse date + time (time is embedded in the datetime fields)
      const startDate = gig.date ? parseISO(gig.date) : new Date();
      const endDate = gig.endDate
        ? parseISO(gig.endDate)
        : new Date(startDate.getTime() + 2 * 60 * 60 * 1000); // +2 hours if no end

      const location = [gig.venue, gig.address].filter(Boolean).join(', ');

      const calendarTitle = workspaceName ? `(${workspaceName}) ${gig.title}` : gig.title;
      await Calendar.createEventAsync(calendarId, {
        title: calendarTitle,
        startDate,
        endDate,
        location: location || undefined,
        notes: gig.notes || undefined,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      });

      successNotification();
      toast.success(`"${gig.title}" added to your calendar`);
    } catch (err) {
      // Surface the real error — generic "Failed to add" was unactionable
      // for users reporting "it's like it's not compatible".
      Alert.alert('Couldn\'t add event', err?.message || 'Failed to add event to calendar.');
    }
  }, [gig, workspaceName]);

  const onDateChange = useCallback((event, selectedDate) => {
    setShowDatePicker(false);
    if (selectedDate) setDate(selectedDate);
  }, []);

  const onEndDateChange = useCallback((event, selectedDate) => {
    setShowEndDatePicker(false);
    if (selectedDate) setEndDate(selectedDate);
  }, []);

  const handleAddPhotos = useCallback(async () => {
    try {
      // Android's system photo picker (used by launchImageLibraryAsync on 13+)
      // needs no permission — gating on it blocked users who'd denied access.
      const { status } = Platform.OS === 'android'
        ? { status: 'granted' }
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert(
          'Permission Required',
          'Please allow access to your photo library to add photos.',
          [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Open Settings', onPress: () => Linking.openSettings() },
          ]
        );
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images', 'videos'],
        allowsMultipleSelection: true,
        quality: 0.8,
      });
      if (result.canceled || !result.assets?.length) return;

      setUploadingMedia(true);
      let failedCount = 0;
      for (const rawAsset of result.assets) {
        try {
          const asset = await prepareImageForUpload(rawAsset);
          const filename = asset.fileName || `media_${Date.now()}.jpg`;
          const mimeType = asset.mimeType || (asset.type === 'video' ? 'video/mp4' : 'image/jpeg');
          const uploaded = await api.uploadFile(asset.uri, filename, mimeType, workspaceId);
          const mediaType = asset.type === 'video' ? 'video' : 'image';
          await api.addGigMedia(gigId, {
            type: mediaType,
            url: uploaded.url,
            caption: filename,
          });
        } catch {
          // Per-item failure — keep going so one bad file in a multi-select
          // doesn't discard the ones that already succeeded.
          failedCount++;
        }
      }
      // Reload unconditionally: previously this only ran if the whole loop
      // completed without throwing, so assets that uploaded fine before a
      // later one failed never appeared until a manual refresh.
      const updatedMedia = await api.getGigMedia(gigId).catch(() => []);
      setGigMedia(updatedMedia);
      if (failedCount > 0) {
        Alert.alert('Some uploads failed', `${failedCount} of ${result.assets.length} file(s) couldn't be uploaded.`);
      } else {
        successNotification();
      }
    } catch (err) {
      Alert.alert('Error', err.message || 'Failed to upload media');
    } finally {
      setUploadingMedia(false);
    }
  }, [gigId, workspaceId]);

  const handleAddAudio = useCallback(async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['audio/*'],
        copyToCacheDirectory: true,
      });
      if (result.canceled) return;
      const file = result.assets[0];
      if (file.size > MAX_AUDIO_SIZE) {
        Alert.alert('Too Large', 'Audio file must be under 500MB');
        return;
      }
      setUploadingMedia(true);
      const uploaded = await api.uploadFile(file.uri, file.name, file.mimeType || 'audio/mpeg', workspaceId);
      await api.addGigMedia(gigId, { type: 'audio', url: uploaded.url, caption: file.name });
      const updatedMedia = await api.getGigMedia(gigId).catch(() => []);
      setGigMedia(updatedMedia);
      successNotification();
    } catch (err) {
      Alert.alert('Error', err.message || 'Failed to upload audio');
    } finally {
      setUploadingMedia(false);
    }
  }, [gigId, workspaceId]);

  const handleAddLink = useCallback(async () => {
    const url = linkUrl.trim();
    if (!url) return;
    try {
      let type = 'link';
      if (/youtube\.com|youtu\.be/i.test(url)) type = 'youtube';
      else if (/\.(jpg|jpeg|png|gif|webp)(\?|$)/i.test(url)) type = 'image';
      const newMedia = await api.addGigMedia(gigId, { type, url });
      setGigMedia(prev => [newMedia, ...prev]);
      setLinkUrl('');
      setShowAddLink(false);
      successNotification();
    } catch (err) {
      Alert.alert('Error', err.message || 'Failed to add link');
    }
  }, [gigId, linkUrl]);

  // Only the uploader or a workspace admin may remove an attachment — the
  // server enforces the same rule.
  const canDeleteMedia = useCallback(
    (item) => isAdmin || (!!user?.id && (item.uploadedById === user.id || item.uploadedBy?.id === user.id)),
    [isAdmin, user?.id]
  );

  const handleDeleteMedia = useCallback((item) => {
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
              setGigMedia(prev => prev.filter(m => m.id !== item.id));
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

  // Attachments can be removed from the gallery screen too, so refresh the
  // strip when coming back to this screen.
  useEffect(() => {
    if (!gigId) return undefined;
    let first = true;
    return navigation.addListener('focus', () => {
      if (first) { first = false; return; }
      api.getGigMedia(gigId).then(setGigMedia).catch(() => {});
    });
  }, [navigation, gigId]);

  const loadGig = useCallback(async () => {
    setLoadError(null);
    setLoading(true);
    try {
      const [data, mediaData] = await Promise.all([
        api.getGig(gigId),
        api.getGigMedia(gigId).catch(() => []),
      ]);
      setGig(data);
      setGigMedia(mediaData);
      populateForm(data);
    } catch (err) {
      setLoadError(err.message || 'Failed to load event');
    } finally {
      setLoading(false);
    }
  }, [gigId, populateForm]);

  if (loading) {
    return (
      <View style={[styles.container, { backgroundColor: colors.bgPrimary }, isTablet && styles.tabletContainer]}>
        <SkeletonList count={3} lines={3} />
      </View>
    );
  }

  if (loadError) {
    return (
      <View style={[styles.container, { backgroundColor: colors.bgPrimary }, isTablet && styles.tabletContainer]}>
        <ErrorState iconName="calendar-outline" title="Couldn't load event" message={loadError} onRetry={loadGig} />
      </View>
    );
  }

  if (editing) {
    return (
      <KeyboardAvoidingView
        style={[styles.container, { backgroundColor: colors.bgPrimary }, isTablet && styles.tabletContainer]}
        behavior="padding"
        keyboardVerticalOffset={headerHeight}
      >
        <ScrollView contentContainerStyle={[styles.formContent, { paddingBottom: insets.bottom + 40 }, isTablet && { maxWidth: contentMaxWidth, alignSelf: 'center', width: '100%' }]} keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}>
          <Text style={[styles.label, { color: colors.textSecondary }]}>Title *</Text>
          <TextInput
            style={[styles.input, { backgroundColor: colors.bgTertiary, color: colors.textPrimary, borderColor: fieldErrors.title ? '#ef4444' : colors.border }]}
            value={title}
            onChangeText={(text) => {
              setTitle(text);
              if (fieldErrors.title) setFieldErrors(prev => ({ ...prev, title: null }));
            }}
            onBlur={() => {
              if (!title.trim()) setFieldErrors(prev => ({ ...prev, title: 'Title is required' }));
            }}
            placeholder="Event title"
            placeholderTextColor={colors.textSecondary}
            accessibilityLabel="Event title"
          />
          {fieldErrors.title && <Text style={styles.fieldError}>{fieldErrors.title}</Text>}

          <Text style={[styles.label, { color: colors.textSecondary }]}>Type</Text>
          <PressableRow
            style={[styles.input, styles.pickerInput, { backgroundColor: colors.bgTertiary, borderColor: colors.border }]}
            onPress={() => setShowTypePicker(true)}
            accessibilityRole="button"
            accessibilityLabel={`Event type: ${type}`}
          >
            <View style={[styles.typeDot, { backgroundColor: TYPE_COLORS[type] }]} />
            <Text style={{ color: colors.textPrimary, fontSize: 15 }}>{type}</Text>
          </PressableRow>

          {!isNew && status === 'PENDING' && (
            <View style={[styles.pendingBox, { backgroundColor: colors.bgTertiary, borderColor: STATUS_COLORS.PENDING }]}>
              <Text maxFontSizeMultiplier={1.5} style={{ color: STATUS_COLORS.PENDING, fontWeight: '600', marginBottom: isAdmin ? 10 : 4 }}>
                🟡 Tentative — pending confirmation
              </Text>
              {isAdmin ? (
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <TouchableOpacity
                    disabled={confirmRejectLoading}
                    onPress={handleConfirmGig}
                    style={[styles.formButton, { backgroundColor: '#16a34a', flex: 1, opacity: confirmRejectLoading ? 0.6 : 1 }]}
                    accessibilityRole="button"
                    accessibilityLabel="Confirm gig"
                  >
                    <Text maxFontSizeMultiplier={1.5} style={styles.formButtonTextWhite}>Confirm Gig</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    disabled={confirmRejectLoading}
                    onPress={handleRejectGig}
                    style={[styles.formButton, { backgroundColor: '#dc2626', flex: 1, opacity: confirmRejectLoading ? 0.6 : 1 }]}
                    accessibilityRole="button"
                    accessibilityLabel="Reject gig"
                  >
                    <Text maxFontSizeMultiplier={1.5} style={styles.formButtonTextWhite}>Reject Gig</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <Text maxFontSizeMultiplier={1.5} style={{ color: colors.textSecondary, fontSize: 13 }}>An admin needs to confirm or reject this before it’s locked in.</Text>
              )}
            </View>
          )}

          {!isNew && status !== 'PENDING' && (
            <>
              <Text style={[styles.label, { color: colors.textSecondary }]}>Status</Text>
              <PressableRow
                style={[styles.input, styles.pickerInput, { backgroundColor: colors.bgTertiary, borderColor: colors.border }]}
                onPress={() => setShowStatusPicker(true)}
                accessibilityRole="button"
                accessibilityLabel={`Status: ${status}`}
              >
                <View style={[styles.typeDot, { backgroundColor: STATUS_COLORS[status] }]} />
                <Text style={{ color: colors.textPrimary, fontSize: 15 }}>{status}</Text>
              </PressableRow>
            </>
          )}

          {isNew && (
            <>
              <PressableRow
                style={styles.checkboxRow}
                onPress={() => setIsTentative(prev => !prev)}
                accessibilityRole="checkbox"
                accessibilityLabel="Tentative, announce to specific channels"
                accessibilityState={{ checked: isTentative }}
              >
                <View style={[styles.checkbox, { borderColor: colors.border }, isTentative && { backgroundColor: colors.primary, borderColor: colors.primary }]}>
                  {isTentative && <Text style={[styles.checkmark, { color: colors.primaryText }]}>{'✓'}</Text>}
                </View>
                <Text maxFontSizeMultiplier={1.5} style={[styles.checkboxLabel, { color: colors.textPrimary }]}>Tentative — not booked yet, announce to specific channels</Text>
              </PressableRow>
              {isTentative && (
                <View style={[styles.pendingBox, { backgroundColor: colors.bgTertiary, borderColor: colors.border }]}>
                  {tentativeChannels === null ? (
                    <Text maxFontSizeMultiplier={1.5} style={{ color: colors.textSecondary }}>Loading channels…</Text>
                  ) : tentativeChannels.length === 0 ? (
                    <Text maxFontSizeMultiplier={1.5} style={{ color: colors.textSecondary }}>No channels available.</Text>
                  ) : (
                    tentativeChannels.map(c => (
                      <PressableRow
                        key={c.id}
                        style={[styles.checkboxRow, { marginTop: 0, marginBottom: 8 }]}
                        onPress={() => setTentativeChannelIds(prev =>
                          prev.includes(c.id) ? prev.filter(id => id !== c.id) : [...prev, c.id]
                        )}
                        accessibilityRole="checkbox"
                        accessibilityLabel={`# ${c.name}`}
                        accessibilityState={{ checked: tentativeChannelIds.includes(c.id) }}
                      >
                        <View style={[styles.checkbox, { borderColor: colors.border }, tentativeChannelIds.includes(c.id) && { backgroundColor: colors.primary, borderColor: colors.primary }]}>
                          {tentativeChannelIds.includes(c.id) && <Text style={[styles.checkmark, { color: colors.primaryText }]}>{'✓'}</Text>}
                        </View>
                        <Text maxFontSizeMultiplier={1.5} style={[styles.checkboxLabel, { color: colors.textPrimary }]}># {c.name}</Text>
                      </PressableRow>
                    ))
                  )}
                </View>
              )}
            </>
          )}

          <Text style={[styles.label, { color: colors.textSecondary }]}>Date</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.dateShortcuts} contentContainerStyle={styles.dateShortcutsContent}>
            {[
              { label: 'Today', getDate: () => new Date() },
              { label: 'Tomorrow', getDate: () => { const d = new Date(); d.setDate(d.getDate() + 1); return d; } },
              { label: 'This Weekend', getDate: () => { const d = new Date(); const day = d.getDay(); d.setDate(d.getDate() + (day === 0 ? 0 : 6 - day)); return d; } },
              { label: 'Next Week', getDate: () => { const d = new Date(); d.setDate(d.getDate() + (8 - d.getDay())); return d; } },
            ].map(shortcut => (
              <PressableRow
                key={shortcut.label}
                style={[styles.dateChip, { backgroundColor: colors.bgTertiary, borderColor: colors.border }]}
                onPress={() => setDate(shortcut.getDate())}
                accessibilityRole="button"
                accessibilityLabel={`Set date to ${shortcut.label}`}
              >
                <Text style={[styles.dateChipText, { color: colors.textPrimary }]}>{shortcut.label}</Text>
              </PressableRow>
            ))}
          </ScrollView>
          <PressableRow
            style={[styles.input, styles.pickerInput, { backgroundColor: colors.bgTertiary, borderColor: colors.border }]}
            onPress={() => setShowDatePicker(true)}
            accessibilityRole="button"
            accessibilityLabel={`Date: ${format(date, 'EEEE, dd-MMM-yyyy')}`}
          >
            <Text style={{ color: colors.textPrimary, fontSize: 15 }}>
              {format(date, 'EEEE, dd-MMM-yyyy')}
            </Text>
          </PressableRow>

          {showDatePicker && (
            <DateTimePicker
              value={date}
              mode="date"
              display={Platform.OS === 'ios' ? 'inline' : 'default'}
              onChange={onDateChange}
              themeVariant={mode === 'dark' ? 'dark' : 'light'}
            />
          )}

          <PressableRow
            style={styles.multiDayToggle}
            onPress={() => {
              const next = !multiDay;
              setMultiDay(next);
              if (!next) setEndDate(null);
              else if (!endDate) {
                const tomorrow = new Date(date);
                tomorrow.setDate(tomorrow.getDate() + 1);
                setEndDate(tomorrow);
              }
            }}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: multiDay }}
            accessibilityLabel="Multi-day event"
          >
            <View style={[styles.checkbox, { borderColor: colors.border }, multiDay && { backgroundColor: colors.primary, borderColor: colors.primary }]}>
              {multiDay && <Ionicons name="checkmark" size={14} color={colors.primaryText} />}
            </View>
            <Text style={{ color: colors.textSecondary, fontSize: 14 }}>Multi-day event</Text>
          </PressableRow>

          {multiDay && (
            <>
              <Text style={[styles.label, { color: colors.textSecondary }]}>End Date</Text>
              <PressableRow
                style={[styles.input, styles.pickerInput, { backgroundColor: colors.bgTertiary, borderColor: colors.border }]}
                onPress={() => setShowEndDatePicker(true)}
                accessibilityRole="button"
                accessibilityLabel={`End date: ${endDate ? format(endDate, 'EEEE, dd-MMM-yyyy') : 'Not set'}`}
              >
                <Text style={{ color: colors.textPrimary, fontSize: 15 }}>
                  {endDate ? format(endDate, 'EEEE, dd-MMM-yyyy') : 'Select end date'}
                </Text>
              </PressableRow>

              {showEndDatePicker && (
                <DateTimePicker
                  value={endDate || new Date(date.getTime() + 86400000)}
                  mode="date"
                  minimumDate={date}
                  display={Platform.OS === 'ios' ? 'inline' : 'default'}
                  onChange={onEndDateChange}
                  themeVariant={mode === 'dark' ? 'dark' : 'light'}
                />
              )}
            </>
          )}

          <View style={styles.row}>
            <View style={styles.rowField}>
              <Text style={[styles.label, { color: colors.textSecondary }]}>Start Time</Text>
              <PressableRow
                style={[styles.input, { backgroundColor: colors.bgTertiary, borderColor: colors.border, justifyContent: 'center', flexDirection: 'row', alignItems: 'center' }]}
                onPress={() => toggleTimePicker('start')}
                onLongPress={startTime ? () => { setStartTime(''); selectionFeedback(); } : undefined}
                accessibilityRole="button"
                accessibilityLabel={`Start time: ${startTime || 'not set'}`}
                accessibilityActions={startTime ? CLEAR_TIME_A11Y_ACTIONS : undefined}
                onAccessibilityAction={(e) => { if (e.nativeEvent.actionName === 'clear') { setStartTime(''); selectionFeedback(); } }}
              >
                <Text style={{ color: startTime ? colors.textPrimary : colors.textSecondary, fontSize: 15, flex: 1 }}>
                  {startTime || 'Set time'}
                </Text>
                {startTime ? <ClearTimeButton size={16} color={colors.textSecondary} label={`Clear start time`} onClear={() => { setStartTime(''); selectionFeedback(); }} /> : null}
              </PressableRow>
              {showTimePicker === 'start' && (
                <DateTimePicker value={timeStringToDate(startTime)} mode="time" display={Platform.OS === 'ios' ? 'compact' : 'default'} themeVariant={mode === 'dark' ? 'dark' : 'light'} minuteInterval={5} onChange={handleTimeChange('start', setStartTime)} />
              )}
            </View>
            <View style={styles.rowField}>
              <Text style={[styles.label, { color: colors.textSecondary }]}>End Time</Text>
              <PressableRow
                style={[styles.input, { backgroundColor: colors.bgTertiary, borderColor: colors.border, justifyContent: 'center', flexDirection: 'row', alignItems: 'center' }]}
                onPress={() => toggleTimePicker('end')}
                onLongPress={endTime ? () => { setEndTime(''); selectionFeedback(); } : undefined}
                accessibilityRole="button"
                accessibilityLabel={`End time: ${endTime || 'not set'}`}
                accessibilityActions={endTime ? CLEAR_TIME_A11Y_ACTIONS : undefined}
                onAccessibilityAction={(e) => { if (e.nativeEvent.actionName === 'clear') { setEndTime(''); selectionFeedback(); } }}
              >
                <Text style={{ color: endTime ? colors.textPrimary : colors.textSecondary, fontSize: 15, flex: 1 }}>
                  {endTime || 'Set time'}
                </Text>
                {endTime ? <ClearTimeButton size={16} color={colors.textSecondary} label={`Clear end time`} onClear={() => { setEndTime(''); selectionFeedback(); }} /> : null}
              </PressableRow>
              {showTimePicker === 'end' && (
                <DateTimePicker value={timeStringToDate(endTime)} mode="time" display={Platform.OS === 'ios' ? 'compact' : 'default'} themeVariant={mode === 'dark' ? 'dark' : 'light'} minuteInterval={5} onChange={handleTimeChange('end', setEndTime)} />
              )}
            </View>
          </View>

          {/* Optional Gig Times (only for GIG type) */}
          {type === 'GIG' && (
            <View style={styles.row}>
              <View style={[styles.rowField, { flex: 1 }]}>
                <Text style={[styles.label, { color: colors.textSecondary, fontSize: 12 }]}>Sound Check</Text>
                <PressableRow
                  style={[styles.input, { backgroundColor: colors.bgTertiary, borderColor: colors.border, justifyContent: 'center', flexDirection: 'row', alignItems: 'center' }]}
                  onPress={() => toggleTimePicker('soundCheck')}
                  onLongPress={soundCheckTime ? () => { setSoundCheckTime(''); selectionFeedback(); } : undefined}
                  accessibilityRole="button"
                  accessibilityLabel={`Sound check: ${soundCheckTime || 'not set'}`}
                  accessibilityActions={soundCheckTime ? CLEAR_TIME_A11Y_ACTIONS : undefined}
                  onAccessibilityAction={(e) => { if (e.nativeEvent.actionName === 'clear') { setSoundCheckTime(''); selectionFeedback(); } }}
                >
                  <Text style={{ color: soundCheckTime ? colors.textPrimary : colors.textSecondary, fontSize: 14, flex: 1 }}>
                    {soundCheckTime || 'Set'}
                  </Text>
                  {soundCheckTime ? <ClearTimeButton size={14} color={colors.textSecondary} label={`Clear sound check`} onClear={() => { setSoundCheckTime(''); selectionFeedback(); }} /> : null}
                </PressableRow>
                {showTimePicker === 'soundCheck' && (
                  <DateTimePicker value={timeStringToDate(soundCheckTime)} mode="time" display={Platform.OS === 'ios' ? 'compact' : 'default'} themeVariant={mode === 'dark' ? 'dark' : 'light'} minuteInterval={5} onChange={handleTimeChange('soundCheck', setSoundCheckTime)} />
                )}
              </View>
              <View style={[styles.rowField, { flex: 1 }]}>
                <Text style={[styles.label, { color: colors.textSecondary, fontSize: 12 }]}>Doors</Text>
                <PressableRow
                  style={[styles.input, { backgroundColor: colors.bgTertiary, borderColor: colors.border, justifyContent: 'center', flexDirection: 'row', alignItems: 'center' }]}
                  onPress={() => toggleTimePicker('doors')}
                  onLongPress={eventStartTime ? () => { setEventStartTime(''); selectionFeedback(); } : undefined}
                  accessibilityRole="button"
                  accessibilityLabel={`Doors: ${eventStartTime || 'not set'}`}
                  accessibilityActions={eventStartTime ? CLEAR_TIME_A11Y_ACTIONS : undefined}
                  onAccessibilityAction={(e) => { if (e.nativeEvent.actionName === 'clear') { setEventStartTime(''); selectionFeedback(); } }}
                >
                  <Text style={{ color: eventStartTime ? colors.textPrimary : colors.textSecondary, fontSize: 14, flex: 1 }}>
                    {eventStartTime || 'Set'}
                  </Text>
                  {eventStartTime ? <ClearTimeButton size={14} color={colors.textSecondary} label={`Clear doors`} onClear={() => { setEventStartTime(''); selectionFeedback(); }} /> : null}
                </PressableRow>
                {showTimePicker === 'doors' && (
                  <DateTimePicker value={timeStringToDate(eventStartTime)} mode="time" display={Platform.OS === 'ios' ? 'compact' : 'default'} themeVariant={mode === 'dark' ? 'dark' : 'light'} minuteInterval={5} onChange={handleTimeChange('doors', setEventStartTime)} />
                )}
              </View>
              <View style={[styles.rowField, { flex: 1 }]}>
                <Text style={[styles.label, { color: colors.textSecondary, fontSize: 12 }]}>Stage</Text>
                <PressableRow
                  style={[styles.input, { backgroundColor: colors.bgTertiary, borderColor: colors.border, justifyContent: 'center', flexDirection: 'row', alignItems: 'center' }]}
                  onPress={() => toggleTimePicker('stage')}
                  onLongPress={performanceStartTime ? () => { setPerformanceStartTime(''); selectionFeedback(); } : undefined}
                  accessibilityRole="button"
                  accessibilityLabel={`Stage time: ${performanceStartTime || 'not set'}`}
                  accessibilityActions={performanceStartTime ? CLEAR_TIME_A11Y_ACTIONS : undefined}
                  onAccessibilityAction={(e) => { if (e.nativeEvent.actionName === 'clear') { setPerformanceStartTime(''); selectionFeedback(); } }}
                >
                  <Text style={{ color: performanceStartTime ? colors.textPrimary : colors.textSecondary, fontSize: 14, flex: 1 }}>
                    {performanceStartTime || 'Set'}
                  </Text>
                  {performanceStartTime ? <ClearTimeButton size={14} color={colors.textSecondary} label={`Clear stage time`} onClear={() => { setPerformanceStartTime(''); selectionFeedback(); }} /> : null}
                </PressableRow>
                {showTimePicker === 'stage' && (
                  <DateTimePicker value={timeStringToDate(performanceStartTime)} mode="time" display={Platform.OS === 'ios' ? 'compact' : 'default'} themeVariant={mode === 'dark' ? 'dark' : 'light'} minuteInterval={5} onChange={handleTimeChange('stage', setPerformanceStartTime)} />
                )}
              </View>
            </View>
          )}

          <Text style={[styles.label, { color: colors.textSecondary }]}>Venue</Text>
          {venuesList.length > 0 && !customVenue ? (
            <PressableRow
              style={[styles.input, styles.pickerInput, { backgroundColor: colors.bgTertiary, borderColor: colors.border }]}
              onPress={() => setShowVenuePicker(true)}
              accessibilityRole="button"
              accessibilityLabel={venue ? `Venue: ${venue}` : 'Select a venue'}
            >
              <Ionicons name="location-outline" size={16} color={venue ? colors.textPrimary : colors.textSecondary} />
              <Text style={{ color: venue ? colors.textPrimary : colors.textSecondary, fontSize: 15, flex: 1 }}>
                {venue || 'Select a venue...'}
              </Text>
              <Ionicons name="chevron-down" size={16} color={colors.textSecondary} />
            </PressableRow>
          ) : (
            <>
              <TextInput
                style={[styles.input, { backgroundColor: colors.bgTertiary, color: colors.textPrimary, borderColor: colors.border }]}
                value={venue}
                onChangeText={setVenue}
                placeholder="Venue name"
                placeholderTextColor={colors.textSecondary}
                accessibilityLabel="Venue name"
              />
              {venuesList.length > 0 && (
                <PressableRow
                  onPress={() => { setCustomVenue(false); setVenue(''); setAddress(''); setSelectedVenueId(null); }}
                  style={styles.switchVenueMode}
                  accessibilityRole="button"
                  accessibilityLabel="Choose from saved venues"
                >
                  <Ionicons name="list-outline" size={14} color={colors.primary} />
                  <Text style={[styles.switchVenueModeText, { color: colors.primary }]}>Choose from saved venues</Text>
                </PressableRow>
              )}
            </>
          )}

          <Text style={[styles.label, { color: colors.textSecondary }]}>Address</Text>
          <TextInput
            style={[styles.input, { backgroundColor: colors.bgTertiary, color: colors.textPrimary, borderColor: colors.border }]}
            value={address}
            onChangeText={setAddress}
            placeholder="Full address"
            placeholderTextColor={colors.textSecondary}
            accessibilityLabel="Address"
          />

          {(type === 'GIG') && (
            <>
              <Text style={[styles.label, { color: colors.textSecondary }]}>Pay</Text>
              <TextInput
                style={[styles.input, { backgroundColor: colors.bgTertiary, color: colors.textPrimary, borderColor: fieldErrors.pay ? '#ef4444' : colors.border }]}
                value={pay}
                onChangeText={(text) => {
                  setPay(text);
                  if (fieldErrors.pay) setFieldErrors(prev => ({ ...prev, pay: null }));
                }}
                onBlur={() => {
                  if (pay) {
                    const n = parseAmount(pay);
                    if (isNaN(n) || n < 0) setFieldErrors(prev => ({ ...prev, pay: 'Pay must be a valid number' }));
                  }
                }}
                placeholder="0"
                placeholderTextColor={colors.textSecondary}
                keyboardType="decimal-pad"
                accessibilityLabel="Pay amount"
              />
              {fieldErrors.pay && <Text style={styles.fieldError}>{fieldErrors.pay}</Text>}
            </>
          )}

          <Text style={[styles.label, { color: colors.textSecondary }]}>
            {selectedSetlistIds.length > 1 ? 'Setlists' : 'Setlist'}
          </Text>
          {selectedSetlistIds.map((id, index) => {
            const name = setlistsList.find(sl => sl.id === id)?.name
              || gig?.setlists?.find(gs => (gs.setlistId || gs.setlist?.id) === id)?.setlist?.name
              || 'Setlist';
            return (
              <View
                key={id}
                style={[styles.input, styles.setlistPickRow, { backgroundColor: colors.bgTertiary, borderColor: colors.border }]}
              >
                {selectedSetlistIds.length > 1 && (
                  <Text style={[styles.setlistPickNumber, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>{index + 1}</Text>
                )}
                <Text style={[styles.setlistPickName, { color: colors.textPrimary }]} numberOfLines={1} maxFontSizeMultiplier={1.5}>{name}</Text>
                <TouchableOpacity
                  onPress={() => { selectionFeedback(); setSelectedSetlistIds(prev => prev.filter(x => x !== id)); }}
                  style={styles.setlistPickRemove}
                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  accessibilityRole="button"
                  accessibilityLabel={`Remove setlist ${name}`}
                >
                  <Ionicons name="close-circle" size={20} color={colors.textSecondary} />
                </TouchableOpacity>
              </View>
            );
          })}
          {setlistsList.some(sl => !selectedSetlistIds.includes(sl.id)) ? (
            <PressableRow
              style={styles.setlistAddRow}
              onPress={() => setShowSetlistPicker(true)}
              accessibilityRole="button"
              accessibilityLabel={selectedSetlistIds.length > 0 ? 'Add another setlist' : 'Choose a setlist'}
            >
              <Ionicons name="add-circle-outline" size={20} color={colors.primary} />
              <Text style={[styles.setlistAddText, { color: colors.primary }]} maxFontSizeMultiplier={1.5}>
                {selectedSetlistIds.length > 0 ? 'Add another setlist' : 'Choose a setlist'}
              </Text>
            </PressableRow>
          ) : selectedSetlistIds.length === 0 ? (
            <Text style={[styles.setlistEmptyHint, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>
              {isNew && type === 'GIG'
                ? 'A blank setlist is created with the gig.'
                : 'No setlists yet. Create one under Setlists.'}
            </Text>
          ) : null}
          {isNew && type === 'GIG' && selectedSetlistIds.length === 0 && setlistsList.length > 0 && (
            <Text style={[styles.setlistEmptyHint, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>
              Leave empty and a blank setlist is created with the gig.
            </Text>
          )}

          <Text style={[styles.label, { color: colors.textSecondary }]}>Notes</Text>
          <TextInput
            style={[styles.input, styles.textArea, { backgroundColor: colors.bgTertiary, color: colors.textPrimary, borderColor: colors.border }]}
            value={notes}
            onChangeText={setNotes}
            placeholder="Notes..."
            placeholderTextColor={colors.textSecondary}
            multiline
            textAlignVertical="top"
            accessibilityLabel="Notes"
          />

          {isAdmin && (
            <PressableRow
              style={styles.checkboxRow}
              onPress={() => setIsLocked(prev => !prev)}
              accessibilityRole="button"
              accessibilityLabel={`Lock event, ${isLocked ? 'checked' : 'unchecked'}`}
            >
              <View style={[styles.checkbox, { borderColor: colors.border }, isLocked && { backgroundColor: colors.primary, borderColor: colors.primary }]}>
                {isLocked && <Text style={[styles.checkmark, { color: colors.primaryText }]}>{'\u2713'}</Text>}
              </View>
              <Text style={[styles.checkboxLabel, { color: colors.textPrimary }]}>Lock event (prevents member edits)</Text>
            </PressableRow>
          )}

          <View style={styles.formActions}>
            <PressableRow
              style={[styles.formButton, { backgroundColor: colors.bgTertiary }]}
              onPress={handleCancel}
              disabled={saving}
              accessibilityRole="button"
              accessibilityLabel="Cancel"
            >
              <Text style={[styles.formButtonText, { color: colors.textPrimary }]}>Cancel</Text>
            </PressableRow>
            <PressableRow
              style={[styles.formButton, { backgroundColor: colors.primary }]}
              onPress={handleSave}
              disabled={saving || !title.trim()}
              accessibilityRole="button"
              accessibilityLabel={isNew ? 'Create event' : 'Save event'}
            >
              {saving ? (
                <ActivityIndicator color={colors.primaryText} size="small" />
              ) : (
                <Text style={[styles.formButtonTextWhite, { color: colors.primaryText }]}>{isNew ? 'Create' : 'Save'}</Text>
              )}
            </PressableRow>
          </View>

          {!isNew && (
            <PressableRow style={styles.deleteButton} onPress={handleDelete} accessibilityRole="button" accessibilityLabel="Delete event">
              <Text style={styles.deleteButtonText}>Delete Event</Text>
            </PressableRow>
          )}
        </ScrollView>

        {/* Type Picker */}
        <Modal visible={showTypePicker} transparent animationType="fade" statusBarTranslucent onRequestClose={() => setShowTypePicker(false)}>
          <TouchableOpacity style={styles.pickerOverlay} activeOpacity={1} onPress={() => setShowTypePicker(false)} accessible={false} accessibilityRole="button" accessibilityLabel="Close type picker">
            <View style={[styles.pickerModal, { backgroundColor: colors.modalBg, paddingBottom: Math.max(insets.bottom, 20) + 20 }]} accessibilityViewIsModal onAccessibilityEscape={() => setShowTypePicker(false)}>
              <Text style={[styles.pickerModalTitle, { color: colors.textPrimary }]} accessibilityRole="header">Event Type</Text>
              {GIG_TYPES.map(t => (
                <PressableRow
                  key={t}
                  style={[styles.pickerOption, type === t && { backgroundColor: colors.bgTertiary }]}
                  onPress={() => { setType(t); setShowTypePicker(false); }}
                  accessibilityRole="button"
                  accessibilityLabel={`${t}${type === t ? ', selected' : ''}`}
                >
                  <View style={[styles.typeDot, { backgroundColor: TYPE_COLORS[t] }]} />
                  <Text style={[styles.pickerOptionText, { color: colors.textPrimary }]}>{t}</Text>
                  {type === t && <Text style={{ color: colors.primary, marginLeft: 'auto' }}>{'\u2713'}</Text>}
                </PressableRow>
              ))}
            </View>
          </TouchableOpacity>
        </Modal>

        {/* Status Picker */}
        <Modal visible={showStatusPicker} transparent animationType="fade" statusBarTranslucent onRequestClose={() => setShowStatusPicker(false)}>
          <TouchableOpacity style={styles.pickerOverlay} activeOpacity={1} onPress={() => setShowStatusPicker(false)} accessible={false} accessibilityRole="button" accessibilityLabel="Close status picker">
            <View style={[styles.pickerModal, { backgroundColor: colors.modalBg, paddingBottom: Math.max(insets.bottom, 20) + 20 }]} accessibilityViewIsModal onAccessibilityEscape={() => setShowStatusPicker(false)}>
              <Text style={[styles.pickerModalTitle, { color: colors.textPrimary }]} accessibilityRole="header">Status</Text>
              {GIG_STATUSES.map(s => (
                <PressableRow
                  key={s}
                  style={[styles.pickerOption, status === s && { backgroundColor: colors.bgTertiary }]}
                  onPress={() => { setStatus(s); setShowStatusPicker(false); }}
                  accessibilityRole="button"
                  accessibilityLabel={`${s}${status === s ? ', selected' : ''}`}
                >
                  <View style={[styles.typeDot, { backgroundColor: STATUS_COLORS[s] }]} />
                  <Text style={[styles.pickerOptionText, { color: colors.textPrimary }]}>{s}</Text>
                  {status === s && <Text style={{ color: colors.primary, marginLeft: 'auto' }}>{'\u2713'}</Text>}
                </PressableRow>
              ))}
            </View>
          </TouchableOpacity>
        </Modal>

        {/* Venue Picker */}
        <ActionSheet
          visible={showVenuePicker}
          title="Select Venue"
          actions={[
            ...venuesList.map(v => ({
              label: v.name + (v.city ? ` - ${v.city}` : ''),
              onPress: () => {
                setSelectedVenueId(v.id);
                setVenue(v.name);
                setAddress(v.address || '');
                setCustomVenue(false);
                setShowVenuePicker(false);
              },
            })),
            {
              label: 'Custom (type manually)',
              onPress: () => {
                setSelectedVenueId(null);
                setCustomVenue(true);
                setVenue('');
                setAddress('');
                setShowVenuePicker(false);
              },
            },
          ]}
          onClose={() => setShowVenuePicker(false)}
        />

        {/* Setlist Picker */}
        <ActionSheet
          visible={showSetlistPicker}
          title="Choose Setlist"
          actions={setlistsList
            .filter(sl => !selectedSetlistIds.includes(sl.id))
            .map(sl => ({
              label: sl.name,
              onPress: () => {
                setSelectedSetlistIds(prev => (prev.includes(sl.id) ? prev : [...prev, sl.id]));
                setShowSetlistPicker(false);
              },
            }))}
          onClose={() => setShowSetlistPicker(false)}
        />
      </KeyboardAvoidingView>
    );
  }

  // View mode
  if (!gig) return null;

  const typeColor = TYPE_COLORS[gig.type] || TYPE_COLORS.OTHER;
  const statusColor = STATUS_COLORS[gig.status] || STATUS_COLORS.SCHEDULED;
  const setlistItems = gig.setlists || [];

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: colors.bgPrimary }]}
      behavior="padding"
      keyboardVerticalOffset={headerHeight}
    >
    <ScrollView
      ref={viewScrollRef}
      style={[styles.container, { backgroundColor: colors.bgPrimary }]}
      contentContainerStyle={[styles.viewContent, { paddingBottom: insets.bottom + 16 }, isTablet && { maxWidth: contentMaxWidth, alignSelf: 'center', width: '100%' }]}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
      onScroll={(e) => {
        const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
        nearBottomRef.current = (contentSize.height - contentOffset.y - layoutMeasurement.height) < 120;
      }}
      scrollEventThrottle={100}
    >
      {/* Type + Status + Lock badges — badgeColors() handles dark/light contrast */}
      {(() => {
        const typeBc = badgeColors(typeColor, mode);
        const statusBc = badgeColors(statusColor, mode);
        const lockBc = badgeColors('#64748b', mode);
        return (
          <View style={styles.viewBadgeRow}>
            <View style={[styles.typeBadge, { backgroundColor: typeBc.bg }]}>
              <Text style={[styles.typeBadgeText, { color: typeBc.fg }]}>{gig?.type}</Text>
            </View>
            {gig?.status && gig.status !== 'SCHEDULED' && (
              <View style={[styles.typeBadge, { backgroundColor: statusBc.bg }]}>
                <Text style={[styles.typeBadgeText, { color: statusBc.fg }]}>{gig.status}</Text>
              </View>
            )}
            {gig?.isLocked && (
              <View style={[styles.typeBadge, { backgroundColor: lockBc.bg }]}>
                <Text style={[styles.typeBadgeText, { color: lockBc.fg }]}><Ionicons name="lock-closed" size={12} color={lockBc.fg} /> Locked</Text>
              </View>
            )}
          </View>
        );
      })()}

      {/* Date + Time */}
      <View style={styles.viewSection}>
        <Text style={[styles.viewLabel, { color: colors.textSecondary }]}>Date & Time</Text>
        <Text style={[styles.viewValue, { color: colors.textPrimary }]}>
          {gig?.date ? (() => {
            try {
              const s = parseISO(gig.date);
              const e = gig.endDate ? parseISO(gig.endDate) : null;
              const isMulti = e && isMultiDay(s, e);
              if (isMulti) {
                return `${format(s, 'dd-MMM-yyyy')} \u2013 ${format(e, 'dd-MMM-yyyy')}`;
              }
              const dateStr = format(s, 'EEEE, dd-MMM-yyyy');
              const t = format(s, 'HH:mm');
              if (t !== '00:00') {
                const endTime = e ? format(e, 'HH:mm') : null;
                return `${dateStr} · ${t}${endTime ? ` \u2013 ${endTime}` : ''}`;
              }
              return dateStr;
            } catch {
              return 'No date';
            }
          })() : 'No date'}
        </Text>
        {/* Show optional gig times if any are set */}
        {(gig?.soundCheckTime || gig?.eventStartTime || gig?.performanceStartTime) && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 8 }}>
            {gig.soundCheckTime && (
              <View style={{ flexShrink: 1 }}>
                <Text style={{ fontSize: 11, color: colors.textSecondary }} maxFontSizeMultiplier={1.5}>Sound Check</Text>
                <Text style={{ fontSize: 14, color: colors.textPrimary }} maxFontSizeMultiplier={1.5}>{gig.soundCheckTime}</Text>
              </View>
            )}
            {gig.eventStartTime && (
              <View style={{ flexShrink: 1 }}>
                <Text style={{ fontSize: 11, color: colors.textSecondary }} maxFontSizeMultiplier={1.5}>Doors</Text>
                <Text style={{ fontSize: 14, color: colors.textPrimary }} maxFontSizeMultiplier={1.5}>{gig.eventStartTime}</Text>
              </View>
            )}
            {gig.performanceStartTime && (
              <View style={{ flexShrink: 1 }}>
                <Text style={{ fontSize: 11, color: colors.textSecondary }} maxFontSizeMultiplier={1.5}>Stage</Text>
                <Text style={{ fontSize: 14, color: colors.textPrimary }} maxFontSizeMultiplier={1.5}>{gig.performanceStartTime}</Text>
              </View>
            )}
          </View>
        )}
      </View>

      {/* Venue */}
      {(gig?.venue || gig?.address) && (
        <PressableRow style={styles.viewSection} onPress={openMaps} accessibilityRole="button" accessibilityLabel="Open venue in maps">
          <Text style={[styles.viewLabel, { color: colors.textSecondary }]}>Venue</Text>
          {gig.venue && <Text style={[styles.viewValue, { color: colors.textPrimary }]}>{gig.venue}</Text>}
          {gig.address && <Text style={[styles.viewValueSecondary, { color: colors.primary }]}>{gig.address} {'\u2197'}</Text>}
        </PressableRow>
      )}

      {/* Pay */}
      {Number(gig?.pay) > 0 ? (
        <View style={styles.viewSection}>
          <Text style={[styles.viewLabel, { color: colors.textSecondary }]}>Pay</Text>
          <Text style={styles.payValue}>{currencySymbol}{Number(gig.pay).toLocaleString()}</Text>
        </View>
      ) : null}

      {/* Setlists */}
      {setlistItems.length > 0 && (
        <View style={styles.viewSection}>
          <Text style={[styles.viewLabel, { color: colors.textSecondary }]}>Setlists</Text>
          {setlistItems.map(gs => (
            <PressableRow
              key={gs.id}
              style={[styles.setlistLink, { backgroundColor: colors.bgSecondary }]}
              onPress={() => {
                if (gs.setlist?.id) {
                  navigation.navigate('SetlistDetail', { setlistId: gs.setlist.id, workspaceId });
                }
              }}
              accessibilityRole="button"
              accessibilityLabel={`View setlist: ${gs.setlist?.name || 'Untitled Setlist'}`}
            >
              <Text style={[styles.setlistLinkText, { color: colors.primary }]}>
                {gs.setlist?.name || 'Untitled Setlist'}
              </Text>
            </PressableRow>
          ))}
        </View>
      )}

      {/* Attendees */}
      {gig?.attendees?.length > 0 && (
        <View style={styles.viewSection}>
          <Text style={[styles.viewLabel, { color: colors.textSecondary }]}>Attendees</Text>
          {gig.attendees.map(a => {
            const statusColor = ATTENDEE_COLORS[a.status] || '#6b7280';
            const statusLabel = ATTENDEE_LABELS[a.status] || a.status;
            return (
              <View key={a.id || a.bandMember?.id} style={[styles.attendeeRow, { backgroundColor: colors.bgSecondary }]}>
                <View style={[styles.attendeeAvatar, { backgroundColor: statusColor + '30' }]}>
                  <Text style={[styles.attendeeInitial, { color: statusColor }]}>
                    {(a.bandMember?.name || '?')[0].toUpperCase()}
                  </Text>
                </View>
                <Text style={[styles.attendeeName, { color: colors.textPrimary }]} numberOfLines={1}>
                  {a.bandMember?.name || 'Unknown'}
                </Text>
                {(() => {
                  const bc = badgeColors(statusColor, mode);
                  return (
                    <View style={[styles.attendeeStatusBadge, { backgroundColor: bc.bg }]}>
                      <Text style={[styles.attendeeStatusText, { color: bc.fg }]}>{statusLabel}</Text>
                    </View>
                  );
                })()}
              </View>
            );
          })}
        </View>
      )}

      {/* Travel & Buffer Time */}
      {gig && !editing && (
        <View style={styles.viewSection}>
          <Text style={[styles.viewLabel, { color: colors.textSecondary }]}>Travel & Buffer Time</Text>
          <Text style={[styles.viewSubLabel, { color: colors.textSecondary }]}>
            Add buffer time to mark yourself as unavailable in other bands
          </Text>
          <View style={{ flexDirection: 'row', gap: 12, marginTop: 8 }}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>Before</Text>
              <View style={[styles.pickerContainer, { backgroundColor: colors.bgTertiary, borderColor: colors.border }]} accessibilityRole="radiogroup" accessibilityLabel="Buffer time before event">
                {[0, 15, 30, 45, 60, 90, 120].map(m => {
                  const selected = (gig.myPaddingBefore || 0) === m;
                  return (
                    <Pressable
                      key={m}
                      style={({ pressed }) => [
                        styles.paddingChip,
                        selected && { backgroundColor: colors.primary },
                        pressed && Platform.OS === 'ios' && { opacity: 0.7 },
                      ]}
                      android_ripple={{ color: 'rgba(128,128,128,0.2)' }}
                      onPress={() => {
                        selectionFeedback();
                        const prev = gig.myPaddingBefore || 0;
                        setGig(p => ({ ...p, myPaddingBefore: m }));
                        api.setMyAttendance(gigId, { paddingBefore: m }).catch(() => {
                          setGig(p => ({ ...p, myPaddingBefore: prev }));
                          errorNotification();
                        });
                      }}
                      accessibilityRole="radio"
                      accessibilityState={{ selected }}
                      accessibilityLabel={m === 0 ? 'No buffer before' : `${m} minutes before`}
                    >
                      <Text style={[styles.paddingChipText, { color: selected ? colors.primaryText : colors.textSecondary }]}>
                        {m === 0 ? 'None' : `${m}m`}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>After</Text>
              <View style={[styles.pickerContainer, { backgroundColor: colors.bgTertiary, borderColor: colors.border }]} accessibilityRole="radiogroup" accessibilityLabel="Buffer time after event">
                {[0, 15, 30, 45, 60, 90, 120].map(m => {
                  const selected = (gig.myPaddingAfter || 0) === m;
                  return (
                    <Pressable
                      key={m}
                      style={({ pressed }) => [
                        styles.paddingChip,
                        selected && { backgroundColor: colors.primary },
                        pressed && Platform.OS === 'ios' && { opacity: 0.7 },
                      ]}
                      android_ripple={{ color: 'rgba(128,128,128,0.2)' }}
                      onPress={() => {
                        selectionFeedback();
                        const prev = gig.myPaddingAfter || 0;
                        setGig(p => ({ ...p, myPaddingAfter: m }));
                        api.setMyAttendance(gigId, { paddingAfter: m }).catch(() => {
                          setGig(p => ({ ...p, myPaddingAfter: prev }));
                          errorNotification();
                        });
                      }}
                      accessibilityRole="radio"
                      accessibilityState={{ selected }}
                      accessibilityLabel={m === 0 ? 'No buffer after' : `${m} minutes after`}
                    >
                      <Text style={[styles.paddingChipText, { color: selected ? colors.primaryText : colors.textSecondary }]}>
                        {m === 0 ? 'None' : `${m}m`}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </View>
        </View>
      )}

      {/* Notes */}
      {gig?.notes ? (
        <View style={styles.viewSection}>
          <Text style={[styles.viewLabel, { color: colors.textSecondary }]}>Notes</Text>
          <Text style={[styles.viewValue, { color: colors.textPrimary }]}>{gig.notes}</Text>
        </View>
      ) : null}

      {/* Attachments */}
      <View style={styles.viewSection}>
        <View style={styles.mediaSectionHeader}>
          <Text style={[styles.viewLabel, { color: colors.textSecondary }]}>Attachments</Text>
          {gigMedia.length > 6 && (
            <Pressable
              onPress={() => navigation.navigate('GigGallery', { gigId, gigTitle: gig?.title, isAdmin })}
              android_ripple={{ color: 'rgba(128,128,128,0.2)' }}
              style={({ pressed }) => [pressed && Platform.OS === 'ios' && { opacity: 0.7 }]}
              accessibilityRole="button"
              accessibilityLabel="View all photos and videos"
            >
              <Text style={{ color: colors.primary, fontSize: 14, fontWeight: '600' }}>View All {'\u2192'}</Text>
            </Pressable>
          )}
        </View>
        {gigMedia.length > 0 ? (
          <FlatList
            horizontal
            data={gigMedia.slice(0, 6)}
            keyExtractor={(item) => item.id}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.mediaStrip}
            renderItem={({ item }) => (
              <PressableRow
                style={[styles.mediaThumbnail, { backgroundColor: colors.bgTertiary }]}
                onPress={() => {
                  if (item.type === 'image') {
                    navigation.navigate('GigGallery', { gigId, gigTitle: gig?.title, isAdmin });
                  } else if (item.url && isSafeUrl(item.url)) {
                    // video/audio/youtube/link — open externally, same
                    // fallback GigGalleryScreen uses. Previously only image
                    // taps did anything here; everything else silently
                    // swallowed the tap.
                    Linking.openURL(item.url).catch(() => {});
                  }
                }}
                onLongPress={canDeleteMedia(item) ? () => handleDeleteMedia(item) : undefined}
                accessibilityRole="button"
                accessibilityHint={canDeleteMedia(item) ? 'Long press to remove' : undefined}
                accessibilityLabel={
                  item.type === 'video' ? 'Video, opens in player'
                    : item.type === 'audio' ? 'Audio, opens in player'
                    : item.type === 'image' ? 'Photo thumbnail'
                    : 'Link, opens in browser'
                }
              >
                {item.type === 'image' ? (
                  <Image source={{ uri: item.url }} style={styles.mediaThumbnailImage} contentFit="cover" accessible={false} />
                ) : item.type === 'video' ? (
                  <View style={[styles.mediaThumbnailImage, { justifyContent: 'center', alignItems: 'center', backgroundColor: colors.bgTertiary }]}>
                    <View style={styles.videoOverlay}>
                      <Text style={styles.videoOverlayIcon}>{'\u25B6'}</Text>
                    </View>
                  </View>
                ) : item.type === 'audio' ? (
                  <View style={[styles.mediaThumbnailImage, { justifyContent: 'center', alignItems: 'center', backgroundColor: colors.bgTertiary }]}>
                    <Ionicons name="musical-notes-outline" size={22} color={colors.primary} />
                  </View>
                ) : (
                  <View style={[styles.mediaThumbnailImage, { justifyContent: 'center', alignItems: 'center', backgroundColor: colors.bgTertiary }]}>
                    <Ionicons name="link-outline" size={20} color={colors.textSecondary} />
                  </View>
                )}
              </PressableRow>
            )}
          />
        ) : null}
        {gigMedia.slice(0, 6).some(canDeleteMedia) ? (
          <Text maxFontSizeMultiplier={1.5} style={[styles.mediaHint, { color: colors.textMuted || colors.textSecondary }]}>
            Touch and hold an attachment to remove it.
          </Text>
        ) : null}
        <PressableRow
          style={[styles.addPhotosButton, { backgroundColor: colors.bgSecondary, borderColor: colors.border }]}
          onPress={handleAddPhotos}
          disabled={uploadingMedia}
          accessibilityRole="button"
          accessibilityLabel="Add photos or videos"
        >
          {uploadingMedia ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : (
            <Text style={[styles.addPhotosText, { color: colors.primary }]}>+ Add Photos</Text>
          )}
        </PressableRow>
        <PressableRow
          style={[styles.addPhotosButton, { backgroundColor: colors.bgSecondary, borderColor: colors.border, marginTop: 8 }]}
          onPress={handleAddAudio}
          disabled={uploadingMedia}
          accessibilityRole="button"
          accessibilityLabel="Add audio recording"
        >
          {uploadingMedia ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : (
            <Text style={[styles.addPhotosText, { color: colors.primary }]}>+ Add Audio</Text>
          )}
        </PressableRow>
        <PressableRow
          style={[styles.addPhotosButton, { backgroundColor: colors.bgSecondary, borderColor: colors.border, marginTop: 8 }]}
          onPress={() => setShowAddLink(!showAddLink)}
          accessibilityRole="button"
          accessibilityLabel="Add YouTube link or URL"
        >
          <Text style={[styles.addPhotosText, { color: colors.primary }]}>+ Add Link / YouTube</Text>
        </PressableRow>
        {showAddLink && (
          <View style={[styles.addLinkRow, { borderColor: colors.border }]}>
            <TextInput
              style={[styles.addLinkInput, { backgroundColor: colors.bgTertiary, color: colors.textPrimary, borderColor: colors.border }]}
              value={linkUrl}
              onChangeText={setLinkUrl}
              placeholder="Paste YouTube or any URL..."
              placeholderTextColor={colors.textSecondary}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              returnKeyType="done"
              onSubmitEditing={handleAddLink}
              autoFocus
            />
            <PressableRow
              style={[styles.addLinkButton, { backgroundColor: linkUrl.trim() ? '#16a34a' : colors.bgTertiary }]}
              onPress={handleAddLink}
              disabled={!linkUrl.trim()}
            >
              <Text style={{ color: '#fff', fontWeight: '600', fontSize: 14 }}>Add</Text>
            </PressableRow>
          </View>
        )}
      </View>

      {/* Comments */}
      <View style={styles.viewSection}>
        <Text style={[styles.viewLabel, { color: colors.textSecondary }]}>Comments</Text>

        {commentsLoading && comments.length === 0 ? (
          <ActivityIndicator size="small" color={colors.primary} style={{ marginVertical: 8 }} />
        ) : null}

        {!commentsLoading && commentsError ? (
          <View style={{ paddingVertical: 8, marginBottom: 8 }}>
            <Text style={{ color: colors.error, fontSize: 14, marginBottom: 8 }}>
              {commentsError}
            </Text>
            <PressableRow
              onPress={reloadComments}
              style={{ alignSelf: 'flex-start', paddingHorizontal: 16, paddingVertical: 10, minHeight: MIN_TOUCH_TARGET, justifyContent: 'center', borderRadius: 8, backgroundColor: colors.bgTertiary }}
              accessibilityRole="button"
              accessibilityLabel="Retry loading comments"
            >
              <Text style={{ color: colors.primary, fontWeight: '600' }}>Retry</Text>
            </PressableRow>
          </View>
        ) : null}

        {!commentsLoading && !commentsError && comments.length === 0 ? (
          <View style={{ alignItems: 'center', paddingVertical: 20, marginBottom: 8 }}>
            <Ionicons name="chatbubble-outline" size={32} color={colors.textSecondary} style={{ marginBottom: 8, opacity: 0.6 }} />
            <Text style={{ color: colors.textSecondary, fontSize: 14, textAlign: 'center' }}>
              No comments yet.{'\n'}Be the first to comment on this event.
            </Text>
          </View>
        ) : null}

        {comments.map(c => {
          const isEditingThis = editingCommentId === c.id;
          return (
            <CommentItem
              key={c.id}
              comment={c}
              isOwn={c.createdById === user?.id}
              canDelete={c.createdById === user?.id || isAdmin}
              isEditing={isEditingThis}
              editingContent={isEditingThis ? editingCommentContent : undefined}
              submitting={isEditingThis && commentSubmitting}
              colors={colors}
              onStartEdit={handleStartEditComment}
              onChangeEditingContent={setEditingCommentContent}
              onSaveEdit={handleSaveEditComment}
              onCancelEdit={handleCancelEditComment}
              onDelete={handleDeleteComment}
              onLongPress={handleLongPressComment}
            />
          );
        })}

        {/* Add new comment */}
        <View style={[styles.commentComposer, { backgroundColor: colors.bgSecondary, borderColor: colors.border }]}>
          <TextInput
            style={[styles.commentInput, { backgroundColor: colors.bgTertiary, color: colors.textPrimary, borderColor: colors.border }]}
            value={newComment}
            onChangeText={setNewComment}
            onFocus={() => {
              setTimeout(() => viewScrollRef.current?.scrollToEnd({ animated: true }), 150);
            }}
            onContentSizeChange={() => {
              if (nearBottomRef.current) {
                viewScrollRef.current?.scrollToEnd({ animated: false });
              }
            }}
            underlineColorAndroid="transparent"
            multiline
            maxLength={2000}
            placeholder="Add a comment..."
            placeholderTextColor={colors.textSecondary}
            accessibilityLabel="New comment"
          />
          <PressableRow
            style={[
              styles.commentPostBtn,
              { backgroundColor: newComment.trim() && !commentSubmitting ? colors.primary : colors.bgTertiary },
            ]}
            onPress={handleAddComment}
            disabled={!newComment.trim() || commentSubmitting}
            accessibilityRole="button"
            accessibilityLabel="Post comment"
            accessibilityState={{ busy: commentSubmitting, disabled: !newComment.trim() || commentSubmitting }}
          >
            {commentSubmitting ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <Text style={[styles.commentBtnText, { color: newComment.trim() ? '#fff' : colors.textSecondary }]}>Post</Text>
            )}
          </PressableRow>
        </View>
      </View>

      {/* Add to Calendar */}
      <PressableRow
        style={[styles.calendarButton, { backgroundColor: colors.bgSecondary, borderColor: colors.border }]}
        onPress={addToCalendar}
        accessibilityRole="button"
        accessibilityLabel="Add to calendar"
      >
        <Text style={[styles.calendarButtonText, { color: colors.primary }]}>Add to Calendar</Text>
      </PressableRow>

      {/* Mark Complete */}
      {gig?.status === 'SCHEDULED' && (
        <PressableRow
          style={[styles.completeButton, { backgroundColor: '#22c55e' }]}
          accessibilityRole="button"
          accessibilityLabel="Mark event as complete"
          onPress={() => {
            Alert.alert('Mark Complete', `Mark "${gig.title}" as completed?`, [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Complete',
                onPress: async () => {
                  try {
                    const updated = await api.completeGig(gig.id);
                    successNotification();
                    setGig(updated);
                    populateForm(updated);
                  } catch (err) {
                    Alert.alert('Error', 'Failed to mark event as complete');
                  }
                },
              },
            ]);
          }}
        >
          <Text style={styles.completeButtonText}>{'\u2713'} Mark Complete</Text>
        </PressableRow>
      )}
    </ScrollView>
    <ActionSheet
      visible={actionSheetCommentId !== null}
      title="Comment"
      actions={actionSheetActions}
      onClose={() => setActionSheetCommentId(null)}
    />
    </KeyboardAvoidingView>
  );
}

const CLEAR_TIME_A11Y_ACTIONS = [{ name: 'clear', label: 'Clear time' }];

// The clear (x) inside a time field. It used to be a bare icon inside the
// field's single Pressable, so tapping it opened the picker and clearing
// needed an undiscoverable long-press. Its own Pressable takes the touch
// instead; hitSlop grows the target without changing the field's layout
// (the three gig-time columns are too narrow for a full-size button).
// VoiceOver reaches clearing through the field's "Clear time" custom action,
// since the field is a single accessible element.
function ClearTimeButton({ size, color, label, onClear }) {
  const vertical = Math.max(0, (MIN_TOUCH_TARGET - size) / 2);
  return (
    <Pressable
      onPress={onClear}
      hitSlop={{ top: vertical, bottom: vertical, left: 10, right: 14 }}
      style={({ pressed }) => (pressed ? { opacity: 0.5 } : null)}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Ionicons name="close-circle" size={size} color={color} />
    </Pressable>
  );
}

function formatCommentDate(iso) {
  try {
    const d = new Date(iso);
    if (differenceInHours(new Date(), d) < 24) {
      return formatDistanceToNow(d, { addSuffix: true });
    }
    return d.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

const CommentItem = memo(function CommentItem({
  comment,
  isOwn,
  canDelete,
  isEditing,
  editingContent,
  submitting,
  colors,
  onStartEdit,
  onChangeEditingContent,
  onSaveEdit,
  onCancelEdit,
  onDelete,
  onLongPress,
}) {
  const swipeableRef = useRef(null);
  const authorName = comment.createdBy?.displayName || comment.removedCreatorName || 'Unknown';
  const edited = comment.updatedAt && comment.updatedAt !== comment.createdAt;
  const dateLabel = formatCommentDate(comment.createdAt);
  const groupedLabel = `${isOwn ? 'Your comment' : `Comment by ${authorName}`}, ${dateLabel}${edited ? ', edited' : ''}: ${comment.content}`;

  const header = (
    <View style={styles.commentHeader}>
      <View
        style={[styles.commentAvatar, { backgroundColor: colors.bgTertiary }]}
        importantForAccessibility="no"
        accessibilityElementsHidden
      >
        {comment.createdBy?.avatarUrl ? (
          <Image source={{ uri: comment.createdBy.avatarUrl }} style={styles.commentAvatarImg} contentFit="cover" />
        ) : (
          <Text style={[styles.commentAvatarText, { color: colors.textSecondary }]}>
            {authorName.charAt(0).toUpperCase()}
          </Text>
        )}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text
          style={[styles.commentAuthor, { color: colors.textPrimary }]}
          numberOfLines={2}
          maxFontSizeMultiplier={1.8}
        >
          {authorName}
        </Text>
        <Text
          style={[styles.commentMeta, { color: colors.textSecondary }]}
          maxFontSizeMultiplier={1.6}
        >
          {dateLabel}{edited ? ' (edited)' : ''}
        </Text>
      </View>
    </View>
  );

  // Editing takes full width and disables swipe / long-press interactions.
  if (isEditing) {
    return (
      <View style={[styles.commentItem, { backgroundColor: colors.bgSecondary, borderColor: colors.border }]}>
        <View>
          {header}
          <TextInput
            style={[styles.commentInput, { backgroundColor: colors.bgTertiary, color: colors.textPrimary, borderColor: colors.border }]}
            value={editingContent}
            onChangeText={onChangeEditingContent}
            underlineColorAndroid="transparent"
            multiline
            maxLength={2000}
            placeholder="Edit comment..."
            placeholderTextColor={colors.textSecondary}
            accessibilityLabel="Edit comment"
          />
          <View style={styles.commentActions}>
            <PressableRow
              style={[styles.commentBtn, { backgroundColor: colors.success }]}
              onPress={onSaveEdit}
              disabled={submitting || !editingContent?.trim()}
              accessibilityRole="button"
              accessibilityLabel="Save comment edit"
              accessibilityState={{ busy: !!submitting, disabled: submitting || !editingContent?.trim() }}
            >
              <Text style={styles.commentBtnText}>Save</Text>
            </PressableRow>
            <PressableRow
              style={[styles.commentBtn, { backgroundColor: colors.bgTertiary }]}
              onPress={onCancelEdit}
              accessibilityRole="button"
              accessibilityLabel="Cancel comment edit"
            >
              <Text style={[styles.commentBtnText, { color: colors.textPrimary }]}>Cancel</Text>
            </PressableRow>
          </View>
        </View>
      </View>
    );
  }

  const content = (
    <Pressable
      onLongPress={() => onLongPress?.(comment.id)}
      delayLongPress={350}
      style={[styles.commentItem, { backgroundColor: colors.bgSecondary, borderColor: colors.border }]}
      accessibilityRole="button"
      accessibilityLabel={groupedLabel}
      accessibilityHint="Long press for options"
    >
      <View>
        {header}
        <Text style={[styles.commentBody, { color: colors.textPrimary }]}>
          {comment.content}
        </Text>
      </View>
      {(isOwn || canDelete) && (
        <View style={styles.commentActions}>
          {isOwn && (
            <PressableRow
              onPress={() => onStartEdit(comment.id, comment.content)}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel="Edit comment"
              borderless
            >
              <Text style={[styles.commentLink, { color: colors.primary }]}>Edit</Text>
            </PressableRow>
          )}
          {canDelete && (
            <PressableRow
              onPress={() => onDelete(comment.id)}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel="Delete comment"
              borderless
            >
              <Text style={[styles.commentLink, { color: colors.error }]}>Delete</Text>
            </PressableRow>
          )}
        </View>
      )}
    </Pressable>
  );

  // Only own comments get swipe-to-delete. Non-own comments still get long-press actions.
  if (!isOwn) return content;

  return (
    <ReanimatedSwipeable
      ref={swipeableRef}
      renderRightActions={(_p, drag) => <CommentSwipeDelete drag={drag} />}
      rightThreshold={56}
      overshootRight={false}
      friction={2}
      onSwipeableOpen={(direction) => {
        if (direction === 'right') {
          swipeableRef.current?.close();
          onDelete?.(comment.id);
        }
      }}
    >
      {content}
    </ReanimatedSwipeable>
  );
});

function CommentSwipeDelete({ drag }) {
  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: interpolate(drag.value, [0, -80], [80, 0], Extrapolate.CLAMP) }],
    opacity: interpolate(drag.value, [0, -20, -60], [0, 0.4, 1], Extrapolate.CLAMP),
  }));
  return (
    <Reanimated.View style={[styles.commentSwipeDelete, animatedStyle]}>
      <Ionicons name="trash-outline" size={20} color="#fff" />
      <Text style={styles.commentSwipeDeleteText}>Delete</Text>
    </Reanimated.View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  tabletContainer: { maxWidth: 700, width: '100%', alignSelf: 'center' },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  // View mode
  viewContent: { padding: 16 },
  viewBadgeRow: { flexDirection: 'row', gap: 8, marginBottom: 16 },
  typeBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6 },
  typeBadgeText: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase' },
  viewSection: { marginBottom: 20 },
  viewLabel: { fontSize: 13, fontWeight: '700', textTransform: 'uppercase', marginBottom: 4, letterSpacing: 0.5 },
  viewValue: { fontSize: 16, lineHeight: 22 },
  viewValueSecondary: { fontSize: 14, marginTop: 2 },
  payValue: { color: '#22c55e', fontSize: 20, fontWeight: '700' },
  setlistLink: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 8, marginBottom: 6 },
  setlistLinkText: { fontSize: 15, fontWeight: '600' },
  attendeeRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 10, borderRadius: 8, marginBottom: 6, gap: 10 },
  attendeeAvatar: { width: 32, height: 32, borderRadius: 16, justifyContent: 'center', alignItems: 'center' },
  attendeeInitial: { fontSize: 14, fontWeight: '700' },
  attendeeName: { flex: 1, fontSize: 15 },
  attendeeStatusBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  attendeeStatusText: { fontSize: 12, fontWeight: '600' },
  viewSubLabel: { fontSize: 12, marginBottom: 4 },
  fieldLabel: { fontSize: 11, fontWeight: '600', marginBottom: 4, textTransform: 'uppercase', letterSpacing: 0.5 },
  pickerContainer: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, padding: 8, borderRadius: 8, borderWidth: 1 },
  paddingChip: { paddingHorizontal: 12, paddingVertical: 12, borderRadius: 8, minWidth: 48, minHeight: MIN_TOUCH_TARGET, alignItems: 'center', justifyContent: 'center' },
  paddingChipText: { fontSize: 12, fontWeight: '600' },
  mediaSectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  mediaStrip: { gap: 8, marginBottom: 10 },
  mediaHint: { fontSize: 12, marginBottom: 10 },
  mediaThumbnail: { width: 80, height: 80, borderRadius: 8, overflow: 'hidden' },
  mediaThumbnailImage: { width: '100%', height: '100%' },
  videoOverlay: { width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', alignItems: 'center' },
  videoOverlayIcon: { color: '#ffffff', fontSize: 14, marginLeft: 2 },
  addPhotosButton: { paddingVertical: 10, borderRadius: 8, alignItems: 'center', borderWidth: 1, borderStyle: 'dashed' },
  addPhotosText: { fontSize: 14, fontWeight: '600' },
  addLinkRow: { flexDirection: 'row', gap: 8, marginTop: 8 },
  addLinkInput: { flex: 1, borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, fontSize: 14 },
  addLinkButton: { borderRadius: 8, paddingHorizontal: 16, justifyContent: 'center', alignItems: 'center' },
  calendarButton: { paddingVertical: 14, borderRadius: 10, alignItems: 'center', marginTop: 8, borderWidth: 1 },
  calendarButtonText: { fontSize: 16, fontWeight: '600' },
  // Comments
  commentItem: { borderRadius: 10, borderWidth: 1, padding: 12, marginBottom: 10 },
  commentHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginBottom: 6 },
  commentAvatar: { width: 32, height: 32, borderRadius: 16, justifyContent: 'center', alignItems: 'center', overflow: 'hidden' },
  commentAvatarImg: { width: '100%', height: '100%' },
  commentAvatarText: { fontSize: 14, fontWeight: '700' },
  commentAuthor: { fontSize: 14, fontWeight: '600' },
  commentMeta: { fontSize: 11 },
  commentBody: { fontSize: 15, lineHeight: 21, marginTop: 4 },
  commentActions: { flexDirection: 'row', gap: 16, marginTop: 8, alignItems: 'center' },
  commentLink: { fontSize: 13, fontWeight: '600', minHeight: MIN_TOUCH_TARGET, paddingHorizontal: 8, paddingVertical: 12, textAlignVertical: 'center' },
  commentInput: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, minHeight: 60, maxHeight: 120, textAlignVertical: 'top' },
  commentBtn: { paddingHorizontal: 16, paddingVertical: 12, borderRadius: 8, minHeight: 48, justifyContent: 'center', alignItems: 'center' },
  commentBtnText: { color: '#fff', fontSize: 14, fontWeight: '600' },
  commentComposer: { borderRadius: 10, borderWidth: 1, padding: 12, marginTop: 4, gap: 8 },
  commentPostBtn: { paddingHorizontal: 20, paddingVertical: 12, borderRadius: 8, minHeight: 48, alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-end' },
  commentSwipeDelete: {
    width: 80,
    backgroundColor: '#dc2626',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 10,
    borderRadius: 10,
  },
  commentSwipeDeleteText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '600',
    marginTop: 2,
  },
  completeButton: { paddingVertical: 14, borderRadius: 10, alignItems: 'center', marginTop: 8, marginBottom: 20 },
  completeButtonText: { color: '#ffffff', fontSize: 16, fontWeight: '700' },
  // Form
  formContent: { padding: 16, paddingBottom: 40 },
  label: { fontSize: 13, fontWeight: '600', marginBottom: 4, marginTop: 12 },
  input: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  pickerInput: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  textArea: { minHeight: 100, paddingTop: 10 },
  typeDot: { width: 10, height: 10, borderRadius: 5 },
  multiDayToggle: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 },
  row: { flexDirection: 'row', gap: 8 },
  rowField: { flex: 1 },
  formActions: { flexDirection: 'row', gap: 10, marginTop: 24 },
  formButton: { flex: 1, paddingVertical: 14, borderRadius: 8, alignItems: 'center' },
  formButtonText: { fontSize: 16, fontWeight: '600' },
  formButtonTextWhite: { fontSize: 16, fontWeight: '600', color: '#ffffff' },
  deleteButton: { marginTop: 16, paddingVertical: 14, alignItems: 'center' },
  deleteButtonText: { color: '#ef4444', fontSize: 16, fontWeight: '600' },
  // Picker modals
  pickerOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  pickerModal: {
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    padding: 20,
    // Bottom padding is applied inline from the safe-area inset (the sheet
    // sits behind Android's navigation bar under edge-to-edge).
  },
  pickerModalTitle: { fontSize: 18, fontWeight: '700', marginBottom: 12 },
  pickerOption: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 12,
    borderRadius: 8,
    gap: 10,
  },
  pickerOptionText: { fontSize: 16 },
  fieldError: { color: '#ef4444', fontSize: 12, marginTop: 4 },
  dateShortcuts: { marginBottom: 8, flexGrow: 0 },
  dateShortcutsContent: { gap: 8 },
  dateChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, borderWidth: 1 },
  dateChipText: { fontSize: 13, fontWeight: '500' },
  pendingBox: { borderWidth: 1, borderRadius: 8, padding: 12, marginTop: 8, marginBottom: 8 },
  checkboxRow: { flexDirection: 'row', alignItems: 'center', marginTop: 16, marginBottom: 8 },
  setlistPickRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 6, minHeight: MIN_TOUCH_TARGET },
  setlistPickNumber: { fontSize: 14, fontWeight: '700', width: 22 },
  setlistPickName: { flex: 1, fontSize: 15 },
  setlistPickRemove: { minWidth: MIN_TOUCH_TARGET - 12, minHeight: MIN_TOUCH_TARGET - 12, alignItems: 'flex-end', justifyContent: 'center' },
  setlistAddRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: MIN_TOUCH_TARGET },
  setlistAddText: { fontSize: 15, fontWeight: '600' },
  setlistEmptyHint: { fontSize: 13, lineHeight: 18, marginTop: 2 },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 4,
    borderWidth: 2,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  checkmark: { color: '#ffffff', fontSize: 14, fontWeight: '700' },
  checkboxLabel: { fontSize: 15 },
  switchVenueMode: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: -4, marginBottom: 8 },
  switchVenueModeText: { fontSize: 13, fontWeight: '500' },
});
