const Y = require('yjs');

function asUint8Array(value) {
  if (value instanceof Uint8Array) {
    return value;
  }

  if (Buffer.isBuffer(value)) {
    return new Uint8Array(value);
  }

  if (value instanceof ArrayBuffer) {
    return new Uint8Array(value);
  }

  if (Array.isArray(value)) {
    return Uint8Array.from(value);
  }

  throw new TypeError('Expected binary Yjs data');
}

function storedBinaryToUint8Array(value) {
  if (value == null) {
    return null;
  }

  if (Buffer.isBuffer(value)) {
    return new Uint8Array(value);
  }

  if (value.buffer instanceof ArrayBuffer) {
    return new Uint8Array(value.buffer, value.byteOffset || 0, value.byteLength);
  }

  return asUint8Array(value);
}

class CollaborationManager {
  constructor({ DocumentModel, flushDelayMs = 1000, logger = console }) {
    this.DocumentModel = DocumentModel;
    this.flushDelayMs = flushDelayMs;
    this.logger = logger;
    this.rooms = new Map();
  }

  async getRoom(roomCode) {
    const normalizedRoomCode = roomCode.toUpperCase();
    const current = this.rooms.get(normalizedRoomCode);
    if (current) {
      return current;
    }

    const doc = new Y.Doc();
    try {
      const stored = await this.DocumentModel.findOne({ roomCode: normalizedRoomCode });
      const snapshot = storedBinaryToUint8Array(stored?.snapshot);
      if (snapshot && snapshot.byteLength > 0) {
        Y.applyUpdate(doc, snapshot);
      }
    } catch (error) {
      this.logger.error(`Unable to load collaborative document ${normalizedRoomCode}: ${error.message}`);
    }

    const room = {
      doc,
      dirty: false,
      flushTimer: null,
      lastSequence: 0
    };
    this.rooms.set(normalizedRoomCode, room);
    return room;
  }

  async applyUpdate(roomCode, update) {
    const room = await this.getRoom(roomCode);
    Y.applyUpdate(room.doc, asUint8Array(update));
    room.dirty = true;
    this.scheduleFlush(roomCode);
  }

  async encodeUpdate(roomCode, stateVector) {
    const room = await this.getRoom(roomCode);
    return Y.encodeStateAsUpdate(room.doc, asUint8Array(stateVector));
  }

  async encodeFullState(roomCode) {
    const room = await this.getRoom(roomCode);
    return Y.encodeStateAsUpdate(room.doc);
  }

  scheduleFlush(roomCode) {
    const room = this.rooms.get(roomCode.toUpperCase());
    if (!room || room.flushTimer) {
      return;
    }

    room.flushTimer = setTimeout(() => {
      room.flushTimer = null;
      this.flush(roomCode).catch((error) => {
        this.logger.error(`Unable to persist collaborative document ${roomCode}: ${error.message}`);
      });
    }, this.flushDelayMs);

    room.flushTimer.unref?.();
  }

  async flush(roomCode) {
    const normalizedRoomCode = roomCode.toUpperCase();
    const room = this.rooms.get(normalizedRoomCode);
    if (!room || !room.dirty) {
      return;
    }

    const snapshot = Buffer.from(Y.encodeStateAsUpdate(room.doc));
    const stateVector = Buffer.from(Y.encodeStateVector(room.doc));
    const current = await this.DocumentModel.findOne({ roomCode: normalizedRoomCode });
    const version = Number(current?.version || 0) + 1;

    await this.DocumentModel.findOneAndUpdate(
      { roomCode: normalizedRoomCode },
      {
        $set: {
          snapshot,
          stateVector,
          version,
          updatedAt: new Date()
        },
        $setOnInsert: {
          roomCode: normalizedRoomCode,
          createdAt: new Date()
        }
      },
      { upsert: true, new: true }
    );

    room.dirty = false;
    room.lastSequence += 1;
  }

  async releaseRoom(roomCode) {
    const normalizedRoomCode = roomCode.toUpperCase();
    const room = this.rooms.get(normalizedRoomCode);
    if (!room) {
      return;
    }

    if (room.flushTimer) {
      clearTimeout(room.flushTimer);
      room.flushTimer = null;
    }

    await this.flush(normalizedRoomCode);
    room.doc.destroy();
    this.rooms.delete(normalizedRoomCode);
  }

  async close() {
    for (const roomCode of this.rooms.keys()) {
      await this.releaseRoom(roomCode);
    }
  }
}

module.exports = {
  CollaborationManager,
  asUint8Array
};
