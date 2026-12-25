const { SOCKET_EVENTS } = require('@platform/shared');
const { z } = require('zod');

const { CollaborativeDocument } = require('./models/CollaborativeDocument');
const { InterviewRoom } = require('./models/InterviewRoom');
const { verifyAccessToken } = require('./services/authService');
const { CollaborationManager, asUint8Array } = require('./services/collaborationManager');
const { canAccessRoom, serializeRoom } = require('./services/roomService');

const roomCodeSchema = z.string().trim().min(8).max(16);
const presenceSchema = z.object({
  cursor: z.object({ line: z.number().int().nonnegative(), column: z.number().int().nonnegative() }).optional(),
  selection: z.object({
    startLine: z.number().int().nonnegative(),
    startColumn: z.number().int().nonnegative(),
    endLine: z.number().int().nonnegative(),
    endColumn: z.number().int().nonnegative()
  }).optional(),
  activity: z.enum(['idle', 'editing', 'running']).optional()
}).strict();

const MAX_DOCUMENT_UPDATE_BYTES = 256 * 1024;

function respond(acknowledgement, payload) {
  if (typeof acknowledgement === 'function') {
    acknowledgement(payload);
  }
}

function fail(socket, acknowledgement, code, message) {
  const payload = { ok: false, error: { code, message } };
  respond(acknowledgement, payload);
  socket.emit(SOCKET_EVENTS.ROOM_ERROR, payload.error);
}

function participantFromSocket(socket) {
  const auth = socket.data.auth;
  return {
    connectionId: socket.id,
    userId: String(auth.sub),
    name: auth.name || auth.email,
    role: auth.role
  };
}

