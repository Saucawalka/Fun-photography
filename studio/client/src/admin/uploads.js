import axios from 'axios';
import { api } from '../lib/api';

export const LIMITS = { image: 20, video: 100 }; // MB. Your Cloudinary plan sets the real ceiling.
export const IMAGE_TYPES = 'image/jpeg,image/png,image/webp,image/avif,image/heic';
export const MEDIA_TYPES = `${IMAGE_TYPES},video/mp4,video/quicktime,video/webm`;
export const kindOf = (file) => (file.type.startsWith('video') ? 'video' : 'image');

const dimensions = (file) => new Promise((resolve) => {
  const url = URL.createObjectURL(file);
  const done = (v) => { URL.revokeObjectURL(url); resolve(v); };
  const el = document.createElement(kindOf(file) === 'video' ? 'video' : 'img');
  el.onload = () => done({ width: el.naturalWidth, height: el.naturalHeight });
  el.onloadedmetadata = () => done({ width: el.videoWidth, height: el.videoHeight });
  el.onerror = () => done({});
  el.src = url;
});

// Sends a file straight to Cloudinary. Returns what the server needs to verify and save it.
export async function uploadToCloudinary(file, resourceType, onProgress) {
  if (file.size > LIMITS[resourceType] * 1048576) throw new Error(`Choose a ${resourceType} smaller than ${LIMITS[resourceType]} MB.`);
  const { data } = await api.post('/admin/media/sign', { resourceType });
  const body = new FormData();
  Object.entries(data.fields).forEach(([k, v]) => body.append(k, v));
  body.append('file', file);
  let up;
  try {
    // A plain axios call: our sign-in token must not be sent to Cloudinary.
    up = (await axios.post(data.uploadUrl, body, { onUploadProgress: (e) => onProgress(Math.round((e.loaded / (e.total || file.size)) * 100)) })).data;
  } catch (err) {
    throw new Error(err.response?.data?.error?.message || 'The upload to Cloudinary failed. Check your connection and try again.');
  }
  const size = await dimensions(file);
  const width = up.width || size.width;
  const height = up.height || size.height;
  return {
    upload: { publicId: up.public_id, version: up.version, signature: up.signature, format: up.format },
    ...(width && height && { width, height }),
  };
}
