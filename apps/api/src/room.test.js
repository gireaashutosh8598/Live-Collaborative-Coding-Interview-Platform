const request = require('supertest');

const { createApp } = require('./app');
const { createAccessToken } = require('./services/authService');

function createFakeRoomModel() {
  const rooms = [];
  let nextId = 1;

  return {
    async create(attributes) {
      const room = {
        _id: `room-${nextId++}`,
        ...attributes,
        createdAt: new Date().toISOString(),
        startedAt: null,
        endedAt: null,
        async save() {
          return this;
        }
      };
      rooms.push(room);
      return room;
    },
    async findOne({ roomCode }) {
      return rooms.find((room) => room.roomCode === roomCode) || null;
    }
  };
}

describe('interview room API', () => {
  const secret = 'test-secret';
  const roomModel = createFakeRoomModel();
  const sessionModel = {
    create: jest.fn(async (attributes) => ({ _id: 'session-1', ...attributes })),
    findOne: jest.fn(async () => null)
  };
  const app = createApp({
    nodeEnv: 'test',
    clientOrigin: 'http://localhost:5173',
    jsonBodyLimit: '1mb',
    jwtAccessSecret: secret,
    allowInterviewerRegistration: false
  }, { Room: roomModel, Session: sessionModel });

  const interviewerToken = createAccessToken({
    _id: 'interviewer-1',
    role: 'interviewer',
    email: 'interviewer@example.com'
  }, secret);
  const candidateToken = createAccessToken({
    _id: 'candidate-1',
    role: 'candidate',
    email: 'candidate@example.com'
  }, secret);
  const otherCandidateToken = createAccessToken({
    _id: 'candidate-2',
    role: 'candidate',
    email: 'other@example.com'
  }, secret);

  test('creates a waiting room with a one-time invitation token', async () => {
    const response = await request(app)
      .post('/api/v1/rooms')
      .set('Authorization', `Bearer ${interviewerToken}`)
      .send({});

    expect(response.status).toBe(201);
    expect(response.body.room).toMatchObject({
      interviewerId: 'interviewer-1',
      candidateId: null,
      status: 'waiting'
    });
    expect(response.body.room.inviteToken).toEqual(expect.any(String));
    expect(response.body.inviteUrl).toContain(response.body.room.roomCode);
    expect(response.body.room.inviteTokenHash).toBeUndefined();
  });

  test('joins the room with the invitation and prevents a second candidate', async () => {
    const created = await request(app)
      .post('/api/v1/rooms')
      .set('Authorization', `Bearer ${interviewerToken}`)
      .send({});
    const { room, inviteUrl } = created.body;
    const inviteToken = new URL(inviteUrl).searchParams.get('invite');

    const joined = await request(app)
      .post('/api/v1/rooms/join')
      .set('Authorization', `Bearer ${candidateToken}`)
      .send({ roomCode: room.roomCode, inviteToken });

    const secondCandidate = await request(app)
      .post('/api/v1/rooms/join')
      .set('Authorization', `Bearer ${otherCandidateToken}`)
      .send({ roomCode: room.roomCode, inviteToken });

    expect(joined.status).toBe(200);
    expect(joined.body.room.candidateId).toBe('candidate-1');
    expect(secondCandidate.status).toBe(409);
  });

  test('enforces room membership and interviewer-only lifecycle actions', async () => {
    const created = await request(app)
      .post('/api/v1/rooms')
      .set('Authorization', `Bearer ${interviewerToken}`)
      .send({});
    const { room } = created.body;

    const forbiddenRead = await request(app)
      .get(`/api/v1/rooms/${room.roomCode}`)
      .set('Authorization', `Bearer ${candidateToken}`);
    const forbiddenStart = await request(app)
      .post(`/api/v1/rooms/${room.roomCode}/start`)
      .set('Authorization', `Bearer ${candidateToken}`);
    const started = await request(app)
      .post(`/api/v1/rooms/${room.roomCode}/start`)
      .set('Authorization', `Bearer ${interviewerToken}`);

    expect(forbiddenRead.status).toBe(403);
    expect(forbiddenStart.status).toBe(403);
    expect(started.status).toBe(200);
    expect(started.body.room.status).toBe('active');
  });
});
