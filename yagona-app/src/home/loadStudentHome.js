import { getOptional, getOptionalList } from "../api";
import { loadSession, updateSession } from "../session";
import { buildHomeView, lessonsNeedingAttendance } from "./buildHomeView";
import { matchStudent } from "./matchStudent";

export async function loadStudentHome() {
  const session = (await loadSession()) || {};
  // Both describe the account only, so they go out together: every round trip
  // counts when the phone reaches the server through a tunnel.
  const [meResult, tenantsResult] = await Promise.all([
    getOptional("/me", { tenant: false }),
    getOptional("/me/tenants", { tenant: false }),
  ]);
  if (meResult.error?.status === 401) throw meResult.error;
  const user = meResult.data || session.user || null;

  const memberships = Array.isArray(tenantsResult.data) ? tenantsResult.data : session.memberships || [];
  const tenantId = memberships.some((item) => item.tenant_id === session.tenantId)
    ? session.tenantId
    : memberships[0]?.tenant_id || null;
  await updateSession((latest) => ({
    user: user || latest.user,
    memberships,
    tenantId,
    studentId: tenantId === latest.tenantId ? latest.studentId : null,
  }));

  const query = user?.phone || user?.email || "";
  const studentsPath = query
    ? `/students?page_size=100&search=${encodeURIComponent(query)}`
    : "/students?page_size=100";
  const students = await getOptionalList(studentsPath);
  const student = matchStudent(students.items, user);

  await updateSession({ studentId: student?.id && tenantId ? student.id : null });

  const [
    groups,
    courses,
    rooms,
    staff,
    lessons,
    enrollments,
    invoices,
    subscriptions,
    plans,
    attendance,
  ] = await Promise.all([
    getOptionalList("/groups?page_size=100"),
    getOptionalList("/courses?page_size=100"),
    getOptionalList("/rooms?page_size=100"),
    // Students get 403 on /staff; real lessons carry teacher_name instead.
    session.demo ? getOptionalList("/staff?page_size=100") : Promise.resolve({ items: [], error: null }),
    getOptionalList("/lessons?page_size=100&ordering=-starts_at"),
    student
      ? getOptionalList(`/enrollments?student=${student.id}&page_size=100`)
      : Promise.resolve({ items: [], error: null }),
    student
      ? getOptionalList(`/invoices?student=${student.id}&page_size=100`)
      : Promise.resolve({ items: [], error: null }),
    student
      ? getOptionalList(`/subscriptions?student=${student.id}&page_size=100`)
      : Promise.resolve({ items: [], error: null }),
    getOptionalList("/plans?page_size=100"),
    // All of the student's marks in one request (the server returns only their
    // own rows) instead of one /lessons/<id>/attendance call per lesson.
    // StudyProvider reuses these rows, so they are not fetched twice.
    student
      ? getOptionalList(`/attendance?student=${student.id}&page_size=500`)
      : Promise.resolve({ items: [], error: null }),
  ]);

  const groupIds = new Set(
    enrollments.items.filter((item) => item.status === "active" || !item.status).map((item) => item.group),
  );
  const attendanceByLesson = {};
  let attendanceError = null;
  if (student?.id) {
    // Same lessons as before get a mark, so the home screen reads exactly as it did.
    const needed = new Set(lessonsNeedingAttendance(new Date(), lessons.items, groupIds).map((lesson) => lesson.id));
    if (attendance.error && !attendance.forbidden) {
      attendanceError = attendance.error;
    } else {
      attendance.items.forEach((row) => {
        if (row.student === student.id && row.status && needed.has(row.lesson)) {
          attendanceByLesson[row.lesson] = row.status;
        }
      });
    }
  }

  const sources = {
    now: new Date(),
    user,
    student,
    enrollments: enrollments.items,
    groups: groups.items,
    courses: courses.items,
    rooms: rooms.items,
    staff: staff.items,
    lessons: lessons.items,
    invoices: invoices.items,
    subscriptions: subscriptions.items,
    plans: plans.items,
    attendanceByLesson,
    // Full attendance history for StudyProvider (streak, stars); null when it was not loaded.
    attendance: student?.id && !attendance.error ? attendance.items : null,
    errors: {
      student: students.error,
      groups: groups.error,
      lessons: lessons.error,
      invoices: invoices.error,
      subscriptions: subscriptions.error,
      attendance: attendanceError,
    },
  };

  return {
    sources,
    view: buildHomeView(sources),
    tenantId,
    memberships,
  };
}
