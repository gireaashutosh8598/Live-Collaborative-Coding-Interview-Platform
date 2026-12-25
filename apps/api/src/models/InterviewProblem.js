const mongoose = require('mongoose');

const testCaseSchema = new mongoose.Schema(
  {
    input: { type: String, required: true, maxlength: 32768 },
    expectedOutput: { type: String, required: true, maxlength: 65536 }
  },
  { _id: false }
);

const interviewProblemSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, required: true, maxlength: 20000 },
    difficulty: { type: String, enum: ['easy', 'medium', 'hard'], required: true },
    supportedLanguages: {
      type: [String],
      enum: ['javascript', 'cpp'],
      required: true,
      validate: [(values) => values.length > 0, 'At least one language is required']
    },
    constraints: { type: [String], default: [] },
    sampleTestCases: { type: [testCaseSchema], default: [] },
    evaluationTestCases: { type: [testCaseSchema], default: [] },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }
  },
  { timestamps: true, versionKey: false }
);

interviewProblemSchema.index({ createdBy: 1, createdAt: -1 });

const InterviewProblem = mongoose.models.InterviewProblem
  || mongoose.model('InterviewProblem', interviewProblemSchema);

module.exports = { InterviewProblem };
