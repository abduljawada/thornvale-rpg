/** Public audio API for the store, the world scene and the UI. */
export { installAudioUnlock, setAudioSettings, unlockAudio, isEnabled, type AudioSettings } from './engine.ts';
export { sfx, type SfxKind, type SfxOpts } from './sfx.ts';
export { cancelVoice, startUtterance, voiceForEnemy, voiceForNpc, voiceSay, type Utterance, type VoiceProfile } from './voice.ts';
export { ambienceTick, duckAmbience, setCombat, setMap, stopAmbience, syncEmitters, updateListener, type EmitterSpec } from './ambience.ts';
export { DEFAULT_VOLUMES, clampVolumes, stepMaterial, type StepMaterial, type Volumes } from './curves.ts';
