import mongoose from 'mongoose';
import { config } from './environment';
import { logger } from '../utils/logger';

export async function connectDatabase(): Promise<void> {
  try {
    // Configure mongoose options with optimized connection pooling
    const options = {
      // Connection pool settings
      // Env-driven (9B.1): default 10 fits free/shared Atlas; set
      // MONGODB_MAX_POOL_SIZE=25 when M10 is purchased (9B.2 sweep item 5)
      maxPoolSize: config.MONGODB_MAX_POOL_SIZE,
      minPoolSize: 2,         // Minimum number of connections to maintain
      maxIdleTimeMS: 30000,   // Close idle connections after 30 seconds
      
      // Timeout settings
      serverSelectionTimeoutMS: 5000,  // Timeout for server selection
      socketTimeoutMS: 45000,          // Socket timeout
      connectTimeoutMS: 10000,         // Connection timeout
      
      // Retry settings
      retryWrites: true,      // Retry write operations
      retryReads: true,       // Retry read operations
      
      // Network settings
      family: 4,              // Use IPv4, skip trying IPv6
      
      // Other settings
      bufferCommands: false,  // Disable mongoose buffering
    };

    // Connect to MongoDB
    await mongoose.connect(config.MONGODB_URI, options);

    logger.info('✅ Connected to MongoDB with optimized connection pool', {
      maxPoolSize: options.maxPoolSize,
      minPoolSize: options.minPoolSize,
      maxIdleTimeMS: options.maxIdleTimeMS,
    });

    // Handle connection events
    mongoose.connection.on('error', (error) => {
      logger.error('MongoDB connection error:', error);
    });

    mongoose.connection.on('disconnected', () => {
      logger.warn('MongoDB disconnected');
    });

    mongoose.connection.on('reconnected', () => {
      logger.info('MongoDB reconnected');
    });

    // Shutdown (including SIGINT/SIGTERM) is owned by index.ts's graceful
    // drain, which closes the HTTP server first and then this connection —
    // a competing process.exit() here would cut off in-flight requests.

  } catch (error) {
    logger.error('Failed to connect to MongoDB:', error);
    throw error;
  }
}

export { mongoose };