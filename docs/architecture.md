# Architecture

## Runtime components

```text
React + Monaco
    | REST + Socket.IO
    v
Node.js API
    |-- JWT authentication and room authorization
    |-- Room, problem, note, session, and execution-record APIs
    |-- Authenticated collaboration gateway
    |-- In-memory Yjs room documents with coalesced snapshots
    |
    | private HTTP + service token
    v
Node.js execution service
    | Docker CLI
    v
Restricted per-test containers

MongoDB <--- API durable state and Yjs snapshots
```

## Collaboration data flow

The browser owns a Yjs `Y.Doc` containing `Y.Text("code")`. Monaco changes are translated into Yjs transactions. Yjs emits incremental binary updates, which are sent through the authenticated Socket.IO room. The API applies each update to the room document and broadcasts it to other participants. Concurrent updates are merged by Yjs rather than replacing the whole editor value.

When a room is loaded, the collaboration manager restores the latest MongoDB snapshot. Updates are coalesced for one second before a snapshot and state vector are persisted, so MongoDB does not receive one document per keystroke. When the last connection leaves, the manager flushes the room before releasing the in-memory document.

Socket reconnects rejoin the authorized room and request a state-vector delta. Receiving a full or incremental Yjs update is idempotent, so a reconnecting client can safely merge the latest server state with local operations.

## Authorization boundary

JWTs are checked during the Socket.IO handshake and on every REST route. A room join requires the authenticated user to be the interviewer owner or the candidate assigned by the invitation workflow. Interviewer-only operations include room lifecycle changes, problem creation, and private notes.

Invitation tokens are returned only at room creation and stored as SHA-256 hashes. Private evaluation test cases are omitted from public problem responses; the API selects them server-side for Submit requests.

## Execution boundary

The API never runs submitted source. It sends a narrow, authenticated request to the private execution service. The execution service accepts only `javascript` and `cpp`, administrator-controlled image names, source/test-case size limits, and a small test-case count.

Each job uses a temporary read-only bind mount and Docker settings for disabled networking, CPU/memory/process limits, a read-only root, a bounded temporary filesystem, dropped capabilities, `no-new-privileges`, non-root execution, output caps, timeouts, and cleanup. Docker isolation is treated as a security layer rather than an absolute security guarantee. Production should place the execution service on a dedicated host and pin image digests.

## Scaling boundary

The current collaboration coordinator is single-instance: a room's Yjs document lives in one API process. Horizontal scaling requires sticky room routing or a shared Socket.IO/Yjs coordinator. That is intentionally not hidden behind an untested infrastructure dependency in this first implementation.
