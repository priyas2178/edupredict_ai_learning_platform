const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const rawMlUrl = (process.env.ML_SERVICE_URL || 'http://127.0.0.1:8000').trim().replace(/\/+$/, '');
const mlServiceUrl = /^https?:\/\//i.test(rawMlUrl) ? rawMlUrl : `http://${rawMlUrl}`;

const env = {
  port: Number(process.env.PORT || 5000),
  nodeEnv: process.env.NODE_ENV || 'development',
  isTest: process.env.NODE_ENV === 'test',
  isProd: process.env.NODE_ENV === 'production',
  mongodbUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/spprs',
  allowInMemoryFallback: String(process.env.ALLOW_IN_MEMORY_FALLBACK || 'true') === 'true',
  jwtAccessSecret:
    process.env.JWT_ACCESS_SECRET || 'spprs-dev-access-secret-key-9f8e7d6c5b4a3210-minimum-32-chars',
  jwtRefreshSecret:
    process.env.JWT_REFRESH_SECRET || 'spprs-dev-refresh-secret-key-0123456789abcdef-minimum-32-chars',
  jwtAccessExpires: process.env.JWT_ACCESS_EXPIRES || '15m',
  jwtRefreshExpires: process.env.JWT_REFRESH_EXPIRES || '7d',
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  mlServiceUrl,
  mlInternalApiKey: process.env.ML_INTERNAL_API_KEY || 'spprs-dev-internal-ml-key-2026',
  bcryptRounds: Math.max(10, Number(process.env.BCRYPT_ROUNDS || 10)),
  cookieSecure: String(process.env.COOKIE_SECURE || 'false') === 'true',
  maxUploadMb: Number(process.env.MAX_UPLOAD_MB || 5),
};

module.exports = env;
