const crypto = require('crypto');
const cloudinary = require('cloudinary').v2;
const env = require('../config/env');
const { HttpError } = require('../middleware/errors');

const c = env.cloudinary;
const enabled = () => Boolean(c.cloudName && c.apiKey && c.apiSecret);
cloudinary.config({ cloud_name: c.cloudName, api_key: c.apiKey, api_secret: c.apiSecret, secure: true });

const FORMATS = { image: ['jpg', 'jpeg', 'png', 'webp', 'avif', 'heic'], video: ['mp4', 'mov', 'webm'] };
const ensure = () => { if (!enabled()) throw new HttpError(503, 'Cloudinary is not configured on the server.'); };

// The browser uploads straight to Cloudinary (large videos never pass through the API).
// The server picks the public ID and signs the request, so the API secret stays private.
function signUpload(resourceType) {
  ensure();
  const params = {
    allowed_formats: FORMATS[resourceType].join(','),
    public_id: `${c.folder}/${crypto.randomUUID()}`,
    timestamp: Math.floor(Date.now() / 1000),
  };
  return {
    uploadUrl: `https://api.cloudinary.com/v1_1/${c.cloudName}/${resourceType}/upload`,
    fields: { ...params, api_key: c.apiKey, signature: cloudinary.utils.api_sign_request(params, c.apiSecret) },
  };
}

// Check Cloudinary's response signature, then build the delivery URL ourselves.
function resolveUpload({ publicId, version, signature, format }, resourceType) {
  ensure();
  const expected = cloudinary.utils.api_sign_request({ public_id: publicId, version }, c.apiSecret);
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b) || !publicId.startsWith(`${c.folder}/`) || !FORMATS[resourceType].includes(format)) {
    throw new HttpError(400, 'The upload could not be verified.');
  }
  const base = { resource_type: resourceType, version, secure: true, analytics: false };
  return {
    publicId,
    url: cloudinary.url(publicId, { ...base, format }),
    posterUrl: resourceType === 'video' ? cloudinary.url(publicId, { ...base, format: 'jpg', start_offset: '0' }) : '',
  };
}

async function destroy(publicId, resourceType) {
  if (!publicId || !enabled()) return;
  try {
    await cloudinary.uploader.destroy(publicId, { resource_type: resourceType, invalidate: true });
  } catch (err) {
    console.error(`Could not delete ${publicId} from Cloudinary:`, err.message);
  }
}

module.exports = { enabled, signUpload, resolveUpload, destroy, cloudinary };
