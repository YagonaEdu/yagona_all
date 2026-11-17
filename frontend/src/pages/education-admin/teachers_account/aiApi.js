import { t } from "@/i18n";
import { api } from "@/services/api/client";
import { buildQuery } from "@/services/api/paginate";

/* Yagona AI endpoints (backend app `ai`). The photo is sent once and never stored. */

export const AI_LANGUAGES = ["uz", "ru", "en"];
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_SIDE = 2000;
const SHRINK_ABOVE_BYTES = 1.5 * 1024 * 1024;

export function getAIStatus() {
  return api.get("/ai/status");
}

export function listNotebookChecks(params = {}) {
  return api.get(`/ai/notebook-checks${buildQuery({ page_size: 10, ...params })}`);
}

export function createNotebookCheck({ image, task, answerKey, maxScore, language, student, submission, group }) {
  const body = new FormData();
  if (image) body.append("image", image, image.name || "notebook.jpg");
  if (task) body.append("task", task);
  if (answerKey) body.append("answer_key", answerKey);
  if (maxScore) body.append("max_score", String(maxScore));
  if (language) body.append("language", language);
  if (student) body.append("student", student);
  if (submission) body.append("homework_submission", submission);
  if (group) body.append("group", group);
  return api.post("/ai/notebook-checks", body);
}

export function reviewNotebookCheck(id, { finalScore, comment, applyToHomework = true }) {
  return api.post(`/ai/notebook-checks/${id}/review`, {
    final_score: finalScore,
    teacher_comment: comment || "",
    apply_to_homework: applyToHomework,
  });
}

export function getWeakTopics(studentId, groupId) {
  return api.get(`/ai/students/${studentId}/weak-topics${groupId ? `?group=${groupId}` : ""}`);
}

/** A readable message for an AI error in the current language. */
export function aiErrorMessage(error) {
  if (error?.status === 429) return t("ai.err_throttled");
  const code = error?.payload?.code;
  if (code && String(code).startsWith("ai_")) {
    const text = t(`ai.err_${code}`);
    if (text !== `ai.err_${code}`) return text;
  }
  return error?.message || t("ai.err_ai_unavailable");
}

export function isSupportedImage(file) {
  return Boolean(file) && IMAGE_TYPES.includes(file.type);
}

/**
 * Phone photos are often 4–12 MB: shrink big ones to ≤2000 px JPEG before upload.
 * Small files and anything the browser cannot draw are sent as they are.
 */
export async function prepareImage(file) {
  if (!isSupportedImage(file) || file.size <= SHRINK_ABOVE_BYTES) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88));
    if (!blob || blob.size >= file.size) return file;
    const name = (file.name || "notebook").replace(/\.\w+$/, "") + ".jpg";
    return new File([blob], name, { type: "image/jpeg" });
  } catch {
    return file;
  }
}

export function formatScore(value) {
  if (value == null || value === "") return "—";
  const number = Number(value);
  return Number.isInteger(number) ? String(number) : number.toFixed(1);
}
