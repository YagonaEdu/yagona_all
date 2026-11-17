/* Student maths API (backend app `mathlab`, /api/v1/math/*). Texts come in one language. */
import { api } from "@/services/api/client";
import { activeLanguage } from "@/i18n";

function withLang(path) {
  const sep = path.includes("?") ? "&" : "?";
  return `${path}${sep}lang=${encodeURIComponent(activeLanguage())}`;
}

const enc = encodeURIComponent;

/** 403 «math_not_enabled»: the centre has not turned maths on for this student. */
export function isMathDisabled(error) {
  return error?.status === 403 && error?.payload?.code === "math_not_enabled";
}

export const getMathSummary = () => api.get(withLang("/math/summary"));
export const listMathCategories = () => api.get(withLang("/math/categories"));
export const getMathTopic = (slug) => api.get(withLang(`/math/topics/${enc(slug)}`));
export const getMathLesson = (slug) => api.get(withLang(`/math/lessons/${enc(slug)}`));

export const openMathLesson = (slug) => api.post(`/math/lessons/${enc(slug)}/open`, {});
export const addMathTime = (slug, seconds) => api.post(`/math/lessons/${enc(slug)}/time`, { seconds });
export const completeMathLesson = (slug) => api.post(`/math/lessons/${enc(slug)}/complete`, {});

export const checkMathExercise = (id, answer, giveUp = false) =>
  api.post(withLang(`/math/exercises/${enc(id)}/check`), { answer, give_up: giveUp });

export const submitMathQuiz = (slug, answers) =>
  api.post(withLang(`/math/lessons/${enc(slug)}/quiz`), { answers });
export const listMathQuizAttempts = (slug) => api.get(`/math/lessons/${enc(slug)}/quiz`);
