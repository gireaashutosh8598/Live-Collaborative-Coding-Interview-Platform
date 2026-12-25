const SOCKET_EVENTS = Object.freeze({
  ROOM_JOIN: 'room:join',
  ROOM_LEAVE: 'room:leave',
  PARTICIPANT_JOINED: 'participant:joined',
  PARTICIPANT_LEFT: 'participant:left',
  DOCUMENT_SYNC_REQUEST: 'document:sync:request',
  DOCUMENT_SYNC: 'document:sync',
  DOCUMENT_UPDATE: 'document:update',
  PRESENCE_UPDATE: 'presence:update',
  INTERVIEW_STARTED: 'interview:started',
  INTERVIEW_ENDED: 'interview:ended',
  EXECUTION_REQUEST: 'execution:request',
  EXECUTION_STATUS: 'execution:status',
  ROOM_ERROR: 'room:error'
});

const SUPPORTED_LANGUAGES = Object.freeze(['javascript', 'cpp']);
const ROOM_STATUSES = Object.freeze(['waiting', 'active', 'ended']);

module.exports = {
  ROOM_STATUSES,
  SOCKET_EVENTS,
  SUPPORTED_LANGUAGES
};
