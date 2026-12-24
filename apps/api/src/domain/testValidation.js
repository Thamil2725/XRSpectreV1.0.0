import { z } from 'zod';

// ── Shared building blocks ──────────────────────────────────────────────

const id = z.string().trim().min(1).max(64);
const idList = z.array(id).max(500);
const nonEmptyIdList = idList.min(1);
const isoDatetime = z.string().refine((val) => !Number.isNaN(new Date(val).getTime()), 'Invalid ISO datetime string');

export const DIFFICULTIES = ['EASY', 'MEDIUM', 'HARD'];
export const QUESTION_TYPES = ['CODING', 'SUBJECTIVE'];
export const LANGUAGES = ['javascript', 'python', 'cpp', 'java', 'c'];
const PARAM_TYPES = ['int', 'int[]', 'long', 'long[]', 'double', 'double[]', 'String', 'String[]', 'boolean', 'boolean[]', 'char', 'char[]', 'int[][]', 'long[][]', 'double[][]', 'String[][]', 'boolean[][]', 'char[][]'];
const RETURN_TYPES = [...PARAM_TYPES, 'void'];

const CODE_LIMIT = 100_000; // 100 KB
const ANSWER_LIMIT = 50_000;
const TEXT_LIMIT = 100_000;

// ── Questions (test questions and pool questions share one shape) ──────

const testCaseSchema = z.object({
  input: z.string(),
  output: z.string(),
  isSample: z.boolean().optional().default(false),
});

// The function signature is turned into starter code and a stdin/stdout
// wrapper (utils/templateGenerator.js, utils/wrapperGenerator.js). An
// empty name means "no signature"; once a name is given, every parameter
// must be complete or the generated code would not compile.
const identifier = /^[A-Za-z_][A-Za-z0-9_]*$/;
const functionSignatureSchema = z.object({
  name: z.string().trim().max(64).optional(),
  returnType: z.string().max(20).optional(),
  params: z.array(z.object({
    name: z.string().trim().max(64).optional().default(''),
    type: z.string().max(20).optional().default(''),
  })).max(20).optional().default([]),
}).superRefine((sig, ctx) => {
  if (!sig.name) return;
  if (!identifier.test(sig.name)) {
    ctx.addIssue({ code: 'custom', path: ['name'], message: 'Function name must start with a letter or underscore and contain only letters, digits and underscores.' });
  }
  if (sig.returnType && !RETURN_TYPES.includes(sig.returnType)) {
    ctx.addIssue({ code: 'custom', path: ['returnType'], message: 'Unknown return type.' });
  }
  sig.params.forEach((p, i) => {
    if (!identifier.test(p.name)) {
      ctx.addIssue({ code: 'custom', path: ['params', i, 'name'], message: `Parameter ${i + 1} needs a valid name.` });
    }
    if (!PARAM_TYPES.includes(p.type)) {
      ctx.addIssue({ code: 'custom', path: ['params', i, 'type'], message: `Parameter ${i + 1} needs a type.` });
    }
  });
});

const questionFields = {
  title: z.string().trim().min(1).max(300),
  statement: z.string().min(1).max(TEXT_LIMIT),
  points: z.number().int().min(0).max(10_000),
  timeAllottedMinutes: z.number().int().min(1).max(24 * 60),
  difficulty: z.enum(DIFFICULTIES),
  constraints: z.array(z.string().max(2000)).max(100),
  type: z.enum(QUESTION_TYPES),
  modelAnswer: z.string().max(TEXT_LIMIT),
  timeLimitSecs: z.number().int().min(1).max(30),
  memoryLimitMB: z.number().int().min(32).max(1024),
  testCases: z.array(testCaseSchema).max(200),
  functionSignature: functionSignatureSchema,
};

// Creating: missing fields take the same defaults as the database.
export const questionCreateSchema = z.object({
  ...questionFields,
  points: questionFields.points.default(20),
  timeAllottedMinutes: questionFields.timeAllottedMinutes.default(20),
  difficulty: questionFields.difficulty.default('EASY'),
  constraints: questionFields.constraints.optional().default([]),
  type: questionFields.type.optional().default('CODING'),
  modelAnswer: questionFields.modelAnswer.optional(),
  timeLimitSecs: questionFields.timeLimitSecs.optional().default(5),
  memoryLimitMB: questionFields.memoryLimitMB.optional().default(256),
  testCases: questionFields.testCases.optional().default([]),
  functionSignature: questionFields.functionSignature.optional(),
});

