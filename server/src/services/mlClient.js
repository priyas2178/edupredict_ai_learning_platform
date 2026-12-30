const axios = require('axios');
const env = require('../config/env');

function createClient() {
  return axios.create({
    baseURL: env.mlServiceUrl,
    timeout: 4000,
    headers: { 'X-Internal-Key': env.mlInternalApiKey },
  });
}

async function getHealth() {
  try {
    const client = createClient();
    const { data } = await client.get('/health', { timeout: 2000 });
    return { online: true, ...data };
  } catch (err) {
    return { online: false, error: err.message };
  }
}

async function predictOne(features) {
  const client = createClient();
  const { data } = await client.post('/predict', features);
  return data;
}

async function predictBatch(records) {
  const client = createClient();
  const { data } = await client.post('/predict/batch', { records });
  return data;
}

async function listModels() {
  const client = createClient();
  const { data } = await client.get('/models');
  return data;
}

async function activateModel(version) {
  const client = createClient();
  const { data } = await client.post(`/models/${encodeURIComponent(version)}/activate`);
  return data;
}

async function trainModel({ buffer, filename, seed = 42, dataSource = 'synthetic', activate = false }) {
  const form = new FormData();
  form.append('seed', String(seed));
  form.append('data_source', dataSource);
  form.append('activate', String(Boolean(activate)));
  if (buffer) {
    const blob = new Blob([buffer], { type: 'text/csv' });
    form.append('file', blob, filename || 'training.csv');
  }

  const response = await fetch(`${env.mlServiceUrl}/train`, {
    method: 'POST',
    headers: { 'X-Internal-Key': env.mlInternalApiKey },
    body: form,
    signal: AbortSignal.timeout(60000),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = new Error(payload?.detail || `ML training failed (${response.status})`);
    err.status = response.status;
    throw err;
  }
  return payload;
}

module.exports = {
  getHealth,
  predictOne,
  predictBatch,
  listModels,
  activateModel,
  trainModel,
};
