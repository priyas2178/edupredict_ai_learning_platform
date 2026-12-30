const mongoose = require('mongoose');
const env = require('./env');

let memoryServer = null;

async function connectDB(uriOverride) {
  if (mongoose.connection.readyState === 1) {
    return { mode: memoryServer ? 'memory' : 'mongodb', uri: mongoose.connection.host };
  }

  const targetUri = uriOverride || env.mongodbUri;
  const isAtlas = targetUri.startsWith('mongodb+srv://');
  try {
    await mongoose.connect(targetUri, {
      serverSelectionTimeoutMS: isAtlas ? 10000 : 3000,
    });
    return { mode: isAtlas ? 'atlas' : 'mongodb', host: mongoose.connection.host };
  } catch (err) {
    if (!env.allowInMemoryFallback && !env.isTest) {
      throw new Error(
        `Failed to connect to MongoDB (${isAtlas ? 'Atlas' : 'local'}): ${err.message}. Check MONGODB_URI and Atlas Network Access.`
      );
    }
    const { MongoMemoryServer } = require('mongodb-memory-server');
    memoryServer = await MongoMemoryServer.create();
    const memUri = memoryServer.getUri();
    await mongoose.connect(memUri);
    return { mode: 'memory', host: '127.0.0.1' };
  }
}

async function disconnectDB() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
  }
}

module.exports = { connectDB, disconnectDB };
