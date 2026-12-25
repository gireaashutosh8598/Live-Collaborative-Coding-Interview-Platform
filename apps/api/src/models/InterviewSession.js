const mongoose = require('mongoose');

const participantSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    role: { type: String, enum: ['interviewer', 'candidate'], required: true },
    joinedAt: { type: Date, required: true },
    leftAt: { type: Date, default: null }
  },
  { _id: false }
);

const interviewSessionSchema = new mongoose.Schema(
  {
    roomId: { type: mongoose.Schema.Types.ObjectId, ref: 'InterviewRoom', required: true, index: true },
    participants: { type: [participantSchema], default: [] },
    status: { type: String, enum: ['active', 'completed', 'terminated'], required: true },
    startedAt: { type: Date, required: true },
    endedAt: { type: Date, default: null }
  },
  { timestamps: true, versionKey: false }
);

interviewSessionSchema.index({ roomId: 1, startedAt: -1 });

const InterviewSession = mongoose.models.InterviewSession
  || mongoose.model('InterviewSession', interviewSessionSchema);

module.exports = { InterviewSession };
