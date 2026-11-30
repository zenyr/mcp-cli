import { soundBank } from "../shared/sound-bank";
import { soundKinds, type SoundKind } from "../shared/ui-sounds";

let context: AudioContext | undefined;
const buffers = new Map<SoundKind, AudioBuffer>();

const bytes = (base64: string): ArrayBuffer =>
  Uint8Array.from(atob(base64), (character) => character.charCodeAt(0)).buffer;

/** Creates the audio context inside a user gesture, since WebKit keeps it suspended otherwise. */
export const unlockWebAudio = () => {
  if (context) {
    if (context.state === "suspended") void context.resume().catch(() => undefined);
    return;
  }
  if (typeof AudioContext === "undefined") return;
  context = new AudioContext({ latencyHint: "interactive" });
  void context.resume().catch(() => undefined);
  for (const kind of soundKinds)
    void context
      .decodeAudioData(bytes(soundBank[kind]))
      .then((buffer) => buffers.set(kind, buffer))
      .catch(() => undefined);
};

/** Plays a preloaded sound in the page; false means the caller should use the native path. */
export const playWebAudio = (kind: SoundKind): boolean => {
  const buffer = buffers.get(kind);
  if (!context || context.state !== "running" || !buffer) return false;
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.connect(context.destination);
  source.start();
  return true;
};
