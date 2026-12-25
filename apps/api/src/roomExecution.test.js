const request = require('supertest');

const { createApp } = require('./app');
const { createAccessToken } = require('./services/authService');

describe('room execution and notes', () => {
  const secret = 'execution-test-secret';
  const room = {
    _id: 'room-1',
    roomCode: 'ROOM1234',
    interviewerId: 'interviewer-1',
    candidateId: 'candidate-1',
    problemId: 'problem-1',
    status: 'active'
  };
  const problem = {
    _id: 'problem-1',
    title: 'Add numbers',
    description: 'Return the sum.',
    difficulty: 'easy',
    supportedLanguages: ['javascript'],
    constraints: [],
    sampleTestCases: [{ input: '1 2', expectedOutput: '3' }],
    evaluationTestCases: [{ input: '10 20', expectedOutput: '30' }],
    createdBy: 'interviewer-1'
  };
  const roomModel = { findOne: jest.fn(async () => room) };
  const problemModel = { findById: jest.fn(async () => problem) };
  const executionRecordModel = {
    create: jest.fn(async (attributes) => ({ _id: 'execution-1', ...attributes }))
  };
  const noteStore = { value: null };
  const noteModel = {
    findOne: jest.fn(async () => noteStore.value),
    findOneAndUpdate: jest.fn(async (_filter, update) => {
      noteStore.value = { _id: 'note-1', content: update.$set.content };
      return noteStore.value;
    })
  };
  const executionClient = jest.fn(async ({ testCases }) => ({
    status: 'completed',
    passed: true,
    durationMs: 12,
    testResults: testCases.map((testCase) => ({
      id: testCase.id,
      status: 'passed',
      actualOutput: testCase.expectedOutput,
      stderr: ''
    }))
  }));
  const app = createApp({
    nodeEnv: 'test',
    clientOrigin: 'http://localhost:5173',
    jsonBodyLimit: '1mb',
    jwtAccessSecret: secret,
    allowInterviewerRegistration: false
  }, {
    Room: roomModel,
    Problem: problemModel,
    ExecutionRecord: executionRecordModel,
    Note: noteModel,
    executionClient
  });
  const interviewerToken = createAccessToken({ _id: 'interviewer-1', name: 'Interviewer', role: 'interviewer', email: 'i@example.com' }, secret);
  const candidateToken = createAccessToken({ _id: 'candidate-1', name: 'Candidate', role: 'candidate', email: 'c@example.com' }, secret);

  test('runs sample cases and persists an execution record', async () => {
    const response = await request(app)
      .post('/api/v1/rooms/ROOM1234/execute')
      .set('Authorization', `Bearer ${candidateToken}`)
      .send({ language: 'javascript', source: 'console.log(3)', mode: 'run' });

    expect(response.status).toBe(200);
    expect(executionClient.mock.calls[0][0].testCases[0].input).toBe('1 2');
    expect(executionRecordModel.create).toHaveBeenCalledWith(expect.objectContaining({ roomId: 'room-1', userId: 'candidate-1' }));
  });

  test('uses private evaluation cases for submission and protects notes', async () => {
    const submission = await request(app)
      .post('/api/v1/rooms/ROOM1234/execute')
      .set('Authorization', `Bearer ${candidateToken}`)
      .send({ language: 'javascript', source: 'console.log(30)', mode: 'submit' });
    const saveNotes = await request(app)
      .put('/api/v1/rooms/ROOM1234/notes')
      .set('Authorization', `Bearer ${interviewerToken}`)
      .send({ content: 'Strong decomposition.' });
    const candidateNotes = await request(app)
      .get('/api/v1/rooms/ROOM1234/notes')
      .set('Authorization', `Bearer ${candidateToken}`);

    expect(submission.status).toBe(200);
    expect(executionClient.mock.calls.at(-1)[0].testCases[0].input).toBe('10 20');
    expect(saveNotes.status).toBe(200);
    expect(candidateNotes.status).toBe(403);
  });
});
