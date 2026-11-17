import {
  endOfDay,
  firstName,
  isOnlineRoom,
  isSameDay,
  minutesBetween,
  staffName,
  staffPhone,
  startOfDay,
  startOfWeekMonday,
} from "./formatters";

const UNPAID = new Set(["issued", "partially_paid", "overdue"]);
const PRESENT_LIKE = new Set(["present", "late"]);

function indexById(items) {
  const map = new Map();
  (items || []).forEach((item) => map.set(item.id, item));
  return map;
}

function lessonDate(value) {
  return new Date(value);
}

export function buildHomeView({
  now = new Date(),
  user,
  student,
  enrollments,
  groups,
  courses,
  rooms,
  staff,
  lessons,
  invoices,
  subscriptions,
  plans,
  attendanceByLesson,
  errors,
}) {
  const groupMap = indexById(groups);
  const courseMap = indexById(courses);
  const roomMap = indexById(rooms);
  const staffMap = indexById(staff);
  const planMap = indexById(plans);
  const groupIds = new Set(
    (enrollments || [])
      .filter((item) => item.status === "active" || !item.status)
      .map((item) => item.group),
  );

  const inGroups = (lessons || [])
    .filter((lesson) => groupIds.has(lesson.group))
    .sort((a, b) => lessonDate(a.starts_at) - lessonDate(b.starts_at));
  const mine = inGroups.filter((lesson) => lesson.status !== "cancelled");
  const todayCancelled = inGroups.filter(
    (lesson) => lesson.status === "cancelled" && isSameDay(lessonDate(lesson.starts_at), now),
  );

  const current = mine.find(
    (lesson) => lessonDate(lesson.starts_at) <= now && now < lessonDate(lesson.ends_at),
  );
  const upcoming = mine.find((lesson) => lessonDate(lesson.starts_at) > now);
  const focus = current || upcoming;

  const displayName = student?.full_name || user?.name || user?.first_name || "";
  const groupsView = uniqueGroups(groupIds, groupMap, courseMap);

  return {
    studentId: student?.id || null,
    greetingName: firstName(displayName, ""),
    avatarName: displayName,
    errors: errors || {},
    nextLesson: buildLessonCard({
      now,
      current,
      upcoming,
      focus,
      mine,
      todayCancelled,
      groupMap,
      courseMap,
      roomMap,
      staffMap,
      attendanceByLesson,
      studentId: student?.id,
    }),
    payment: buildPayment(invoices, errors?.invoices),
    subscription: buildSubscription(subscriptions, planMap, errors?.subscriptions),
    week: mine.length ? buildWeek(now, mine, attendanceByLesson, student?.id) : null,
    attendance: buildAttendance(now, mine, attendanceByLesson, student?.id, errors?.attendance),
    groups: groupsView.length > 1 ? groupsView : [],
  };
}

function uniqueGroups(groupIds, groupMap, courseMap) {
  return [...groupIds]
    .map((id) => {
      const group = groupMap.get(id);
      if (!group) return null;
      const course = courseMap.get(group.course);
      return {
        id: group.id,
        name: group.name,
        courseName: course?.name || "",
      };
    })
    .filter(Boolean);
}

function decorateLesson(lesson, maps, now, attendanceByLesson, studentId) {
  if (!lesson) return null;
  const group = maps.groupMap.get(lesson.group);
  const course = group ? maps.courseMap.get(group.course) : null;
  const room = maps.roomMap.get(lesson.room);
  const teacher = maps.staffMap.get(lesson.teacher);
  const start = lessonDate(lesson.starts_at);
  const end = lessonDate(lesson.ends_at);
  const mark = studentId ? attendanceByLesson?.[lesson.id] : null;
  const live = start <= now && now < end;
  const startedAgo = live ? minutesBetween(start, now) : 0;
  return {
    id: lesson.id,
    courseName: course?.name || group?.name || "",
    groupName: group?.name || "",
    topic: lesson.topic || "",
    roomName: room?.name || lesson.room_name || "",
    online: isOnlineRoom(room?.name),
    teacherName: staffName(teacher) || lesson.teacher_name || "",
    teacherPhone: staffPhone(teacher),
    startsAt: start,
    endsAt: end,
    status: lesson.status,
    live,
    completed: lesson.status === "completed" || end <= now,
    startsInMin: live ? 0 : minutesBetween(now, start),
    remainingMin: live ? minutesBetween(now, end) : 0,
    leaveSoon: !live && minutesBetween(now, start) > 0 && minutesBetween(now, start) <= 15,
    attendanceStatus: mark || null,
    attendancePending: live && !mark,
    alreadyStarted: live && startedAgo >= 8 && !mark,
  };
}

function anotherToday(now, mine, focusId, maps) {
  const extra = mine.find(
    (lesson) =>
      lesson.id !== focusId &&
      isSameDay(lessonDate(lesson.starts_at), now) &&
      lessonDate(lesson.starts_at) > now,
  );
  if (!extra) return null;
  const group = maps.groupMap.get(extra.group);
  const course = group ? maps.courseMap.get(group.course) : null;
  return {
    id: extra.id,
    courseName: course?.name || group?.name || "",
    startsAt: lessonDate(extra.starts_at),
  };
}

function withExtras(payload, now, mine, maps) {
  const focusId = payload.lesson?.id;
  return {
    ...payload,
    anotherToday: focusId ? anotherToday(now, mine, focusId, maps) : null,
  };
}

