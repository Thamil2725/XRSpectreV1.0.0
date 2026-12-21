import { generateTemplates } from './templateGenerator.js';

// Turns validated question input (see utils/testValidation.js) into Prisma
// data. Test questions and pool questions share these columns.

const UPDATABLE_FIELDS = [
  'title', 'statement', 'points', 'timeAllottedMinutes', 'difficulty', 'constraints',
  'type', 'modelAnswer', 'timeLimitSecs', 'memoryLimitMB',
  'categoryId', // pool questions only; the test question schema strips it
];

function testCaseRows(testCases) {
  return testCases.map((tc, order) => ({
    input: tc.input,
    output: tc.output,
    isSample: tc.isSample,
    order,
  }));
}

export function questionCreateData(data) {
  const isCoding = data.type !== 'SUBJECTIVE';
  return {
    title: data.title,
    statement: data.statement,
    points: data.points,
    timeAllottedMinutes: data.timeAllottedMinutes,
    difficulty: data.difficulty,
    constraints: data.constraints,
    type: data.type,
    modelAnswer: isCoding ? undefined : data.modelAnswer,
    timeLimitSecs: data.timeLimitSecs,
    memoryLimitMB: data.memoryLimitMB,
    ...(data.functionSignature ? {
      functionSignature: data.functionSignature,
      functionTemplates: generateTemplates(data.functionSignature),
    } : {}),
    ...(isCoding && data.testCases.length > 0
      ? { testCases: { create: testCaseRows(data.testCases) } }
      : {}),
  };
}

export function questionUpdateData(data) {
  const update = {};
  for (const field of UPDATABLE_FIELDS) {
    if (data[field] !== undefined) update[field] = data[field];
  }
  if (data.functionSignature !== undefined) {
    update.functionSignature = data.functionSignature;
    update.functionTemplates = generateTemplates(data.functionSignature);
  }
  // Test cases are replaced inside the same update, so a failure cannot
  // leave the question without them.
  if (data.testCases) {
    update.testCases = { deleteMany: {}, create: testCaseRows(data.testCases) };
  }
  return update;
}
