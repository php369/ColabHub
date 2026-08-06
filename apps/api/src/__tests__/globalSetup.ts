import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';

/**
 * G0: every test file's beforeEach deletes only the collections it directly
 * cares about (SystemConfig, Term, etc.) — none of them touch Institute. So a
 * single Institute row, seeded once here before any test file runs, is
 * available for the whole suite's lifetime via getSoleInstitute()'s fallback
 * (termPlanService.createTerm, Term's pre-validate self-heal, and every
 * getEffectiveSystemConfig()/isEmailAllowed() no-instituteId call). This
 * mirrors what the real migrate-institute-model.ts script does in production
 * — one institute existing is the norm this whole feature was built against.
 */
const TEST_INSTITUTE_ID = new mongoose.Types.ObjectId();

export default async function globalSetup() {
  // Start MongoDB Memory Server
  const mongod = new MongoMemoryServer({
    binary: {
      version: '7.0.0',
    },
  });

  await mongod.start();
  const uri = mongod.getUri();
  const dbName = 'test-srm-portal';

  // Store connection details globally
  (global as any).__MONGOD__ = mongod;
  (global as any).__MONGO_URI__ = uri;
  (global as any).__MONGO_DB_NAME__ = dbName;
  (global as any).__TEST_INSTITUTE_ID__ = TEST_INSTITUTE_ID.toString();

  // Set environment variable for tests
  process.env.MONGODB_URI = uri + dbName;
  process.env.TEST_INSTITUTE_ID = TEST_INSTITUTE_ID.toString();

  const connection = await mongoose.createConnection(process.env.MONGODB_URI).asPromise();
  try {
    await connection.collection('institutes').insertOne({
      _id: TEST_INSTITUTE_ID,
      name: 'Test University',
      shortName: 'TEST',
      status: 'active',
      emailDomains: ['srmap.edu.in'],
      timezone: 'Asia/Kolkata',
      approvedAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  } finally {
    await connection.close();
  }

  console.log('MongoDB Memory Server started:', uri);
  console.log('Seeded test Institute:', TEST_INSTITUTE_ID.toString());
}