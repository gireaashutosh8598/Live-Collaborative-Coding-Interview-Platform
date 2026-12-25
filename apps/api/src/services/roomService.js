const crypto = require('crypto');

function createRoomCode() {
  return crypto.randomBytes(5).toString('hex').toUpperCase();
}

function createInviteToken() {
  return crypto.randomBytes(32).toString('hex');
}

function hashInviteToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function sameId(left, right) {
  return left != null && right != null && String(left) === String(right);
}

function serializeRoom(room, { includeInviteToken = false, inviteToken } = {}) {
  const result = {
    id: String(room._id),
    roomCode: room.roomCode,
    interviewerId: String(room.interviewerId),
    candidateId: room.candidateId ? String(room.candidateId) : null,
    problemId: room.problemId ? String(room.problemId) : null,
    status: room.status,
    createdAt: room.createdAt,
    startedAt: room.startedAt,
    endedAt: room.endedAt
  };

  if (includeInviteToken) {
    result.inviteToken = inviteToken;
  }

  return result;
}

function canAccessRoom(room, auth) {
  return (auth.role === 'interviewer' && sameId(room.interviewerId, auth.sub))
    || (auth.role === 'candidate' && sameId(room.candidateId, auth.sub));
}

async function createUniqueRoom(Room, attributes) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      return await Room.create({
        ...attributes,
        roomCode: createRoomCode()
      });
    } catch (error) {
      if (error?.code !== 11000 || attempt === 4) {
        throw error;
      }
    }
  }

  throw new Error('Unable to create a unique room');
}

module.exports = {
  canAccessRoom,
  createInviteToken,
  createUniqueRoom,
  hashInviteToken,
  sameId,
  serializeRoom
};
