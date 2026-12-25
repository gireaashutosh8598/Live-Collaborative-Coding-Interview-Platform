const request = require('supertest');

const { createApp } = require('./app');

describe('execution service API', () => {
  const config = {
    nodeEnv: 'test',
    serviceToken: 'service-secret',
    maxSourceBytes: 200000,
    maxInputBytes: 32768,
    maxOutputBytes: 65536
  };
  const runner = {
    execute: jest.fn(async (requestBody) => ({
      status: 'completed',
      passed: true,
      testResults: [{ id: requestBody.testCases[0].id, status: 'passed' }]
    }))
  };
  const app = createApp(config, { runner });

  beforeEach(() => runner.execute.mockClear());

  test('requires the private service token', async () => {
    const response = await request(app)
      .post('/internal/executions')
      .send({ language: 'javascript', source: 'console.log(1)', testCases: [] });

    expect(response.status).toBe(401);
  });

  test('validates execution requests before invoking the runner', async () => {
    const response = await request(app)
      .post('/internal/executions')
      .set('x-execution-token', config.serviceToken)
      .send({ language: 'ruby', source: 'puts(1)', testCases: [] });

    expect(response.status).toBe(400);
    expect(runner.execute).not.toHaveBeenCalled();
  });

  test('returns the runner result for an authenticated request', async () => {
    const response = await request(app)
      .post('/internal/executions')
      .set('x-execution-token', config.serviceToken)
      .send({
        language: 'javascript',
        source: 'console.log(1)',
        testCases: [{ id: 'sample-1', input: '', expectedOutput: '1' }]
      });

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('completed');
    expect(runner.execute).toHaveBeenCalledTimes(1);
  });
});
