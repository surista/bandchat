import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';

const RECENT_EMOJIS_KEY = 'recentEmojis';
const MAX_RECENT_EMOJIS = 20;
// Offline queue is stored per user (`offlineMessageQueue:<userId>`). The bare
// key is the pre-scoping global queue: its items carry no owner, so they can't
// be attributed safely and are discarded rather than sent as whoever happens
// to be signed in.
const OFFLINE_QUEUE_KEY = 'offlineMessageQueue';
const offlineQueueKey = (userId) => `${OFFLINE_QUEUE_KEY}:${userId}`;

// Written once this version has run on an install — see isFreshInstall().
const INSTALL_MARKER_KEY = 'bandchat-install-marker';
// Keys ThemeContext has written on every launch since the first mobile release
// (once its hydration finishes), so any install that has been opened before
// has at least one of them.
const LEGACY_INSTALL_EVIDENCE_KEYS = ['bandchat-theme', 'bandchat-mode'];

// iOS: readable in the background after the first unlock, and never restored
// onto another device from a backup. Ignored on Android. Note expo-secure-store
// only applies this when the Keychain item is created — overwriting an
// existing item updates its value and keeps its old accessibility.
const SECURE_STORE_OPTIONS = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

const FALLBACK_PREFIX = '__fallback_';

/**
 * Storage service with error tracking and AsyncStorage fallback for token persistence.
 * Primary: expo-secure-store (encrypted). Fallback: AsyncStorage (if SecureStore fails
 * under memory pressure on Android).
 */
const storage = {
  _lastError: null,

  async getItem(key) {
    try {
      const value = await SecureStore.getItemAsync(key);
      if (value !== null) return value;
    } catch (error) {
      this._lastError = { operation: 'get', key, error: error.message, timestamp: Date.now() };
    }
    // Fallback: check AsyncStorage
    try {
      return await AsyncStorage.getItem(FALLBACK_PREFIX + key);
    } catch {
      return null;
    }
  },

  /**
   * Store a value securely. Falls back to AsyncStorage if SecureStore fails.
   * Returns true if stored in at least one location.
   */
  async setItem(key, value) {
    let secureOk = false;
    try {
      await SecureStore.setItemAsync(key, value, SECURE_STORE_OPTIONS);
      secureOk = true;
      // Clean up fallback if secure store succeeds
      AsyncStorage.removeItem(FALLBACK_PREFIX + key).catch(() => {});
    } catch (error) {
      this._lastError = { operation: 'set', key, error: error.message, timestamp: Date.now() };
    }

    if (!secureOk) {
      // Fallback to AsyncStorage so tokens survive process kill
      try {
        await AsyncStorage.setItem(FALLBACK_PREFIX + key, value);
        return true;
      } catch {
        return false;
      }
    }
    return true;
  },

  async removeItem(key) {
    let ok = false;
    try {
      await SecureStore.deleteItemAsync(key);
      ok = true;
    } catch (error) {
      this._lastError = { operation: 'remove', key, error: error.message, timestamp: Date.now() };
    }
    try {
      await AsyncStorage.removeItem(FALLBACK_PREFIX + key);
      ok = true;
    } catch {}
    return ok;
  },

  getLastError() {
    return this._lastError;
  },
};

export default storage;

/**
 * Recent emojis (non-sensitive, uses AsyncStorage).
 *
 * Legacy MRU list, superseded by the frequency ranking in
 * utils/emojiFrequency.js — which reads this once to seed itself so existing
 * users keep their history. Pickers should use `getFrequentEmojis` instead.
 */
export async function getRecentEmojis() {
  try {
    const json = await AsyncStorage.getItem(RECENT_EMOJIS_KEY);
    return json ? JSON.parse(json) : [];
  } catch {
    return [];
  }
}

export async function addRecentEmoji(emoji) {
  try {
    const recent = await getRecentEmojis();
    const filtered = recent.filter(e => e !== emoji);
    filtered.unshift(emoji);
    const trimmed = filtered.slice(0, MAX_RECENT_EMOJIS);
    await AsyncStorage.setItem(RECENT_EMOJIS_KEY, JSON.stringify(trimmed));
    return trimmed;
  } catch {
    return [];
  }
}

/**
 * Offline message queue (text messages only), scoped to the signed-in user.
 * Every function is a no-op without a userId, and reads drop any item that
 * isn't stamped with that userId — a message queued by one account must never
 * be flushed under another.
 */
