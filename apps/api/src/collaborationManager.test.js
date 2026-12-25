const Y = require('yjs');

const { CollaborationManager } = require('./services/collaborationManager');

function createDocumentStore() {
  const documents = new Map();

  return {
    async findOne({ roomCode }) {
      return documents.get(roomCode) || null;
    },
    async findOneAndUpdate({ roomCode }, update) {
      const existing = documents.get(roomCode) || { roomCode, version: 0 };
      const next = {
        ...existing,
        ...update.$set,
        ...update.$setOnInsert
      };
      documents.set(roomCode, next);
      return next;
    }
  };
}

describe('collaboration manager', () => {
  test('merges concurrent Yjs updates and persists a compact snapshot', async () => {
    const store = createDocumentStore();
    const manager = new CollaborationManager({
      DocumentModel: store,
      flushDelayMs: 60_000,
      logger: { error: jest.fn() }
    });

    const base = new Y.Doc();
    base.getText('code').insert(0, 'base');
    const initialUpdate = Y.encodeStateAsUpdate(base);

    const firstClient = new Y.Doc();
    const secondClient = new Y.Doc();
    Y.applyUpdate(firstClient, initialUpdate);
    Y.applyUpdate(secondClient, initialUpdate);

    const firstUpdate = (() => {
      let update;
      firstClient.on('update', (value) => { update = value; });
      firstClient.getText('code').insert(4, '-one');
      return update;
    })();
    const secondUpdate = (() => {
      let update;
      secondClient.on('update', (value) => { update = value; });
      secondClient.getText('code').insert(4, '-two');
      return update;
    })();

    await manager.applyUpdate('ROOM1234', initialUpdate);
    await manager.applyUpdate('ROOM1234', firstUpdate);
    await manager.applyUpdate('ROOM1234', secondUpdate);
    await manager.flush('ROOM1234');

    const persisted = await store.findOne({ roomCode: 'ROOM1234' });
    expect(persisted.version).toBe(1);

    const restoredManager = new CollaborationManager({
      DocumentModel: store,
      flushDelayMs: 60_000,
      logger: { error: jest.fn() }
    });
    const restoredUpdate = await restoredManager.encodeFullState('ROOM1234');
    const restored = new Y.Doc();
    Y.applyUpdate(restored, restoredUpdate);

    const restoredCode = restored.getText('code').toString();
    expect(restoredCode).toContain('base-');
    expect(restoredCode).toContain('one');
    expect(restoredCode).toContain('two');

    await manager.close();
    await restoredManager.close();
  });
});
