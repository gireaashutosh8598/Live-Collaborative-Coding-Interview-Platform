const mongoose = require('mongoose');

const executionRecordSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    roomId: { type: mongoose.Schema.Types.ObjectId, ref: 'InterviewRoom', required: true, index: true },
    language: { type: String, enum: ['javascript', 'cpp'], required: true },
    status: { type: String, required: true },
    executionDurationMs: { type: Number, min: 0 },
    stdout: { type: String, maxlength: 65536, default: '' },
    stderr: { type: String, maxlength: 65536, default: '' },
    compilationError: { type: String, maxlength: 65536, default: '' },
    testResults: { type: mongoose.Schema.Types.Mixed, default: [] },
    sourceHash: { type: String, required: true },
    createdAt: { type: Date, default: Date.now, index: true }
  },
  { versionKey: false }
);

executionRecordSchema.index({ roomId: 1, createdAt: -1 });

const ExecutionRecord = mongoose.models.ExecutionRecord
  || mongoose.model('ExecutionRecord', executionRecordSchema);

module.exports = { ExecutionRecord };
