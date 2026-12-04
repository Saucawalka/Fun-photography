require('dotenv').config({ quiet: true });
const e = process.env;
const isProd = e.NODE_ENV === 'production';
const isTest = e.NODE_ENV === 'test';

if (isProd) {
  if (!e.JWT_SECRET || e.JWT_SECRET.length < 32) throw new Error('JWT_SECRET must be set and at least 32 characters in production.');
  if (!e.DATABASE_URL) throw new Error('DATABASE_URL is required in production.');
  if (!e.CLIENT_URL) throw new Error('CLIENT_URL is required in production.');
}

module.exports = {
  isProd,
  isTest,
  port: Number(e.PORT) || 4000,
  databaseUrl: e.DATABASE_URL || 'postgres://studio:studio@localhost:5432/studio',
  databaseSsl: e.DATABASE_SSL || 'false', // 'true', 'no-verify' or 'false'
  jwtSecret: e.JWT_SECRET || 'development-only-secret-do-not-deploy-this',
  clientUrls: (e.CLIENT_URL || 'http://localhost:5173').split(',').map((s) => s.trim().replace(/\/$/, '')),
  trustProxy: Number(e.TRUST_PROXY ?? (isProd ? 1 : 0)),
  bcryptRounds: isTest ? 4 : 12,
  cloudinary: {
    cloudName: e.CLOUDINARY_CLOUD_NAME || '',
    apiKey: e.CLOUDINARY_API_KEY || '',
    apiSecret: e.CLOUDINARY_API_SECRET || '',
    folder: e.CLOUDINARY_FOLDER || 'studio-portfolio',
  },
  // Online card and bank payments through Paystack. Leave empty to accept bank transfers only.
  paystackSecret: e.PAYSTACK_SECRET_KEY || '',
  smtp: { url: e.SMTP_URL || '', from: e.MAIL_FROM || '' },
};
