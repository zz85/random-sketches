/*
 * assets.js - pinned third-party files: Transformers.js from jsDelivr and SigLIP2 from Hugging Face,
 * at exact versions so they can be cached for good. The image encoder is q4, not q8: q8 loses half
 * its accuracy (../photo-models/). The text encoder is fine at q8 and smaller.
 */
export const TRANSFORMERS_URL = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js';
export const MODEL = { id: 'onnx-community/siglip2-base-patch16-224-ONNX', revision: 'dedd1e35000301332db9d8d769b3c0f9d5af72ad', image: 'q4', text: 'q8', imageMB: 63, textMB: 283 };
// LFM3-VL-2B (Liquid AI, LFM Open License 1.0: commercial use is free under $10M a year in revenue)
export const CAPTIONER = { id: 'onnx-community/LFM3-VL-2B-ONNX', revision: 'd40cacd75af603679f80574054ab763d3ebd8f3b', gpuGB: 1.9, cpuGB: 1.8, side: 512,
  // GPU: the settings of webml-community/LFM3-VL-2B-WebGPU. CPU: the q4 and q8 embeddings need GatherBlockQuantized, which ONNX Runtime's WASM build lacks
  gpu: { vision_encoder: 'fp16', embed_tokens: 'fp16', decoder_model_merged: 'q4f16' }, cpu: { vision_encoder: 'q4', embed_tokens: 'fp16', decoder_model_merged: 'q4' },
  prompt: 'Return only JSON: {"caption": one short sentence saying what is in the photo, "tags": [5 different lowercase keywords]}' };
export const promptFor = (word) => `this is a photo of ${word.trim().toLowerCase()}.`;
