const express = require('express');
const crypto = require('crypto');
const { z } = require('zod');

const { requireAuth, requireRole } = require('../middleware/auth');
const { serializeProblem } = require('../services/problemService');
const { executeCode: defaultExecutionClient } = require('../services/executionClient');
const {
  canAccessRoom,
  createInviteToken,
  createUniqueRoom,
  hashInviteToken,
  sameId,
  serializeRoom
} = require('../services/roomService');

const createRoomSchema = z.object({
  problemId: z.string().regex(/^[a-f\d]{24}$/i).optional()
});

const joinRoomSchema = z.object({
  roomCode: z.string().trim().min(8).max(16),
  inviteToken: z.string().trim().min(32).max(128)
});

const executionSchema = z.object({
  language: z.enum(['javascript', 'cpp']),
  source: z.string().min(1).max(200000),
  mode: z.enum(['run', 'submit']).default('run')
});

const noteSchema = z.object({
  content: z.string().max(20000)
});

function createRoomRouter({
  Room,
  Problem,
  ExecutionRecord,
  Note,
  Session,
  jwtSecret,
  clientOrigin,
  config,
  executionClient = defaultExecutionClient
}) {
  const router = express.Router();
  const authenticated = requireAuth({ jwtSecret });

  router.post('/', authenticated, requireRole('interviewer'), async (request, response, next) => {
    try {
      const result = createRoomSchema.safeParse(request.body || {});
      if (!result.success) {
        return response.status(400).json({
          error: 'Invalid request',
          details: result.error.flatten().fieldErrors
        });
      }

      if (result.data.problemId) {
        const problem = await Problem.findById(result.data.problemId);
        if (!problem) {
          return response.status(404).json({ error: 'Problem not found' });
        }
      }

      const inviteToken = createInviteToken();
      const room = await createUniqueRoom(Room, {
        interviewerId: request.auth.sub,
        candidateId: null,
        problemId: result.data.problemId || null,
        inviteTokenHash: hashInviteToken(inviteToken),
        status: 'waiting'
      });

      return response.status(201).json({
        room: serializeRoom(room, { includeInviteToken: true, inviteToken }),
        inviteUrl: `${clientOrigin}/rooms/${room.roomCode}?invite=${inviteToken}`
      });
    } catch (error) {
      return next(error);
    }
  });

  router.post('/join', authenticated, requireRole('candidate'), async (request, response, next) => {
    try {
      const result = joinRoomSchema.safeParse(request.body);
      if (!result.success) {
        return response.status(400).json({
          error: 'Invalid request',
          details: result.error.flatten().fieldErrors
        });
      }

      const roomQuery = Room.findOne({ roomCode: result.data.roomCode.toUpperCase() });
      const room = roomQuery && typeof roomQuery.select === 'function'
        ? await roomQuery.select('+inviteTokenHash')
        : await roomQuery;
      if (!room) {
        return response.status(404).json({ error: 'Room not found' });
      }

      if (room.status === 'ended') {
        return response.status(409).json({ error: 'Room has ended' });
      }

      const tokenMatches = hashInviteToken(result.data.inviteToken) === room.inviteTokenHash;
      if (!tokenMatches) {
        return response.status(403).json({ error: 'Invalid room invitation' });
      }

      if (room.candidateId && !sameId(room.candidateId, request.auth.sub)) {
        return response.status(409).json({ error: 'Room already has a candidate' });
      }

      if (!room.candidateId) {
        room.candidateId = request.auth.sub;
        await room.save();
      }

      return response.json({ room: serializeRoom(room) });
    } catch (error) {
      return next(error);
    }
  });

  router.get('/', authenticated, async (request, response, next) => {
    try {
      const filter = request.auth.role === 'interviewer'
        ? { interviewerId: request.auth.sub }
        : { candidateId: request.auth.sub };
      const query = Room.find(filter);
      const rooms = query && typeof query.sort === 'function'
        ? await query.sort({ createdAt: -1 }).limit(50)
        : await query;

      return response.json({ rooms: rooms.map((room) => serializeRoom(room)) });
    } catch (error) {
      return next(error);
    }
  });

  router.get('/:roomCode/problem', authenticated, async (request, response, next) => {
    try {
      const room = await Room.findOne({ roomCode: request.params.roomCode.toUpperCase() });
      if (!room) {
        return response.status(404).json({ error: 'Room not found' });
      }
      if (!canAccessRoom(room, request.auth)) {
        return response.status(403).json({ error: 'You are not a member of this room' });
      }
      if (!room.problemId) {
        return response.status(404).json({ error: 'No problem is assigned to this room' });
      }

      const problem = await Problem.findById(room.problemId);
      if (!problem) {
        return response.status(404).json({ error: 'Problem not found' });
      }
      return response.json({ problem: serializeProblem(problem) });
    } catch (error) {
      return next(error);
    }
  });

  router.post('/:roomCode/execute', authenticated, async (request, response, next) => {
    try {
      const result = executionSchema.safeParse(request.body);
      if (!result.success) {
        return response.status(400).json({
          error: 'Invalid execution request',
          details: result.error.flatten().fieldErrors
        });
      }

      const room = await Room.findOne({ roomCode: request.params.roomCode.toUpperCase() });
      if (!room) {
        return response.status(404).json({ error: 'Room not found' });
      }
      if (!canAccessRoom(room, request.auth)) {
        return response.status(403).json({ error: 'You are not a member of this room' });
      }
      if (room.status === 'ended') {
        return response.status(409).json({ error: 'Room has ended' });
      }
      if (request.auth.role === 'candidate' && room.status !== 'active') {
        return response.status(409).json({ error: 'The interview has not started' });
      }
      if (!room.problemId) {
        return response.status(400).json({ error: 'No problem is assigned to this room' });
      }

      const problem = await Problem.findById(room.problemId);
      if (!problem) {
        return response.status(404).json({ error: 'Problem not found' });
      }
      if (!problem.supportedLanguages.includes(result.data.language)) {
        return response.status(400).json({ error: 'Language is not supported by this problem' });
      }

      const sourceTestCases = result.data.mode === 'submit'
        ? problem.evaluationTestCases
        : problem.sampleTestCases;
      const testCases = sourceTestCases.map((testCase, index) => ({
        id: `${result.data.mode}-${index + 1}`,
        input: testCase.input,
        expectedOutput: testCase.expectedOutput
      }));
      if (testCases.length === 0) {
        return response.status(400).json({ error: 'No test cases are configured for this problem' });
      }

      const execution = await executionClient({
        config,
        language: result.data.language,
        source: result.data.source,
        testCases
      });
      const stdout = execution.testResults?.map((item) => item.actualOutput || '').join('\n') || '';
      const stderr = execution.testResults?.map((item) => item.stderr || '').filter(Boolean).join('\n') || '';
      const compilationError = execution.status === 'compilation_error' ? stderr : '';
      const record = await ExecutionRecord.create({
        userId: request.auth.sub,
        roomId: room._id,
        language: result.data.language,
        status: execution.status,
        executionDurationMs: execution.durationMs,
        stdout,
        stderr,
        compilationError,
        testResults: execution.testResults || [],
        sourceHash: crypto.createHash('sha256').update(result.data.source).digest('hex')
      });

      return response.json({
        recordId: String(record._id),
        mode: result.data.mode,
        execution
      });
    } catch (error) {
      return next(error);
    }
  });

  router.get('/:roomCode/notes', authenticated, requireRole('interviewer'), async (request, response, next) => {
    try {
      const room = await Room.findOne({ roomCode: request.params.roomCode.toUpperCase() });
      if (!room) return response.status(404).json({ error: 'Room not found' });
      if (!sameId(room.interviewerId, request.auth.sub)) {
        return response.status(403).json({ error: 'You do not own this room' });
      }
      const note = await Note.findOne({ roomId: room._id, interviewerId: request.auth.sub });
      return response.json({ notes: note?.content || '' });
    } catch (error) {
      return next(error);
    }
  });

  router.put('/:roomCode/notes', authenticated, requireRole('interviewer'), async (request, response, next) => {
    try {
      const result = noteSchema.safeParse(request.body);
      if (!result.success) {
        return response.status(400).json({ error: 'Invalid notes', details: result.error.flatten().fieldErrors });
      }
      const room = await Room.findOne({ roomCode: request.params.roomCode.toUpperCase() });
      if (!room) return response.status(404).json({ error: 'Room not found' });
      if (!sameId(room.interviewerId, request.auth.sub)) {
        return response.status(403).json({ error: 'You do not own this room' });
      }
      const note = await Note.findOneAndUpdate(
        { roomId: room._id, interviewerId: request.auth.sub },
        { $set: { content: result.data.content }, $setOnInsert: { roomId: room._id, interviewerId: request.auth.sub } },
        { upsert: true, new: true }
      );
      return response.json({ notes: note.content });
    } catch (error) {
      return next(error);
    }
  });

  router.get('/:roomCode/executions', authenticated, async (request, response, next) => {
    try {
      const room = await Room.findOne({ roomCode: request.params.roomCode.toUpperCase() });
      if (!room) return response.status(404).json({ error: 'Room not found' });
      if (!canAccessRoom(room, request.auth)) {
        return response.status(403).json({ error: 'You are not a member of this room' });
      }

      const filter = { roomId: room._id };
      if (request.auth.role === 'candidate') filter.userId = request.auth.sub;
      const query = ExecutionRecord.find(filter);
      const records = query && typeof query.sort === 'function'
        ? await query.sort({ createdAt: -1 }).limit(100)
        : await query;
      return response.json({ executions: records });
    } catch (error) {
      return next(error);
    }
  });

  router.get('/:roomCode/session', authenticated, async (request, response, next) => {
    try {
      const room = await Room.findOne({ roomCode: request.params.roomCode.toUpperCase() });
      if (!room) return response.status(404).json({ error: 'Room not found' });
      if (!canAccessRoom(room, request.auth)) {
        return response.status(403).json({ error: 'You are not a member of this room' });
      }
      const query = Session.findOne({ roomId: room._id });
      const session = query && typeof query.sort === 'function'
        ? await query.sort({ startedAt: -1 })
        : await query;
      return response.json({ session: session || null });
    } catch (error) {
      return next(error);
    }
  });

  router.get('/:roomCode', authenticated, async (request, response, next) => {
    try {
      const room = await Room.findOne({ roomCode: request.params.roomCode.toUpperCase() });
      if (!room) {
        return response.status(404).json({ error: 'Room not found' });
      }

      if (!canAccessRoom(room, request.auth)) {
        return response.status(403).json({ error: 'You are not a member of this room' });
      }

      return response.json({ room: serializeRoom(room) });
    } catch (error) {
      return next(error);
    }
  });

  router.post('/:roomCode/start', authenticated, requireRole('interviewer'), async (request, response, next) => {
    try {
      const room = await Room.findOne({ roomCode: request.params.roomCode.toUpperCase() });
      if (!room) {
        return response.status(404).json({ error: 'Room not found' });
      }

      if (!sameId(room.interviewerId, request.auth.sub)) {
        return response.status(403).json({ error: 'You do not own this room' });
      }

      if (room.status !== 'waiting') {
        return response.status(409).json({ error: 'Room cannot be started from its current state' });
      }

      room.status = 'active';
      room.startedAt = new Date();
      await room.save();
      if (Session) {
        const participants = [{
          userId: room.interviewerId,
          role: 'interviewer',
          joinedAt: room.startedAt
        }];
        if (room.candidateId) {
          participants.push({ userId: room.candidateId, role: 'candidate', joinedAt: room.startedAt });
        }
        await Session.create({
          roomId: room._id,
          participants,
          status: 'active',
          startedAt: room.startedAt
        });
      }
      return response.json({ room: serializeRoom(room) });
    } catch (error) {
      return next(error);
    }
  });

  router.post('/:roomCode/end', authenticated, requireRole('interviewer'), async (request, response, next) => {
    try {
      const room = await Room.findOne({ roomCode: request.params.roomCode.toUpperCase() });
      if (!room) {
        return response.status(404).json({ error: 'Room not found' });
      }

      if (!sameId(room.interviewerId, request.auth.sub)) {
        return response.status(403).json({ error: 'You do not own this room' });
      }

      if (room.status === 'ended') {
        return response.status(409).json({ error: 'Room has already ended' });
      }

      room.status = 'ended';
      room.endedAt = new Date();
      await room.save();
      if (Session) {
        const sessionQuery = Session.findOne({ roomId: room._id, status: 'active' });
        const session = await sessionQuery;
        if (session) {
          session.status = 'completed';
          session.endedAt = room.endedAt;
          await session.save();
        }
      }
      return response.json({ room: serializeRoom(room) });
    } catch (error) {
      return next(error);
    }
  });

  return router;
}

module.exports = { createRoomRouter };
