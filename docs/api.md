# REST API

The API base path is `/api/v1`. Protected endpoints use:

```text
Authorization: Bearer <access-token>
```

## Authentication

- `POST /auth/register` — register a candidate, or an interviewer when explicitly enabled
- `POST /auth/login` — return a short-lived access token
- `GET /auth/me` — return the authenticated profile

## Rooms

- `POST /rooms` — interviewer creates a room and receives its invitation URL
- `GET /rooms` — list rooms owned by the interviewer or assigned to the candidate
- `POST /rooms/join` — candidate joins with `roomCode` and `inviteToken`
- `GET /rooms/:roomCode` — read an authorized room
- `POST /rooms/:roomCode/start` — interviewer starts a room
- `POST /rooms/:roomCode/end` — interviewer ends a room
- `GET /rooms/:roomCode/problem` — read the assigned public problem
- `POST /rooms/:roomCode/execute` — run sample cases or submit private cases
- `GET /rooms/:roomCode/executions` — read authorized execution history
- `GET /rooms/:roomCode/session` — read the latest persisted session
- `GET /rooms/:roomCode/notes` — interviewer reads private notes
- `PUT /rooms/:roomCode/notes` — interviewer updates private notes

## Problems

- `POST /problems` — interviewer creates a problem
- `GET /problems` — interviewer lists owned problems
- `GET /problems/:problemId` — interviewer-owned public problem projection; candidates use their room endpoint

Private evaluation cases are never included by `GET /problems/:problemId`.

## Health

- `GET /health` — liveness endpoint
- `GET /ready` — returns `503` until MongoDB is connected