// Editing: every field is optional; test cases are only replaced when sent.
export const questionUpdateSchema = z.object(questionFields).partial();

export const poolQuestionCreateSchema = questionCreateSchema.extend({ categoryId: id });
export const poolQuestionUpdateSchema = questionUpdateSchema.extend({ categoryId: id.optional() });

// ── Tests ───────────────────────────────────────────────────────────────

const poolSelectionFields = {
  questionSource: z.enum(['manual', 'pool']),
  selectedPoolIds: idList,
  questionsPerStudent: z.number().int().min(1).max(500),
  selectedCategoryIds: idList,
  selectedQuestionIds: z.array(id).max(5000),
  // Entries of the form "categoryId:count".
  questionsPerCategory: z.array(z.string().regex(/^[^:]{1,64}:\d{1,4}$/, 'Expected "categoryId:count".')).max(500),
};

const audienceFields = {
  institutionIds: nonEmptyIdList,
  departmentIds: nonEmptyIdList,
  batchIds: nonEmptyIdList,
  smartBatchId: id.optional().nullable(),
};

export const createTestSchema = z.object({
  title: z.string().trim().min(1).max(200),
  ...audienceFields,
  questionSource: poolSelectionFields.questionSource.optional().default('manual'),
  selectedPoolIds: poolSelectionFields.selectedPoolIds.optional().default([]),
  questionsPerStudent: poolSelectionFields.questionsPerStudent.optional(),
  selectedCategoryIds: poolSelectionFields.selectedCategoryIds.optional().default([]),
  selectedQuestionIds: poolSelectionFields.selectedQuestionIds.optional().default([]),
  questionsPerCategory: poolSelectionFields.questionsPerCategory.optional().default([]),
});

// Edit audience (and optionally title / question source) of a test. When
// questionSource is omitted the question configuration is left untouched.
export const updateAudienceSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  ...audienceFields,
  questionSource: poolSelectionFields.questionSource.optional(),
  selectedPoolIds: poolSelectionFields.selectedPoolIds.optional(),
  questionsPerStudent: poolSelectionFields.questionsPerStudent.optional(),
  selectedCategoryIds: poolSelectionFields.selectedCategoryIds.optional(),
  selectedQuestionIds: poolSelectionFields.selectedQuestionIds.optional(),
  questionsPerCategory: poolSelectionFields.questionsPerCategory.optional(),
});

export const scheduleTestSchema = z.object({
  startTime: isoDatetime,
  endTime: isoDatetime,
  durationMinutes: z.number().int().min(1).max(24 * 60).optional(),
  maxWarnings: z.number().int().min(0).max(10).optional(),
  securityEnabled: z.boolean().optional(),
});

export const reopenTestSchema = z.object({
  startTime: isoDatetime,
  endTime: isoDatetime,
  departmentIds: nonEmptyIdList,
  batchIds: nonEmptyIdList,
});

export const testShareSchema = z.object({
  userId: id,
  accessLevel: z.enum(['VIEW', 'EDIT']).optional().default('VIEW'),
});

export const testShareUpdateSchema = z.object({
  accessLevel: z.enum(['VIEW', 'EDIT']),
});

export const reopenAttemptSchema = z.object({
  studentId: id,
  startTime: isoDatetime,
  endTime: isoDatetime,
});

// ── Students taking a test ──────────────────────────────────────────────

const language = z.enum(LANGUAGES).nullable().optional();
const code = z.string().max(CODE_LIMIT, 'Code must be under 100 KB');
const answer = z.string().max(ANSWER_LIMIT, 'Answer must be under 50,000 characters');

export const submitCodeSchema = z.object({
  questionId: id,
  language,
  code: code.optional(),
  answer: answer.optional(),
}).refine((data) => data.code !== undefined || data.answer !== undefined, {
  message: 'Either code or answer must be provided.',
});

export const runCodeSchema = z.object({
  questionId: id,
  language,
  code: code.optional(),
  customInput: z.string().max(CODE_LIMIT, 'Custom input must be under 100 KB').optional(),
  answer: answer.optional(),
});

// Unsaved answers sent when a student leaves the exam page.
export const autoSubmitSchema = z.object({
  answers: z.array(z.object({
    questionId: id,
    language,
    code: z.string().max(CODE_LIMIT).optional(),
    answer: z.string().max(ANSWER_LIMIT).optional(),
  })).max(100).optional().default([]),
});
