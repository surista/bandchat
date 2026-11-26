/**
 * App-wide "only one audio player at a time" coordinator. iOS HIG (and
 * common sense) expects one-at-a-time playback when multiple audio
 * attachments/recordings are on screen — starting one should pause any
 * other that's currently playing, regardless of which screen or component
 * it lives in (message bubbles, song attachments, the recordings list, a
 * recording's own detail screen).
 *
 * Originally this lived as a module-private Set inside MessageBubble.js,
 * which meant only message-bubble audio players ever actually coordinated
 * with each other — anything added elsewhere had nothing to register with.
 * Pulled out here so every audio player component can share one registry.
 */
import { Audio } from 'expo-av';

const listeners = new Set();

/**
 * Put the audio session in playback mode. Call before creating a Sound.
 *
 * expo-av's default is playsInSilentModeIOS: false, so a player that never
 * set the mode was silent with the iPhone ring switch off (progress bar
 * moving, no sound) — until some other screen happened to set it, because
 * the mode is global. allowsRecordingIOS: false also routes output back to
 * the speaker if a voice-note recording left it on the earpiece. Never
 * throws: a failure here shouldn't stop playback from being attempted.
 */
export async function prepareAudioPlayback() {
  try {
    await Audio.setAudioModeAsync({
      allowsRecordingIOS: false,
      playsInSilentModeIOS: true,
      staysActiveInBackground: false,
      shouldDuckAndroid: true,
    });
  } catch {
    // best-effort
  }
}

/** Announce that `playerId` just started playing — every other registered
 * player pauses itself. `playerId` can be any stable per-instance value
 * (e.g. a `useRef({})` object) so a player recognizes and ignores its own
 * broadcast. */
export function broadcastAudioPlay(playerId) {
  for (const fn of listeners) {
    fn(playerId);
  }
}

/** Register a player's pause callback. Returns an unsubscribe function —
 * call it from your effect's cleanup. */
export function subscribeAudioPause(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
