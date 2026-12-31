/*
 * assets.js - the pinned third-party files: Transformers.js from jsDelivr and the models from
 * Hugging Face, each at an exact version or commit, so the service worker and Transformers.js'
 * own cache can keep them for good once fetched.
 */
export const TRANSFORMERS_URL = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js';

export const MODELS = {
  voxtral: { id: 'onnx-community/Voxtral-Mini-4B-Realtime-2602-ONNX', revision: 'db34633130c460bd650644fc18dc90710d9f3e38' },
  marian: {
    'es-en': { id: 'Xenova/opus-mt-es-en', revision: 'eadfd7c658a9d8929ac3b8e996b68a68e2c7d480' },
    'en-es': { id: 'Xenova/opus-mt-en-es', revision: '4b002a4c7edd54a7ced58877258b87f7efd3f892' },
  },
  // the context-aware pass: 2B gets pronouns and word senses right and leaves good lines alone; 0.8B is a third the size and rewrites more of them worse
  rewrite: {
    '2b': { id: 'onnx-community/Qwen3.5-2B-ONNX', revision: '315216e893038beefcc6eba41ac168913dd0d879', size: '1.4 GB', name: 'Qwen3.5 2B' },
    '0.8b': { id: 'onnx-community/Qwen3.5-0.8B-Text-ONNX', revision: '25cdf33f386b487a25f3d743e86442517bdb77ff', size: '470 MB', name: 'Qwen3.5 0.8B' },
  },
  // Persian: Whisper large-v3-turbo tuned for Persian (givia, CC-BY-4.0), and Google's TranslateGemma (Gemma licence)
  persian: { id: 'mehrshadjavid/whisper-large-v3-turbo-persian-ONNX', revision: 'dc9d1b9e980401d0c45ff6fed1b65e97f8c26f4f' },
  gemma: { id: 'onnx-community/translategemma-text-4b-it-ONNX', revision: 'f7874a1ac60758872a4f78aac0df95b17b776994' },
  granite: { id: 'ibm-granite/granite-speech-5.0-2b-ONNX', revision: 'a9cf1d13d045d65813b4bc80bde8fdd62db4c35c' },
};

// the vocal separator: Kim Vocal 2 (Kimberley Jensen, Ultimate Vocal Remover, MIT) as ONNX, run by
// ONNX Runtime Web directly, not through Transformers.js, so the service worker keeps the file
export const ORT_URL = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/';
export const SEPARATOR = {
  id: 'uddompang/kamvox-voice-separator', revision: 'c207cd6ae4dd478a65a95a8517d68ed938532795',
  files: { fp16: 'kim-vocal-2.fp16.onnx', fp32: 'kim-vocal-2.onnx' },
  bytes: { fp16: 33391006, fp32: 66759214 },
  frames: 128,   // window length in STFT frames (README: "How it is built")
  url(name) { return `https://huggingface.co/${this.id}/resolve/${this.revision}/${name}`; },
};

// read aloud on this device: Supertonic 2 (Supertone, OpenRAIL), 5 languages, 10 preset voices
export const TTS = {
  id: 'onnx-community/Supertonic-TTS-2-ONNX', revision: '68d4d9420d0e0e51d14656e1ec5c9b091490b49e',
  langs: ['en', 'ko', 'es', 'pt', 'fr'], voices: ['F1', 'F2', 'F3', 'F4', 'F5', 'M1', 'M2', 'M3', 'M4', 'M5'],
  steps: 5,   // denoising steps: 5 is the model card's default; more is slower, a little cleaner
  size: '260 MB',
};
