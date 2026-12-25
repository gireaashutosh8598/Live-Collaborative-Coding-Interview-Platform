import { useEffect, useRef, useState } from 'react';
import Editor from '@monaco-editor/react';
import { io } from 'socket.io-client';
import * as Y from 'yjs';

import { SOCKET_EVENTS } from '@platform/shared';

const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || 'http://127.0.0.1:3001';

function toUint8Array(value) {
  if (value instanceof Uint8Array) {
    return value;
  }
  if (value instanceof ArrayBuffer) {
    return new Uint8Array(value);
  }
  return new Uint8Array(value);
}

export default function CollaborativeEditor({
  roomCode,
  token,
  language,
  onCodeChange,
  onParticipantsChange,
  onPresence,
  onConnectionChange
}) {
  const documentRef = useRef(new Y.Doc());
  const socketRef = useRef(null);
  const joinedRef = useRef(false);
  const pendingUpdatesRef = useRef([]);
  const bindingCleanupRef = useRef(null);
  const [editor, setEditor] = useState(null);

  useEffect(() => {
    const document = documentRef.current;
    const socket = io(SOCKET_URL, {
      auth: { token },
      transports: ['websocket'],
      reconnection: true
    });
    socketRef.current = socket;

    const sendPendingUpdates = () => {
      if (!joinedRef.current) {
        return;
      }
      pendingUpdatesRef.current.splice(0).forEach((update) => {
        socket.emit(SOCKET_EVENTS.DOCUMENT_UPDATE, { roomCode, update });
      });
    };

    const joinRoom = () => {
      onConnectionChange('joining');
      socket.emit(SOCKET_EVENTS.ROOM_JOIN, { roomCode }, (result) => {
        if (!result?.ok) {
          joinedRef.current = false;
          onConnectionChange('error');
          return;
        }

        joinedRef.current = true;
        onParticipantsChange(result.participants || []);
        onConnectionChange('connected');
        sendPendingUpdates();
        socket.emit(SOCKET_EVENTS.DOCUMENT_SYNC_REQUEST, {
          roomCode,
          stateVector: Y.encodeStateVector(document)
        });
      });
    };

    const onDocumentSync = ({ update }) => {
      Y.applyUpdate(document, toUint8Array(update), 'remote');
    };
    const onDocumentUpdate = ({ update }) => {
      Y.applyUpdate(document, toUint8Array(update), 'remote');
    };
    const onDocumentChange = (update, origin) => {
      if (origin === 'remote') {
        return;
      }
      if (!joinedRef.current) {
        pendingUpdatesRef.current.push(update);
        return;
      }
      socket.emit(SOCKET_EVENTS.DOCUMENT_UPDATE, { roomCode, update });
    };
    const onParticipantJoined = (participant) => {
      onParticipantsChange((current) => [
        ...current.filter((item) => item.userId !== participant.userId),
        participant
      ]);
    };
    const onParticipantLeft = ({ userId }) => {
      onParticipantsChange((current) => current.filter((item) => item.userId !== userId));
    };

    document.on('update', onDocumentChange);
    socket.on('connect', () => {
      onConnectionChange('connected');
      joinRoom();
    });
    socket.on('disconnect', () => {
      joinedRef.current = false;
      onConnectionChange('disconnected');
    });
    socket.on('connect_error', () => {
      joinedRef.current = false;
      onConnectionChange('error');
    });
    socket.on(SOCKET_EVENTS.DOCUMENT_SYNC, onDocumentSync);
    socket.on(SOCKET_EVENTS.DOCUMENT_UPDATE, onDocumentUpdate);
    socket.on(SOCKET_EVENTS.PARTICIPANT_JOINED, onParticipantJoined);
    socket.on(SOCKET_EVENTS.PARTICIPANT_LEFT, onParticipantLeft);
    socket.on(SOCKET_EVENTS.PRESENCE_UPDATE, onPresence);

    return () => {
      document.off('update', onDocumentChange);
      socket.emit(SOCKET_EVENTS.ROOM_LEAVE, { roomCode });
      socket.disconnect();
      socketRef.current = null;
      joinedRef.current = false;
      bindingCleanupRef.current?.();
      bindingCleanupRef.current = null;
    };
  }, [onConnectionChange, onParticipantsChange, onPresence, roomCode, token]);

  function handleEditorMount(nextEditor) {
    setEditor(nextEditor);
    const model = nextEditor.getModel();
    const sharedText = documentRef.current.getText('code');
    let applyingRemoteChange = false;

    const syncEditor = () => {
      const nextValue = sharedText.toString();
      if (model.getValue() !== nextValue) {
        applyingRemoteChange = true;
        model.setValue(nextValue);
        applyingRemoteChange = false;
      }
      onCodeChange(nextValue);
    };

    sharedText.observe(syncEditor);
    syncEditor();
    const modelSubscription = model.onDidChangeContent((event) => {
      if (applyingRemoteChange) {
        return;
      }

      const changes = [...event.changes].sort((left, right) => right.rangeOffset - left.rangeOffset);
      documentRef.current.transact(() => {
        changes.forEach((change) => {
          if (change.rangeLength > 0) {
            sharedText.delete(change.rangeOffset, change.rangeLength);
          }
          if (change.text) {
            sharedText.insert(change.rangeOffset, change.text);
          }
        });
      }, 'local');
    });

    bindingCleanupRef.current = () => {
      sharedText.unobserve(syncEditor);
      modelSubscription.dispose();
    };
  }

  useEffect(() => {
    if (!editor) {
      return undefined;
    }

    const subscription = editor.onDidChangeCursorPosition((event) => {
      if (!joinedRef.current || !socketRef.current) {
        return;
      }
      socketRef.current.emit(SOCKET_EVENTS.PRESENCE_UPDATE, {
        cursor: {
          line: event.position.lineNumber,
          column: event.position.column
        },
        activity: 'editing'
      });
    });

    return () => subscription.dispose();
  }, [editor]);

  return (
    <Editor
      height="100%"
      language={language}
      theme="vs-dark"
      onMount={handleEditorMount}
      options={{
        automaticLayout: true,
        fontSize: 14,
        minimap: { enabled: false },
        padding: { top: 16 },
        scrollBeyondLastLine: false,
        smoothScrolling: true
      }}
    />
  );
}
