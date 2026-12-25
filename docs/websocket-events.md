# Socket.IO event contract

Socket.IO connections authenticate with:

```javascript
io(API_URL, { auth: { token: accessToken } });
```

## Room events

| Event | Direction | Payload |
|---|---|---|
| `room:join` | client → server | `{ roomCode }` plus acknowledgement |
| `room:leave` | client → server | `{ roomCode }` plus acknowledgement |
| `room:error` | server → client | `{ code, message }` |
| `participant:joined` | server → room | participant identity and role |
| `participant:left` | server → room | connection and user identifiers |

## Document events

| Event | Direction | Payload |
|---|---|---|
| `document:sync:request` | client → server | `{ roomCode, stateVector: Uint8Array }` |
| `document:sync` | server → client | `{ roomCode, update: binary }` |
| `document:update` | both | `{ roomCode, update: binary }` |

The binary payloads are Yjs updates. They are incremental CRDT operations, not complete editor-text replacements.

## Presence

`presence:update` relays ephemeral cursor and activity data:

```javascript
{
  cursor: { line, column },
  activity: "idle" | "editing" | "running"
}
```

Presence is not persisted in MongoDB. Disconnect cleanup removes the participant from the room's active connection set.
