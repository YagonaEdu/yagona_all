import { digits } from "./formatters";

export function matchStudent(students, user) {
  if (!Array.isArray(students) || !user) return null;
  const phone = digits(user.phone);
  const email = String(user.email || "")
    .trim()
    .toLowerCase();

  const byPhone = phone
    ? students.find((item) => digits(item.phone) === phone)
    : null;
  if (byPhone) return byPhone;

  const byEmail = email
    ? students.find((item) => String(item.email || "").trim().toLowerCase() === email)
    : null;
  return byEmail || null;
}
