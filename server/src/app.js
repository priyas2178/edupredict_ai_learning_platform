const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const cookieParser = require('cookie-parser');
const morgan = require('morgan');
const swaggerUi = require('swagger-ui-express');
const env = require('./config/env');
const apiRouter = require('./routes');
const { errorHandler, sanitizeRequest } = require('./middleware/auth');
const { sendError } = require('./utils/errors');
const openApiSpec = require('./config/openapi');

function createApp() {
  const app = express();

  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  const allowedOrigins = env.clientOrigin
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(new Error(`Origin '${origin}' not allowed by CORS policy.`));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    })
  );
  app.use(compression());
  app.use(cookieParser());
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true }));
  app.use(sanitizeRequest);
  if (!env.isTest) {
    app.use(morgan('dev'));
  }

  app.use('/uploads', express.static(path.resolve(__dirname, './uploads')));
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));
  app.use('/api/v1', apiRouter);

  app.use((req, res) => {
    return sendError(res, 404, 'NOT_FOUND', `Route '${req.method} ${req.originalUrl}' not found.`);
  });

  app.use(errorHandler);
  return app;
}

module.exports = createApp;
