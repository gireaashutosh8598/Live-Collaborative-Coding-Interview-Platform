const request = require('supertest');

const { createApp } = require('./app');
const { createAccessToken } = require('./services/authService');

function createFakeProblemModel() {
  const problems = new Map();
  let nextId = 1;
  return {
    async create(attributes) {
      const problem = { _id: `problem-${nextId++}`, ...attributes, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
      problems.set(problem._id, problem);
      return problem;
    },
    async findById(id) { return problems.get(String(id)) || null; },
    find() { return Promise.resolve([...problems.values()]); }
  };
}

describe('interview problem API', () => {
  const secret = 'problem-test-secret';
  const problemModel = createFakeProblemModel();
  const app = createApp({
    nodeEnv: 'test',
    clientOrigin: 'http://localhost:5173',
    jsonBodyLimit: '1mb',
    jwtAccessSecret: secret,
    allowInterviewerRegistration: false
  }, { Problem: problemModel });
  const interviewerToken = createAccessToken({ _id: 'interviewer-1', name: 'Interviewer', role: 'interviewer', email: 'i@example.com' }, secret);
  const candidateToken = createAccessToken({ _id: 'candidate-1', name: 'Candidate', role: 'candidate', email: 'c@example.com' }, secret);

  test('creates a problem with public and private test cases', async () => {
    const response = await request(app)
      .post('/api/v1/problems')
      .set('Authorization', `Bearer ${interviewerToken}`)
      .send({
        title: 'Add numbers',
        description: 'Return the sum of two numbers.',
        difficulty: 'easy',
        supportedLanguages: ['javascript', 'cpp'],
        constraints: ['Inputs are integers.'],
        sampleTestCases: [{ input: '1 2', expectedOutput: '3' }],
        evaluationTestCases: [{ input: '10 20', expectedOutput: '30' }]
      });

    expect(response.status).toBe(201);
    expect(response.body.problem.evaluationTestCases).toHaveLength(1);
  });

  test('does not expose evaluation cases through the interviewer problem endpoint', async () => {
    const created = await request(app)
      .post('/api/v1/problems')
      .set('Authorization', `Bearer ${interviewerToken}`)
      .send({
        title: 'Multiply numbers',
        description: 'Return the product.',
        difficulty: 'medium',
        supportedLanguages: ['javascript'],
        sampleTestCases: [{ input: '2 3', expectedOutput: '6' }],
        evaluationTestCases: [{ input: '7 8', expectedOutput: '56' }]
      });

    const response = await request(app)
      .get(`/api/v1/problems/${created.body.problem.id}`)
      .set('Authorization', `Bearer ${interviewerToken}`);

    expect(response.status).toBe(200);
    expect(response.body.problem.sampleTestCases).toHaveLength(1);
    expect(response.body.problem.evaluationTestCases).toBeUndefined();
  });

  test('does not let a candidate enumerate problem records', async () => {
    const response = await request(app)
      .get('/api/v1/problems/problem-1')
      .set('Authorization', `Bearer ${candidateToken}`);

    expect(response.status).toBe(403);
  });
});
