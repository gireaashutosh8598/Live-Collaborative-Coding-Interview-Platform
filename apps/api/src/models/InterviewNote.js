const mongoose = require('mongoose');

const interviewNoteSchema = new mongoose.Schema(
  {
    interviewerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    roomId: { type: mongoose.Schema.Types.ObjectId, ref: 'InterviewRoom', required: true },
    content: { type: String, maxlength: 20000, default: '' }
  },
  { timestamps: true, versionKey: false }
);

interviewNoteSchema.index({ roomId: 1, interviewerId: 1 }, { unique: true });

const InterviewNote = mongoose.models.InterviewNote
  || mongoose.model('InterviewNote', interviewNoteSchema);

module.exports = { InterviewNote };
