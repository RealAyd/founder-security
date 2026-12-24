import { findQuestion, question, type QuestionId } from './questions.ts';
import { AREA_IDS, AREAS, type Answer, type AreaId, type Context, type Gap, type Question, type Result, type Status } from './types.ts';

export type Answers = Partial<Record<QuestionId, Answer>>;

/** At or above this, a confirmed gap can cost the business its accounts, money or customer data. */
export const SERIOUS = 80;
/** "Not sure" is worth acting on, but slightly behind something we know is wrong. */
const UNSURE_FACTOR = 0.86;

export const questionsFor = (ids: readonly QuestionId[], ctx: Context): Question[] =>
  ids.map(question).filter((q) => !q.when || q.when(ctx));

export function gapFor(q: Question, answer: Answer): Gap | null {
  if (answer === q.good) return null;
  const certainty = answer === 'unsure' ? 'unsure' : 'confirmed';
  return { question: q, certainty, priority: Math.round(q.weight * (certainty === 'unsure' ? UNSURE_FACTOR : 1)) };
}

export const gapStatement = (gap: Gap) => (gap.certainty === 'unsure' ? gap.question.gap.unsure : gap.question.gap.problem);

function statusOf(area: AreaId, gaps: Gap[], answered: number): Status {
  if (!answered) return 'not_asked';
  // Answers can reveal a problem in an application but can never show that it is safe.
  if (area === 'application') return 'unverified';
  if (gaps.some((g) => g.certainty === 'confirmed' && g.question.weight >= SERIOUS)) return 'attention';
  return gaps.length ? 'improve' : 'good';
}

function summaryOf(area: AreaId, gaps: Gap[], answered: number): string {
  if (!answered) return 'Not covered by this check.';
  const confirmed = gaps.filter((g) => g.certainty === 'confirmed').length;
  const unsure = gaps.length - confirmed;
  const parts = [
    confirmed && `${confirmed} ${confirmed === 1 ? 'gap' : 'gaps'}`,
    unsure && `${unsure} ${unsure === 1 ? 'thing' : 'things'} to confirm`,
  ].filter(Boolean);
  if (area === 'application') {
    return parts.length ? `${parts.join(' and ')}. Only a technical review can confirm the rest.` : 'No gaps in your answers, but only a technical review can confirm it.';
  }
  return parts.length ? `${parts.join(' and ')}.` : 'Nothing in your answers needs action.';
}

export function evaluate(answers: Answers, ctx: Context, ids: readonly QuestionId[]): Result {
  const asked = questionsFor(ids, ctx).filter((q) => answers[q.id as QuestionId]);
  const gaps = asked
    .map((q) => gapFor(q, answers[q.id as QuestionId]!))
    .filter((g): g is Gap => g !== null)
    .sort((a, b) => b.priority - a.priority);

  return {
    areas: AREA_IDS.map((area) => {
      const inArea = gaps.filter((g) => g.question.area === area);
      const answered = asked.filter((q) => q.area === area).length;
      return { area, status: statusOf(area, inArea, answered), summary: summaryOf(area, inArea, answered), gaps: inArea, answered };
    }),
    gaps,
    top: gaps.slice(0, 3),
    strengths: asked.filter((q) => answers[q.id as QuestionId] === q.good),
    answered: asked.length,
  };
}

/** Accepts only known questions and answers, so stored or imported data can never smuggle in anything else. */
export function cleanAnswers(input: unknown): Answers {
  const out: Answers = {};
  if (!input || typeof input !== 'object') return out;
  for (const [id, value] of Object.entries(input)) {
    if (findQuestion(id) && (value === 'yes' || value === 'no' || value === 'unsure')) out[id as QuestionId] = value;
  }
  return out;
}

export { AREAS };
