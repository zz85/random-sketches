/*
 * assets.js - pinned third-party files: Transformers.js from jsDelivr and SigLIP2 from Hugging Face,
 * at exact versions so they can be cached for good. The image encoder is q4, not q8: q8 loses half
 * its accuracy (../photo-models/). The text encoder is fine at q8 and smaller.
 */
export const TRANSFORMERS_URL = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js';
export const MODEL = { id: 'onnx-community/siglip2-base-patch16-224-ONNX', revision: 'dedd1e35000301332db9d8d769b3c0f9d5af72ad', image: 'q4', text: 'q8', imageMB: 63, textMB: 283 };
export const promptFor = (word) => `this is a photo of ${word.trim().toLowerCase()}.`;
