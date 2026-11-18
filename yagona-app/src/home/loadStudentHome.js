import { asList, batchGet, getOptionalList } from "../api";
import { loadSession, updateSession } from "../session";
import { buildHomeView, lessonsNeedingAttendance } from "./buildHomeView";
import { matchStudent } from "./matchStudent";

// Lists the home and study screens need that do not depend on who the student is.
const COMMON = {
  groups: "/groups?page_size=100",
  courses: "/courses?page_size=100",
  rooms: "/rooms?page_size=100",
  lessons: "/lessons?page_size=100&ordering=-starts_at",
  plans: "/plans?page_size=100",
  // StudyProvider's lists travel in the same round trip (see sources.study).
  homeworks: "/homeworks?page_size=100",
  materials: "/materials?status=published&page_size=100",
  inbox: "/notifications?page_size=50",
  unread: "/notifications/unread-count",
  guardians: "/guardians?page_size=50",
  vocabExams: "/vocab-exams?page_size=50",
};

function studentsPath(user) {
  const query = user?.phone || user?.email || "";
  return query ? `/students?page_size=100&search=${encodeURIComponent(query)}` : "/students?page_size=100";
}

// Through a slow tunnel every round trip costs about a second, so the home
// screen loads in two batches (POST /batch) instead of ~25 separate requests:
// 1) the account, the student search and every list that is the same for all
//    students; 2) the lists filtered by the student's id.
export async function loadStudentHome() {
  const session = (await loadSession()) || {};
  const names = Object.keys(COMMON);
  const firstPaths = ["/me", "/me/tenants", studentsPath(session.user), ...names.map((key) => COMMON[key])];
  const first = await batchGet(firstPaths);
  const [meResult, tenantsResult, studentsFirst] = first;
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

  // Rare: the saved center is gone or the account's phone changed. Then the
  // first batch asked for the wrong things; ask again with the right ones.
  let common = Object.fromEntries(names.map((key, index) => [key, first[index + 3]]));
  let students = asList(studentsFirst);
  if (tenantId !== session.tenantId) {
    const again = await batchGet([studentsPath(user), ...names.map((key) => COMMON[key])]);
    students = asList(again[0]);
    common = Object.fromEntries(names.map((key, index) => [key, again[index + 1]]));
  } else if (studentsPath(user) !== studentsPath(session.user)) {
    students = await getOptionalList(studentsPath(user));
  }
  const student = matchStudent(students.items, user);
  await updateSession({ studentId: student?.id && tenantId ? student.id : null });

  const empty = { items: [], error: null };
  const mine = student
    ? (
        await batchGet([
          `/enrollments?student=${student.id}&page_size=100`,
          `/invoices?student=${student.id}&page_size=100`,
          `/subscriptions?student=${student.id}&page_size=100`,
          // All of the student's marks at once (the server returns only their own rows).
          `/attendance?student=${student.id}&page_size=500`,
          `/student-guardians?student=${student.id}&page_size=50`,
        ])
      ).map(asList)
    : [empty, empty, empty, empty, empty];
  const [enrollments, invoices, subscriptions, attendance, links] = mine;

  const groups = asList(common.groups);
  const courses = asList(common.courses);
  const rooms = asList(common.rooms);
  const lessons = asList(common.lessons);
  const plans = asList(common.plans);
  // Students get 403 on /staff; real lessons carry teacher_name instead.
  const staff = session.demo ? await getOptionalList("/staff?page_size=100") : empty;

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
    // StudyProvider's first load uses these instead of asking the server again.
    study: {
      homeworks: asList(common.homeworks),
      materials: asList(common.materials),
      inbox: asList(common.inbox),
      unread: common.unread,
      links: student ? links : empty,
      guardians: asList(common.guardians),
      vocabExams: asList(common.vocabExams),
    },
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