function buildLessonCard({
  now,
  current,
  upcoming,
  focus,
  mine,
  todayCancelled,
  groupMap,
  courseMap,
  roomMap,
  staffMap,
  attendanceByLesson,
  studentId,
}) {
  const maps = { groupMap, courseMap, roomMap, staffMap };
  const upcomingToday = upcoming && isSameDay(lessonDate(upcoming.starts_at), now);
  const decorate = (lesson) => decorateLesson(lesson, maps, now, attendanceByLesson, studentId);

  if (current) {
    return withExtras({ kind: "live", lesson: decorate(current) }, now, mine, maps);
  }

  if (upcomingToday) {
    return withExtras({ kind: "upcoming", lesson: decorate(upcoming) }, now, mine, maps);
  }

  if (todayCancelled.length) {
    return withExtras(
      {
        kind: "cancelled",
        lesson: decorate(todayCancelled[0]),
        nextAfterCancel: upcoming ? decorate(upcoming) : null,
      },
      now,
      mine,
      maps,
    );
  }

  if (upcoming) {
    return withExtras({ kind: "later", lesson: decorate(upcoming) }, now, mine, maps);
  }

  if (focus) {
    return withExtras({ kind: "empty", lesson: decorate(focus) }, now, mine, maps);
  }

  return { kind: "empty", lesson: null, anotherToday: null };
}

function buildPayment(invoices, error) {
  if (error) return { error: true, invoice: null };
  const unpaid = (invoices || [])
    .filter((item) => UNPAID.has(item.status) && Number(item.balance ?? item.amount) > 0)
    .sort((a, b) => new Date(a.due_at) - new Date(b.due_at));
  if (!unpaid.length) return null;

  const overdue = unpaid.some((item) => item.status === "overdue" || new Date(item.due_at) < new Date());
  const total = unpaid.reduce((sum, item) => sum + Number(item.balance ?? item.amount), 0);
  const first = unpaid[0];
  return {
    error: false,
    overdue,
    total,
    currency: first.currency || "UZS",
    dueAt: new Date(first.due_at),
    count: unpaid.length,
  };
}

function buildSubscription(subscriptions, planMap, error) {
  if (error) return { error: true };
  const list = subscriptions || [];
  if (!list.length) return null;
  const active = list.find((item) => item.status === "active") || list[0];
  const plan = planMap.get(active.plan);
  const remaining = active.remaining_lessons;
  const total = active.total_lessons;
  const ended =
    active.status === "expired" || (active.ends_on && new Date(active.ends_on) < startOfDay(new Date()));
  const remainingCount = remaining == null ? null : Number(remaining);
  const endsOn = active.ends_on ? new Date(active.ends_on) : null;
  const weekAhead = new Date();
  weekAhead.setDate(weekAhead.getDate() + 7);
  const endingSoon = Boolean(endsOn && !ended && endsOn <= weekAhead);
  const lowLessons = remainingCount != null && remainingCount <= 2;
  return {
    error: false,
    name: plan?.name || "",
    billingType: plan?.billing_type || (total ? "lessons" : "monthly"),
    remaining: remainingCount,
    total: total == null ? null : Number(total),
    endsOn,
    status: ended ? "expired" : active.status,
    urgent: ended || lowLessons || endingSoon,
    endingSoon,
    lowLessons,
  };
}

function buildWeek(now, lessons, attendanceByLesson, studentId) {
  const start = startOfWeekMonday(now);
  const days = [];
  let weekCount = 0;
  let remaining = 0;

  for (let i = 0; i < 7; i += 1) {
    const day = new Date(start);
    day.setDate(start.getDate() + i);
    const dayLessons = lessons.filter((lesson) => isSameDay(lessonDate(lesson.starts_at), day));
    weekCount += dayLessons.length;
    remaining += dayLessons.filter((lesson) => lessonDate(lesson.starts_at) > now).length;
    const mark = dayLessons
      .map((lesson) => (studentId ? attendanceByLesson?.[lesson.id] : null))
      .find(Boolean);
    days.push({
      date: day,
      hasLesson: dayLessons.length > 0,
      attendance: mark || null,
      today: isSameDay(day, now),
    });
  }

  return { days, weekCount, remaining };
}

function buildAttendance(now, lessons, attendanceByLesson, studentId, error) {
  if (error) return { error: true };
  if (!studentId) return null;
  const monthLessons = lessons.filter((lesson) => {
    const start = lessonDate(lesson.starts_at);
    return start.getMonth() === now.getMonth() && start.getFullYear() === now.getFullYear() && start <= now;
  });
  if (!monthLessons.length) return null;

  let present = 0;
  let missed = 0;
  let marked = 0;
  monthLessons.forEach((lesson) => {
    const status = attendanceByLesson?.[lesson.id];
    if (!status) return;
    marked += 1;
    if (PRESENT_LIKE.has(status)) present += 1;
    if (status === "absent") missed += 1;
  });
  if (!marked) return null;

  const rate = present / marked;
  let tone = "good";
  if (rate < 0.7) tone = "critical";
  else if (rate < 0.85) tone = "warning";

  return {
    error: false,
    present,
    total: marked,
    missed,
    tone,
  };
}

export function lessonsNeedingAttendance(now, lessons, groupIds) {
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const weekStart = startOfWeekMonday(now);
  const weekEnd = endOfDay(new Date(weekStart.getTime() + 6 * 86400000));
  return (lessons || [])
    .filter((lesson) => groupIds.has(lesson.group) && lesson.status !== "cancelled")
    .filter((lesson) => {
      const start = lessonDate(lesson.starts_at);
      const inMonth = start >= monthStart && start <= now;
      const inWeek = start >= weekStart && start <= weekEnd;
      const live = start <= now && now < lessonDate(lesson.ends_at);
      return inMonth || inWeek || live;
    })
    .slice(0, 24);
}
