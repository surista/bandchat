// Mock native modules
jest.mock('expo-secure-store', () => ({
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 'afterFirstUnlockThisDeviceOnly',
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(() => null),
  setItem: jest.fn(),
  removeItem: jest.fn(),
  multiGet: jest.fn(),
  multiRemove: jest.fn(),
}));

const SecureStore = require('expo-secure-store');
const AsyncStorage = require('@react-native-async-storage/async-storage');
const {
  default: storage, getRecentEmojis, addRecentEmoji,
  getOfflineQueue, addToOfflineQueue, removeFromOfflineQueue, clearOfflineQueue,
  isFreshInstall, markInstallSeen,
} = require('../storage');

beforeEach(() => {
  jest.clearAllMocks();
  storage._lastError = null;
});

// ───────────────────────────────────────────────────
// Secure Storage (tokens)
// ───────────────────────────────────────────────────

describe('storage (SecureStore)', () => {
  describe('getItem', () => {
    test('returns value from SecureStore', async () => {
      SecureStore.getItemAsync.mockResolvedValueOnce('my-token');
      const result = await storage.getItem('accessToken');
      expect(result).toBe('my-token');
      expect(SecureStore.getItemAsync).toHaveBeenCalledWith('accessToken');
    });

    test('returns null and tracks error on failure', async () => {
      SecureStore.getItemAsync.mockRejectedValueOnce(new Error('Keychain not available'));
      const result = await storage.getItem('accessToken');
      expect(result).toBeNull();
      expect(storage._lastError).toMatchObject({
        operation: 'get',
        key: 'accessToken',
        error: 'Keychain not available',
      });
    });
  });

  describe('setItem', () => {
    test('returns true on success', async () => {
      SecureStore.setItemAsync.mockResolvedValueOnce();
      const result = await storage.setItem('accessToken', 'abc');
      expect(result).toBe(true);
      expect(SecureStore.setItemAsync).toHaveBeenCalledWith(
        'accessToken',
        'abc',
        { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY }
      );
    });

    test('falls back to AsyncStorage when SecureStore fails', async () => {
      // Real failure mode: SecureStore unavailable on this device. The fallback
      // means tokens still persist via AsyncStorage so the user isn't kicked
      // back to login on every cold start.
      SecureStore.setItemAsync.mockRejectedValueOnce(new Error('Storage full'));
      AsyncStorage.setItem.mockResolvedValueOnce();
      const result = await storage.setItem('accessToken', 'abc');
      expect(result).toBe(true);
      expect(AsyncStorage.setItem).toHaveBeenCalled();
      expect(storage._lastError).toMatchObject({
        operation: 'set',
        key: 'accessToken',
      });
    });

    test('returns false only when both stores fail', async () => {
      SecureStore.setItemAsync.mockRejectedValueOnce(new Error('Storage full'));
      AsyncStorage.setItem.mockRejectedValueOnce(new Error('No space'));
      const result = await storage.setItem('accessToken', 'abc');
      expect(result).toBe(false);
    });
  });

  describe('removeItem', () => {
    test('returns true on success', async () => {
      SecureStore.deleteItemAsync.mockResolvedValueOnce();
      const result = await storage.removeItem('refreshToken');
      expect(result).toBe(true);
    });

    test('returns true if AsyncStorage cleanup succeeds even when SecureStore fails', async () => {
      // removeItem must clear the fallback copy too, so partial success (one
      // store succeeds) is still useful — we want both copies gone.
      SecureStore.deleteItemAsync.mockRejectedValueOnce(new Error('fail'));
      AsyncStorage.removeItem.mockResolvedValueOnce();
      const result = await storage.removeItem('refreshToken');
      expect(result).toBe(true);
      expect(AsyncStorage.removeItem).toHaveBeenCalled();
    });

    test('returns false only when both stores fail', async () => {
      SecureStore.deleteItemAsync.mockRejectedValueOnce(new Error('fail'));
      AsyncStorage.removeItem.mockRejectedValueOnce(new Error('fail'));
      const result = await storage.removeItem('refreshToken');
      expect(result).toBe(false);
    });
  });

  describe('getLastError', () => {
    test('returns null initially', () => {
      expect(storage.getLastError()).toBeNull();
    });

    test('returns error after failure', async () => {
      SecureStore.getItemAsync.mockRejectedValueOnce(new Error('oops'));
      await storage.getItem('test');
      const err = storage.getLastError();
      expect(err).toMatchObject({ operation: 'get', key: 'test' });
      expect(err.timestamp).toBeDefined();
    });
  });
});

// ───────────────────────────────────────────────────
// Recent Emojis (AsyncStorage)
// ───────────────────────────────────────────────────

describe('Recent Emojis', () => {
  test('getRecentEmojis returns empty array when no data', async () => {
    AsyncStorage.getItem.mockResolvedValueOnce(null);
    const result = await getRecentEmojis();
    expect(result).toEqual([]);
  });

  test('getRecentEmojis returns parsed array', async () => {
    AsyncStorage.getItem.mockResolvedValueOnce(JSON.stringify(['😀', '🎸']));
    const result = await getRecentEmojis();
    expect(result).toEqual(['😀', '🎸']);
  });

  test('getRecentEmojis returns empty on parse error', async () => {
    AsyncStorage.getItem.mockRejectedValueOnce(new Error('fail'));
    const result = await getRecentEmojis();
    expect(result).toEqual([]);
  });

  test('addRecentEmoji adds to front', async () => {
    AsyncStorage.getItem.mockResolvedValueOnce(JSON.stringify(['🎸', '🥁']));
    const result = await addRecentEmoji('🎹');
    expect(result[0]).toBe('🎹');
    expect(result).toContain('🎸');
  });

  test('addRecentEmoji deduplicates', async () => {
    AsyncStorage.getItem.mockResolvedValueOnce(JSON.stringify(['🎸', '🥁']));
    const result = await addRecentEmoji('🎸');
    expect(result[0]).toBe('🎸');
    expect(result.filter(e => e === '🎸').length).toBe(1);
  });

  test('addRecentEmoji caps at 20', async () => {
    const emojis = Array.from({ length: 25 }, (_, i) => `emoji-${i}`);
    AsyncStorage.getItem.mockResolvedValueOnce(JSON.stringify(emojis));
    const result = await addRecentEmoji('new');
    expect(result.length).toBeLessThanOrEqual(20);
  });
});

