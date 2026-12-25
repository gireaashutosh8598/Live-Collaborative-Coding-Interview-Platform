function serializeProblem(problem, { includeEvaluationCases = false } = {}) {
  const result = {
    id: String(problem._id),
    title: problem.title,
    description: problem.description,
    difficulty: problem.difficulty,
    supportedLanguages: problem.supportedLanguages,
    constraints: problem.constraints || [],
    sampleTestCases: problem.sampleTestCases || [],
    createdBy: String(problem.createdBy),
    createdAt: problem.createdAt,
    updatedAt: problem.updatedAt
  };

  if (includeEvaluationCases) {
    result.evaluationTestCases = problem.evaluationTestCases || [];
  }

  return result;
}

module.exports = { serializeProblem };