function registerSocketGateway(io, {
  Room = InterviewRoom,
  DocumentModel = CollaborativeDocument,
  jwtSecret,
  logger = console,
  collaborationManager
} = {}) {
  const manager = collaborationManager || new CollaborationManager({
    DocumentModel,
    logger
  });
  const participantsByRoom = new Map();
  const socketByMembership = new Map();

  io.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    if (typeof token !== 'string' || token.length === 0) {
      return next(new Error('Authentication required'));
    }

    try {
      socket.data.auth = verifyAccessToken(token, jwtSecret);
      return next();
    } catch (_error) {
      return next(new Error('Invalid or expired token'));
    }
  });

  async function findRoom(roomCode) {
    return Room.findOne({ roomCode: roomCode.toUpperCase() });
  }

  async function leaveSocket(socket, { replaced = false } = {}) {
    const roomCode = socket.data.roomCode;
    if (!roomCode) {
      return;
    }

    const roomParticipants = participantsByRoom.get(roomCode);
    if (roomParticipants) {
      roomParticipants.delete(socket.id);
      if (roomParticipants.size === 0) {
        participantsByRoom.delete(roomCode);
      }
    }

    const membershipKey = socket.data.membershipKey;
    if (membershipKey && socketByMembership.get(membershipKey) === socket) {
      socketByMembership.delete(membershipKey);
    }

    socket.leave(roomCode);
    socket.data.roomCode = null;
    socket.data.membershipKey = null;

    if (!replaced) {
      socket.to(roomCode).emit(SOCKET_EVENTS.PARTICIPANT_LEFT, {
        connectionId: socket.id,
        userId: String(socket.data.auth.sub)
      });
    }

    if (!participantsByRoom.has(roomCode)) {
      try {
        await manager.releaseRoom(roomCode);
      } catch (error) {
        logger.error(`Unable to release collaborative room ${roomCode}: ${error.message}`);
      }
    }
  }

  io.on('connection', (socket) => {
    socket.on(SOCKET_EVENTS.ROOM_JOIN, async (payload, acknowledgement) => {
      try {
        const roomCodeResult = roomCodeSchema.safeParse(payload?.roomCode);
        if (!roomCodeResult.success) {
          return fail(socket, acknowledgement, 'INVALID_ROOM_CODE', 'A valid room code is required');
        }

        const roomCode = roomCodeResult.data.toUpperCase();
        const room = await findRoom(roomCode);
        if (!room) {
          return fail(socket, acknowledgement, 'ROOM_NOT_FOUND', 'Room not found');
        }

        if (room.status === 'ended') {
          return fail(socket, acknowledgement, 'ROOM_ENDED', 'Room has ended');
        }

        if (!canAccessRoom(room, socket.data.auth)) {
          return fail(socket, acknowledgement, 'ROOM_FORBIDDEN', 'You are not a member of this room');
        }

        if (socket.data.roomCode && socket.data.roomCode !== roomCode) {
          await leaveSocket(socket);
        }

        const membershipKey = `${roomCode}:${socket.data.auth.sub}`;
        const previousSocket = socketByMembership.get(membershipKey);
        if (previousSocket && previousSocket !== socket) {
          previousSocket.emit(SOCKET_EVENTS.ROOM_ERROR, {
            code: 'DUPLICATE_CONNECTION',
            message: 'This room was opened in another connection'
          });
          await leaveSocket(previousSocket, { replaced: true });
        }

        await socket.join(roomCode);
        socket.data.roomCode = roomCode;
        socket.data.membershipKey = membershipKey;
        socketByMembership.set(membershipKey, socket);

        if (!participantsByRoom.has(roomCode)) {
          participantsByRoom.set(roomCode, new Map());
        }
        const roomParticipants = participantsByRoom.get(roomCode);
        const participant = participantFromSocket(socket);
        roomParticipants.set(socket.id, participant);

        const fullState = await manager.encodeFullState(roomCode);
        respond(acknowledgement, {
          ok: true,
          room: serializeRoom(room),
          participants: [...roomParticipants.values()]
        });
        socket.emit(SOCKET_EVENTS.DOCUMENT_SYNC, {
          roomCode,
          update: Buffer.from(fullState)
        });
        socket.to(roomCode).emit(SOCKET_EVENTS.PARTICIPANT_JOINED, participant);
      } catch (error) {
        logger.error(`Socket room join failed: ${error.message}`);
        fail(socket, acknowledgement, 'ROOM_JOIN_FAILED', 'Unable to join room');
      }
    });

    socket.on(SOCKET_EVENTS.ROOM_LEAVE, async (_payload, acknowledgement) => {
      await leaveSocket(socket);
      respond(acknowledgement, { ok: true });
    });

    socket.on(SOCKET_EVENTS.DOCUMENT_SYNC_REQUEST, async (payload, acknowledgement) => {
      try {
        if (!socket.data.roomCode || payload?.roomCode?.toUpperCase() !== socket.data.roomCode) {
          return fail(socket, acknowledgement, 'ROOM_REQUIRED', 'Join a room before syncing a document');
        }

        const stateVector = asUint8Array(payload.stateVector);
        if (stateVector.byteLength > MAX_DOCUMENT_UPDATE_BYTES) {
          return fail(socket, acknowledgement, 'PAYLOAD_TOO_LARGE', 'Document state vector is too large');
        }

        const update = await manager.encodeUpdate(socket.data.roomCode, stateVector);
        socket.emit(SOCKET_EVENTS.DOCUMENT_SYNC, {
          roomCode: socket.data.roomCode,
          update: Buffer.from(update)
        });
        respond(acknowledgement, { ok: true });
      } catch (error) {
        logger.error(`Document sync failed: ${error.message}`);
        fail(socket, acknowledgement, 'DOCUMENT_SYNC_FAILED', 'Unable to synchronize document');
      }
    });

    socket.on(SOCKET_EVENTS.DOCUMENT_UPDATE, async (payload, acknowledgement) => {
      try {
        if (!socket.data.roomCode || payload?.roomCode?.toUpperCase() !== socket.data.roomCode) {
          return fail(socket, acknowledgement, 'ROOM_REQUIRED', 'Join a room before editing');
        }

        const update = asUint8Array(payload.update);
        if (update.byteLength === 0 || update.byteLength > MAX_DOCUMENT_UPDATE_BYTES) {
          return fail(socket, acknowledgement, 'INVALID_UPDATE', 'Invalid document update size');
        }

        await manager.applyUpdate(socket.data.roomCode, update);
        socket.to(socket.data.roomCode).emit(SOCKET_EVENTS.DOCUMENT_UPDATE, {
          roomCode: socket.data.roomCode,
          update: Buffer.from(update)
        });
        respond(acknowledgement, { ok: true });
      } catch (error) {
        logger.error(`Document update failed: ${error.message}`);
        fail(socket, acknowledgement, 'DOCUMENT_UPDATE_FAILED', 'Unable to apply document update');
      }
    });

    socket.on(SOCKET_EVENTS.PRESENCE_UPDATE, (payload, acknowledgement) => {
      if (!socket.data.roomCode) {
        return fail(socket, acknowledgement, 'ROOM_REQUIRED', 'Join a room before sending presence');
      }

      const result = presenceSchema.safeParse(payload || {});
      if (!result.success) {
        return fail(socket, acknowledgement, 'INVALID_PRESENCE', 'Invalid presence payload');
      }

      socket.to(socket.data.roomCode).emit(SOCKET_EVENTS.PRESENCE_UPDATE, {
        ...result.data,
        connectionId: socket.id,
        userId: String(socket.data.auth.sub),
        name: socket.data.auth.name || socket.data.auth.email,
        role: socket.data.auth.role
      });
      respond(acknowledgement, { ok: true });
    });

    socket.on('disconnect', () => {
      leaveSocket(socket).catch((error) => {
        logger.error(`Socket cleanup failed: ${error.message}`);
      });
    });
  });

  return {
    manager,
    close: () => manager.close()
  };
}

module.exports = { registerSocketGateway };
