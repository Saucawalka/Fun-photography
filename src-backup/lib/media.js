// Cloudinary delivery transforms: modern formats, automatic quality and responsive widths.
const isCloudinary = (url) => /^https:\/\/res\.cloudinary\.com\/[^/]+\/(image|video)\/upload\//.test(url || '');
const transform = (url, t) => url.replace('/upload/', `/upload/${t}/`);

export const imageUrl = (url, width) => (isCloudinary(url) ? transform(url, `f_auto,q_auto,c_limit,w_${width}`) : url);
export const srcSet = (url) => (isCloudinary(url) ? [480, 800, 1200, 1800].map((w) => `${imageUrl(url, w)} ${w}w`).join(', ') : undefined);
export const videoUrl = (url) => (isCloudinary(url) ? transform(url, 'q_auto,c_limit,w_1600').replace(/\.\w+$/, '.mp4') : url);
