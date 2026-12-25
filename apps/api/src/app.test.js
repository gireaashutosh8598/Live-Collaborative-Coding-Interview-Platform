const request = require('supertest');

const { createApp } = require('./app');

describe('API foundation', () => {
  const app = createApp({
    nodeEnv: 'test',
    clientOrigin: 'http://localhost:5173',
    jsonBodyLimit: '1mb',
    jwtAccessSecret: 'test-secret',
    allowInterviewerRegistration: false
  });

  test('reports service health', async () => {
    const response = await request(app).get('/health');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      status: 'ok',
      service: 'api',
      environment: 'test'
    });
  });

  test('returns JSON for unknown routes', async () => {
    const response = await request(app).get('/missing-route');

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: 'Route not found' });
  });

  test('reports not ready before the database is connected', async () => {
    const response = await request(app).get('/ready');

    expect(response.status).toBe(503);
    expect(response.body).toEqual({ status: 'not_ready', service: 'api' });
  });
});