export async function getOfflineQueue(userId) {
  if (!userId) return [];
  try {
    const json = await AsyncStorage.getItem(offlineQueueKey(userId));
    const queue = json ? JSON.parse(json) : [];
    return Array.isArray(queue) ? queue.filter(m => m && m.userId === userId) : [];
  } catch {
    return [];
  }
}

export async function addToOfflineQueue(message, userId) {
  if (!userId) return;
  try {
    const queue = await getOfflineQueue(userId);
    queue.push({ ...message, userId });
    await AsyncStorage.setItem(offlineQueueKey(userId), JSON.stringify(queue));
  } catch (e) {
    console.error('Failed to add message to offline queue:', e);
  }
}

export async function removeFromOfflineQueue(tempId, userId) {
  if (!userId) return;
  try {
    const queue = await getOfflineQueue(userId);
    const filtered = queue.filter(m => m.tempId !== tempId);
    await AsyncStorage.setItem(offlineQueueKey(userId), JSON.stringify(filtered));
  } catch (e) {
    console.error('Failed to remove message from offline queue:', e);
  }
}

/**
 * Remove a user's offline queue (logout / session expiry / account deletion),
 * plus the legacy unscoped queue. Never throws.
 */
export async function clearOfflineQueue(userId) {
  const keys = [OFFLINE_QUEUE_KEY];
  if (userId) keys.push(offlineQueueKey(userId));
  try {
    await AsyncStorage.multiRemove(keys);
  } catch {
    // Best-effort
  }
}

/**
 * True only when this is provably the first launch of a new install: the
 * storage read succeeded, and neither our install marker nor any key an
 * earlier version would have left behind exists.
 *
 * Why it matters: iOS Keychain items survive an app uninstall but AsyncStorage
 * doesn't, so a reinstall would otherwise come up signed in from the old
 * tokens with the biometric-lock preference gone. (Android wipes both stores
 * together on uninstall — the caller only acts on this on iOS.)
 *
 * Fails closed in the "don't sign anyone out" direction — any storage error
 * returns false. Must be called before anything else writes to AsyncStorage on
 * launch (AuthContext calls it first thing, ahead of ThemeContext's first
 * write), and the caller should follow up with markInstallSeen().
 */
export async function isFreshInstall() {
  try {
    const pairs = await AsyncStorage.multiGet([INSTALL_MARKER_KEY, ...LEGACY_INSTALL_EVIDENCE_KEYS]);
    if (!Array.isArray(pairs) || pairs.length === 0) return false;
    return pairs.every(pair => Array.isArray(pair) && pair[1] === null);
  } catch {
    return false;
  }
}

/** Record that this install has launched. Never throws. */
export async function markInstallSeen() {
  try {
    await AsyncStorage.setItem(INSTALL_MARKER_KEY, '1');
  } catch {
    // Best-effort — the legacy evidence keys cover a failed write.
  }
}

// ─── UI state helpers ───────────────────────────────────────────────────────
//
// Non-sensitive per-screen state (collapsed groups, scroll positions, blocked
// preview domains, last-workspace cache). Every operation swallows errors and
// returns a safe default — a transient AsyncStorage failure must never crash
// a screen that's only trying to persist a UI preference.
//
// Tokens stay on SecureStore via the `storage` default export above. Anything
// non-sensitive that previously called `AsyncStorage.getItem`/`setItem`
// directly should move here.

/**
 * Read a JSON-encoded UI state value. Returns `fallback` if the key is missing,
 * the JSON is corrupted, or AsyncStorage fails.
 */
export async function getUiState(key, fallback = null) {
  try {
    const v = await AsyncStorage.getItem(key);
    if (v === null) return fallback;
    try { return JSON.parse(v); }
    catch { return fallback; }
  } catch {
    return fallback;
  }
}

/** Write a JSON-encoded UI state value. Returns true on success. Never throws. */
export async function setUiState(key, value) {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/** Read a raw string UI state value. */
export async function getUiString(key, fallback = null) {
  try {
    const v = await AsyncStorage.getItem(key);
    return v === null ? fallback : v;
  } catch {
    return fallback;
  }
}

/** Write a raw string UI state value. Never throws. */
export async function setUiString(key, value) {
  try {
    await AsyncStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

/** Remove a UI state key. Never throws. */
export async function removeUiState(key) {
  try {
    await AsyncStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}
