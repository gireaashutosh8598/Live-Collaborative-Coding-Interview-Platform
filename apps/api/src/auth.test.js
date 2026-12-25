const request = require('supertest');

const { createApp } = require('./app');

function createFakeUserModel() {
  const users = new Map();
  let nextId = 1;

  return {
    async findOne({ email }) {
      return [...users.values()].find((user) => user.email === email) || null;
    },
    async create(attributes) {
      const user = {
        _id: `user-${nextId++}`,
        ...attributes,
        createdAt: new Date().toISOString()
      };
      users.set(user._id, user);
      return user;
    },
    async findById(id) {
      return users.get(String(id)) || null;
    }
  };
}

describe('authentication API', () => {
  const userModel = createFakeUserModel();
  const app = createApp({
    nodeEnv: 'test',
    clientOrigin: 'http://localhost:5173',
    jsonBodyLimit: '1mb',
    jwtAccessSecret: 'test-secret',
    allowInterviewerRegistration: false
  }, { User: userModel });

  test('registers a candidate and returns an access token', async () => {
    const response = await request(app)
      .post('/api/v1/auth/register')
      .send({
        name: 'Candidate One',
        email: 'candidate@example.com',
        password: 'correct horse battery staple'
      });

    expect(response.status).toBe(201);
    expect(response.body.user).toMatchObject({
      name: 'Candidate One',
      email: 'candidate@example.com',
      role: 'candidate'
    });
    expect(response.body.user.passwordHash).toBeUndefined();
    expect(response.body.accessToken).toEqual(expect.any(String));
  });

  test('rejects duplicate email addresses', async () => {
    const response = await request(app)
      .post('/api/v1/auth/register')
      .send({
        name: 'Another Candidate',
        email: 'CANDIDATE@example.com',
        password: 'correct horse battery staple'
      });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: 'Email is already registered' });
  });

  test('logs in with valid credentials and reads the protected profile', async () => {
    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({
        email: 'candidate@example.com',
        password: 'correct horse battery staple'
      });

    expect(login.status).toBe(200);
    expect(login.body.accessToken).toEqual(expect.any(String));

    const profile = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${login.body.accessToken}`);

    expect(profile.status).toBe(200);
    expect(profile.body.user.email).toBe('candidate@example.com');
  });

  test('rejects invalid credentials and unauthenticated profile access', async () => {
    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'candidate@example.com', password: 'wrong-password' });

    const profile = await request(app).get('/api/v1/auth/me');

    expect(login.status).toBe(401);
    expect(profile.status).toBe(401);
  });

  test('does not allow interviewer self-registration unless explicitly enabled', async () => {
    const response = await request(app)
      .post('/api/v1/auth/register')
      .send({
        name: 'Interviewer One',
        email: 'interviewer@example.com',
        password: 'correct horse battery staple',
        role: 'interviewer'
      });

    expect(response.status).toBe(403);
  });
});
