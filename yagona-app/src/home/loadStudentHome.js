import { getOptional, getOptionalList } from "../api";
import { loadSession, updateSession } from "../session";
import { buildHomeView, lessonsNeedingAttendance } from "./buildHomeView";
import { matchStudent } from "./matchStudent";

export async function loadStudentHome() {
  const session = (await loadSession()) || {};
  const meResult = await getOptional("/me", { tenant: false });
  if (meResult.error?.status === 401) throw meResult.error;
  const user = meResult.data || session.user || null;

  const tenantsResult = await getOptional("/me/tenants", { tenant: false });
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
  ]);

  const groupIds = new Set(
    enrollments.items.filter((item) => item.status === "active" || !item.status).map((item) => item.group),
  );
  const attendanceByLesson = {};
  let attendanceError = null;
  if (student?.id) {
    const needed = lessonsNeedingAttendance(new Date(), lessons.items, groupIds);
    const marks = await Promise.all(
      needed.map(async (lesson) => {
        const result = await getOptional(`/lessons/${lesson.id}/attendance`);
        return { id: lesson.id, result };
      }),
    );
    let attendanceFails = 0;
    let attendanceOk = 0;
    marks.forEach(({ id, result }) => {
      if (result.forbidden) return;
      if (result.error) {
        attendanceFails += 1;
        return;
      }
      attendanceOk += 1;
      const rows = Array.isArray(result.data) ? result.data : [];
      const mine = rows.find((row) => row.student === student.id);
      if (mine?.status) attendanceByLesson[id] = mine.status;
    });
    if (attendanceOk === 0 && attendanceFails > 0) {
      attendanceError = marks[0]?.result?.error;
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
