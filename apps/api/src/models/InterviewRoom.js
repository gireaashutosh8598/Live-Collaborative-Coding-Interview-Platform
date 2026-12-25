const mongoose = require('mongoose');

const interviewRoomSchema = new mongoose.Schema(
  {
    roomCode: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      minlength: 8,
      maxlength: 16
    },
    interviewerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true
    },
    candidateId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true
    },
    problemId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'InterviewProblem',
      default: null
    },
    inviteTokenHash: {
      type: String,
      required: true,
      select: false
    },
    status: {
      type: String,
      enum: ['waiting', 'active', 'ended'],
      default: 'waiting',
      index: true
    },
    startedAt: {
      type: Date,
      default: null
    },
    endedAt: {
      type: Date,
      default: null
    }
  },
  {
    timestamps: true,
    versionKey: false
  }
);

interviewRoomSchema.index({ roomCode: 1 }, { unique: true });
interviewRoomSchema.index({ interviewerId: 1, createdAt: -1 });
interviewRoomSchema.index({ candidateId: 1, createdAt: -1 });

const InterviewRoom = mongoose.models.InterviewRoom
  || mongoose.model('InterviewRoom', interviewRoomSchema);

module.exports = { InterviewRoom };
