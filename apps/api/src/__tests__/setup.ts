// Set test environment variables BEFORE anything imports config/environment —
// the zod schema requires the R2 vars, and dotenv won't override values that
// are already present, so these dummies win regardless of local .env contents.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-jwt-secret-key-for-testing-only';
process.env.JWT_REFRESH_SECRET = 'test-jwt-refresh-secret-key-for-testing-only';
process.env.GOOGLE_CLIENT_ID = 'test-google-client-id';
process.env.GOOGLE_CLIENT_SECRET = 'test-google-client-secret';
process.env.R2_ACCOUNT_ID = 'test-r2-account-id';
process.env.R2_ACCESS_KEY_ID = 'test-r2-access-key';
process.env.R2_SECRET_ACCESS_KEY = 'test-r2-secret-key';
process.env.R2_BUCKET = 'test-bucket';
process.env.FRONTEND_URL = 'http://localhost:3000';

// Increase timeout for database operations
jest.setTimeout(30000);

// Mock external services
jest.mock('../services/googleAuth', () => ({
  verifyGoogleIdToken: jest.fn(),
  verifyDomainRestriction: jest.fn(),
  generateAuthUrl: jest.fn(),
  exchangeCodeForTokens: jest.fn(),
}));

jest.mock('../services/storageService', () => ({
  R2_URL_SCHEME: 'r2://',
  StorageService: {
    uploadFile: jest.fn(),
    deleteFile: jest.fn(),
    fileExists: jest.fn(),
    downloadObject: jest.fn(),
    isObjectRef: (v: unknown) => typeof v === 'string' && v.startsWith('r2://'),
    keyFromRef: (v: string) => v.replace(/^r2:\/\//, ''),
    getSignedUrl: jest.fn(async (p: string) => p),
  },
}));

// Mock Winston logger to avoid console spam during tests
jest.mock('../utils/logger', () => ({
  logger: {
    info: jest.fn(),
    error: jest.fn(),
    warn: jest.fn(),
    debug: jest.fn(),
  },
}));

// Global test utilities
declare global {
  namespace NodeJS {
    interface Global {
      __MONGO_URI__: string;
      __MONGO_DB_NAME__: string;
    }
  }
}

export {};