const http = require('http');
const Y = require('yjs');
const { Server } = require('socket.io');
const { io: createClient } = require('socket.io-client');

const { SOCKET_EVENTS } = require('@platform/shared');

const { registerSocketGateway } = require('./socketGateway');
const { createAccessToken } = require('./services/authService');

function once(emitter, event) {
  return new Promise((resolve) => emitter.once(event, resolve));
}

function createDocumentStore() {
  const documents = new Map();

  return {
    async findOne({ roomCode }) {
      return documents.get(roomCode) || null;
    },
    async findOneAndUpdate({ roomCode }, update) {
      const existing = documents.get(roomCode) || { roomCode, version: 0 };
      const next = { ...existing, ...update.$set, ...update.$setOnInsert };
      documents.set(roomCode, next);
      return next;
    }
  };
}

describe('authenticated Socket.IO collaboration', () => {
  const secret = 'socket-test-secret';
  const room = {
    _id: 'room-1',
    roomCode: 'ROOM1234',
    interviewerId: 'interviewer-1',
    candidateId: 'candidate-1',
    problemId: null,
    status: 'waiting',
    createdAt: new Date().toISOString(),
    startedAt: null,
    endedAt: null
  };
  const roomModel = {
    async findOne({ roomCode }) {
      return roomCode === room.roomCode ? room : null;
    }
  };
  let httpServer;
  let io;
  let gateway;
  let port;
  const clients = [];

  beforeAll(async () => {
    httpServer = http.createServer();
    io = new Server(httpServer, { transports: ['websocket'] });
    gateway = registerSocketGateway(io, {
      Room: roomModel,
      DocumentModel: createDocumentStore(),
      jwtSecret: secret,
      collaborationManager: undefined,
      logger: { error: jest.fn() }
    });

    await new Promise((resolve) => httpServer.listen(0, resolve));
    port = httpServer.address().port;
  });

  afterAll(async () => {
    clients.forEach((client) => client.close());
    await gateway.close();
    await new Promise((resolve) => io.close(resolve));
    await new Promise((resolve) => httpServer.close(resolve));
  });

  function connect(user) {
    const token = createAccessToken(user, secret);
    const client = createClient(`http://127.0.0.1:${port}`, {
      auth: { token },
      transports: ['websocket']
    });
    clients.push(client);
    return client;
  }

  test('authenticates room members and synchronizes incremental Yjs updates', async () => {
    const interviewer = connect({
      _id: 'interviewer-1',
      name: 'Interviewer',
      role: 'interviewer',
      email: 'interviewer@example.com'
    });
    const candidate = connect({
      _id: 'candidate-1',
      name: 'Candidate',
      role: 'candidate',
      email: 'candidate@example.com'
    });

    await Promise.all([once(interviewer, 'connect'), once(candidate, 'connect')]);
    const interviewerSync = once(interviewer, SOCKET_EVENTS.DOCUMENT_SYNC);
    const candidateSync = once(candidate, SOCKET_EVENTS.DOCUMENT_SYNC);
    const interviewerJoin = new Promise((resolve) => {
      interviewer.emit(SOCKET_EVENTS.ROOM_JOIN, { roomCode: room.roomCode }, resolve);
    });
    const candidateJoin = new Promise((resolve) => {
      candidate.emit(SOCKET_EVENTS.ROOM_JOIN, { roomCode: room.roomCode }, resolve);
    });
    const [interviewerResult, candidateResult] = await Promise.all([interviewerJoin, candidateJoin]);
    await Promise.all([interviewerSync, candidateSync]);

    expect(interviewerResult.ok).toBe(true);
    expect(candidateResult.ok).toBe(true);
    expect(interviewerResult.participants.length).toBeGreaterThanOrEqual(1);

    const editor = new Y.Doc();
    const updateReceived = once(candidate, SOCKET_EVENTS.DOCUMENT_UPDATE);
    editor.getText('code').insert(0, 'console.log("hello");');
    const update = Y.encodeStateAsUpdate(editor);
    const updateAck = new Promise((resolve) => {
      interviewer.emit(SOCKET_EVENTS.DOCUMENT_UPDATE, {
        roomCode: room.roomCode,
        update
      }, resolve);
    });

    const [broadcast, acknowledgement] = await Promise.all([updateReceived, updateAck]);
    const receiver = new Y.Doc();
    Y.applyUpdate(receiver, new Uint8Array(broadcast.update));

    expect(acknowledgement.ok).toBe(true);
    expect(receiver.getText('code').toString()).toBe('console.log("hello");');

    await gateway.manager.flush(room.roomCode);
  });

  test('rejects a socket without a token', async () => {
    const unauthenticated = createClient(`http://127.0.0.1:${port}`, {
      transports: ['websocket']
    });
    clients.push(unauthenticated);

    const error = await once(unauthenticated, 'connect_error');
    expect(error.message).toBe('Authentication required');
  });
});
