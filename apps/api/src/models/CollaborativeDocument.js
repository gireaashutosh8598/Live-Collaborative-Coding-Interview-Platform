const mongoose = require('mongoose');

const collaborativeDocumentSchema = new mongoose.Schema(
  {
    roomCode: {
      type: String,
      required: true,
      uppercase: true,
      trim: true
    },
    snapshot: {
      type: Buffer,
      required: true
    },
    stateVector: {
      type: Buffer,
      required: true
    },
    version: {
      type: Number,
      required: true,
      default: 0
    }
  },
  {
    timestamps: true,
    versionKey: false
  }
);

collaborativeDocumentSchema.index({ roomCode: 1 }, { unique: true });

const CollaborativeDocument = mongoose.models.CollaborativeDocument
  || mongoose.model('CollaborativeDocument', collaborativeDocumentSchema);

module.exports = { CollaborativeDocument };
