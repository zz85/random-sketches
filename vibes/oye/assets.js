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
  granite: { id: 'ibm-granite/granite-speech-5.0-2b-ONNX', revision: 'a9cf1d13d045d65813b4bc80bde8fdd62db4c35c' },
};