// ───────────────────────────────────────────────────
// Offline Queue (AsyncStorage)
// ───────────────────────────────────────────────────

describe('Offline Queue', () => {
  test('getOfflineQueue returns empty array when no data', async () => {
    AsyncStorage.getItem.mockResolvedValueOnce(null);
    const result = await getOfflineQueue('user-a');
    expect(result).toEqual([]);
  });

  test('getOfflineQueue reads the per-user key', async () => {
    const msgs = [{ tempId: '1', content: 'hello', userId: 'user-a' }];
    AsyncStorage.getItem.mockResolvedValueOnce(JSON.stringify(msgs));
    const result = await getOfflineQueue('user-a');
    expect(AsyncStorage.getItem).toHaveBeenCalledWith('offlineMessageQueue:user-a');
    expect(result).toEqual(msgs);
  });

  test('getOfflineQueue drops items that belong to another user or have no owner', async () => {
    AsyncStorage.getItem.mockResolvedValueOnce(JSON.stringify([
      { tempId: '1', userId: 'user-a' },
      { tempId: '2', userId: 'user-b' },
      { tempId: '3' },
    ]));
    const result = await getOfflineQueue('user-a');
    expect(result).toEqual([{ tempId: '1', userId: 'user-a' }]);
  });

  test('getOfflineQueue returns nothing and reads nothing without a user', async () => {
    const result = await getOfflineQueue();
    expect(result).toEqual([]);
    expect(AsyncStorage.getItem).not.toHaveBeenCalled();
  });

  test('addToOfflineQueue appends message stamped with the user', async () => {
    AsyncStorage.getItem.mockResolvedValueOnce(JSON.stringify([{ tempId: '1', userId: 'user-a' }]));
    await addToOfflineQueue({ tempId: '2', content: 'world' }, 'user-a');

    expect(AsyncStorage.setItem.mock.calls[0][0]).toBe('offlineMessageQueue:user-a');
    const savedData = JSON.parse(AsyncStorage.setItem.mock.calls[0][1]);
    expect(savedData).toHaveLength(2);
    expect(savedData[1]).toMatchObject({ tempId: '2', userId: 'user-a' });
  });

  test('addToOfflineQueue does nothing without a user', async () => {
    await addToOfflineQueue({ tempId: '2', content: 'world' });
    expect(AsyncStorage.setItem).not.toHaveBeenCalled();
  });

  test('removeFromOfflineQueue removes by tempId', async () => {
    AsyncStorage.getItem.mockResolvedValueOnce(
      JSON.stringify([{ tempId: '1', userId: 'user-a' }, { tempId: '2', userId: 'user-a' }])
    );
    await removeFromOfflineQueue('1', 'user-a');

    const savedData = JSON.parse(AsyncStorage.setItem.mock.calls[0][1]);
    expect(savedData).toHaveLength(1);
    expect(savedData[0].tempId).toBe('2');
  });

  test('clearOfflineQueue removes the user queue and the legacy global queue', async () => {
    await clearOfflineQueue('user-a');
    expect(AsyncStorage.multiRemove).toHaveBeenCalledWith(['offlineMessageQueue', 'offlineMessageQueue:user-a']);
  });
});

// ───────────────────────────────────────────────────
// Fresh-install detection
// ───────────────────────────────────────────────────

describe('isFreshInstall', () => {
  const pairs = (marker, theme, mode) => [
    ['bandchat-install-marker', marker],
    ['bandchat-theme', theme],
    ['bandchat-mode', mode],
  ];

  test('true when no marker and no legacy keys exist', async () => {
    AsyncStorage.multiGet.mockResolvedValueOnce(pairs(null, null, null));
    expect(await isFreshInstall()).toBe(true);
  });

  test('false for an upgrading install (legacy theme key present, no marker)', async () => {
    AsyncStorage.multiGet.mockResolvedValueOnce(pairs(null, 'default', null));
    expect(await isFreshInstall()).toBe(false);
  });

  test('false once the marker is written', async () => {
    AsyncStorage.multiGet.mockResolvedValueOnce(pairs('1', null, null));
    expect(await isFreshInstall()).toBe(false);
  });

  test('false when storage cannot be read', async () => {
    AsyncStorage.multiGet.mockRejectedValueOnce(new Error('disk'));
    expect(await isFreshInstall()).toBe(false);
  });

  test('false on an unexpected result shape', async () => {
    AsyncStorage.multiGet.mockResolvedValueOnce(undefined);
    expect(await isFreshInstall()).toBe(false);
  });

  test('markInstallSeen never throws', async () => {
    AsyncStorage.setItem.mockRejectedValueOnce(new Error('disk'));
    await expect(markInstallSeen()).resolves.toBeUndefined();
  });
});
