import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { levelInfo } from "./levels";
import { api, getOptional, getOptionalList } from "../api";
import { loadSession } from "../session";
import { buildAchievements, buildStreak, earnedStars, latestGrade } from "./progress";
import { useStudentHome } from "../home/StudentHomeProvider";
import { staffName } from "../home/formatters";
import {
  DEMO_ASSIGNMENTS,
  DEMO_COURSES,
  DEMO_EXAMS,
  DEMO_MATERIALS,
  DEMO_GROUP_GOAL,
  DEMO_NEW_GRADE,
  DEMO_NOTIFICATIONS,
  DEMO_PARENTS,
  DEMO_PRAISE,
  DEMO_STREAK,
  DEMO_STARS,
  DEMO_XP,
} from "./demo";

const StudyContext = createContext(null);
export const MISSION_STARS = 20;
export const QUIZ_STARS = 5;
const COURSE_COLORS = ["blue", "teal", "navy", "amber"];

function activeGroupIds(sources) {
  return new Set(
    (sources?.enrollments || [])
      .filter((item) => item.status === "active" || !item.status)
      .map((item) => item.group),
  );
}

export function buildCourses(sources) {
  if (!sources) return [];
  const ids = activeGroupIds(sources);
  const courses = new Map((sources.courses || []).map((item) => [item.id, item]));
  const staff = new Map((sources.staff || []).map((item) => [item.id, item]));
  const now = new Date();
  return (sources.groups || [])
    .filter((group) => ids.has(group.id))
    .map((group, index) => {
      const lessons = (sources.lessons || []).filter(
        (lesson) => lesson.group === group.id && lesson.status !== "cancelled",
      );
      const done = lessons.filter((lesson) => new Date(lesson.ends_at) <= now).length;
      const next = lessons
        .filter((lesson) => new Date(lesson.starts_at) > now)
        .sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at))[0];
      const teacherId = group.teacher || next?.teacher || lessons[0]?.teacher;
      const days = [...new Set(lessons.map((lesson) => new Date(lesson.starts_at).getDay()))]
        .sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7))
        .map((day) => WEEKDAYS[day])
        .join(", ");
      return {
        id: group.id,
        name: courses.get(group.course)?.name || group.name,
        groupName: group.name,
        days,
        // Students may not read /staff; lessons carry the teacher's name instead.
        teacherName:
          staffName(staff.get(teacherId)) || lessons.find((lesson) => lesson.teacher_name)?.teacher_name || "",
        progress: lessons.length ? done / lessons.length : 0,
        color: COURSE_COLORS[index % COURSE_COLORS.length],
        nextLesson: next ? new Date(next.starts_at) : null,
        modules: [],
      };
    });
}

const WEEKDAYS = ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];

function submissionStatus(submission) {
  if (!submission) return "new";
  if (submission.status === "graded") return "graded";
  if (submission.status === "submitted" || submission.status === "late") return "review";
  if (submission.status === "returned" || submission.teacher_feedback) return "rework";
  return "new";
}

// Newer backend: /homeworks already carries the student's own work in
// `my_submission`, plus files with signed download links.
function mapHomework(item, courseName) {
  const submission = item.my_submission;
  return {
    id: item.id,
    source: "homework",
    submissionId: submission?.id || null,
    title: item.title,
    courseName: item.course_name || courseName,
    topic: item.group_name || "",
    status: submissionStatus(submission),
    dueAt: item.due_at ? new Date(item.due_at) : null,
    submittedAt: submission?.submitted_at ? new Date(submission.submitted_at) : null,
    icon: "document-text-outline",
    description: item.description || "",
    maxScore: item.max_score,
    score: submission?.score ?? null,
    gradedAt: submission?.graded_at ? new Date(submission.graded_at) : null,
    feedback: submission?.feedback || "",
    link: "",
    files: (item.attachments || []).map((file) => ({
      name: file.title || file.original_name || "Файл",
      url: file.download_url || file.url,
      meta: "",
    })),
  };
}

function mapAssignment(item, submission, courseName) {
  return {
    id: item.id,
    title: item.title,
    courseName,
    topic: "",
    status: submissionStatus(submission),
    dueAt: item.due_at ? new Date(item.due_at) : null,
    submittedAt: submission?.submitted_at ? new Date(submission.submitted_at) : null,
    icon: "document-text-outline",
    description: [item.description, item.instructions].filter(Boolean).join("\n\n"),
    maxScore: item.max_score,
    score: submission?.score ?? null,
    feedback: submission?.teacher_feedback || "",
    link: item.link || "",
    files: item.attachment ? [{ name: String(item.attachment).split("/").pop(), url: item.attachment, meta: "" }] : [],
  };
}

export function StudyProvider({ children }) {
  const { sources, tenantId } = useStudentHome();
  const [state, setState] = useState({
    loading: true,
    // Demo content only for «Посмотреть демо без входа»; a real login shows
    // nothing but what the server sends.
    demo: false,
    attendance: [],
    parents: [],
    assignments: [],
    assignmentsDemo: false,
    materials: [],
    materialsDemo: false,
    notifications: [],
    notificationsDemo: false,
    unread: 0,
  });
  const [localSubmissions, setLocalSubmissions] = useState({});
  // Which `sources` object already had its prefetched study lists used.
  const usedStudy = useRef(null);

  const load = useCallback(async () => {
    if (!sources) return;
    const ids = activeGroupIds(sources);
    const courseNames = new Map((sources.courses || []).map((item) => [item.id, item.name]));
    const groupCourse = new Map((sources.groups || []).map((item) => [item.id, item.course]));
    const studentId = sources.student?.id;
    const demo = Boolean((await loadSession())?.demo);

    // The home loader brought these lists in its own round trip: use them the
    // first time for each new set of sources, ask the server on later reloads
    // (e.g. after handing in homework) so the data is never stale.
    const study = sources.study && usedStudy.current !== sources ? sources.study : null;
    if (study) usedStudy.current = sources;

    const [homeworks, materials, inbox, unread, attendance, links, guardians, vocabExams] = study
      ? [
          study.homeworks,
          study.materials,
          study.inbox,
          study.unread,
          { items: sources.attendance || [] },
          study.links,
          study.guardians,
          study.vocabExams,
        ]
      : await Promise.all([
      // The server already limits students to published work of their groups.
      getOptionalList("/homeworks?page_size=100"),
      getOptionalList("/materials?status=published&page_size=100"),
      getOptionalList("/notifications?page_size=50"),
      getOptional("/notifications/unread-count"),
      // The home loader already brought the same rows; ask again only if it could not.
      sources.attendance
        ? Promise.resolve({ items: sources.attendance })
        : studentId
          ? getOptionalList(`/attendance?student=${studentId}&page_size=500`)
          : Promise.resolve({ items: [] }),
      studentId ? getOptionalList(`/student-guardians?student=${studentId}&page_size=50`) : Promise.resolve({ items: [] }),
      getOptionalList("/guardians?page_size=50"),
      getOptionalList("/vocab-exams?page_size=50"),
    ]);

    let realAssignments;
    if (homeworks.error?.status === 404) {
      // Older backend without the homework app: /assignments + /assignment-submissions.
      const [assignments, submissions] = await Promise.all([
        getOptionalList("/assignments?status=published&page_size=100"),
        studentId
          ? getOptionalList(`/assignment-submissions?student=${studentId}&page_size=200`)
          : Promise.resolve({ items: [] }),
      ]);
      const subByAssignment = new Map(
        submissions.items.filter((row) => row.student === studentId).map((row) => [row.assignment, row]),
      );
      realAssignments = assignments.items
        .filter((item) => ids.has(item.group))
        .map((item) =>
          mapAssignment(
            item,
            subByAssignment.get(item.id),
            courseNames.get(item.course || groupCourse.get(item.group)) || "",
          ),
        );
    } else {
      realAssignments = homeworks.items.map((item) =>
        mapHomework(item, courseNames.get(item.course || groupCourse.get(item.group)) || ""),
      );
    }
    const realMaterials = materials.items
      .filter((item) => !item.group || ids.has(item.group))
      .map((item) => ({
        id: item.id,
        title: item.title,
        courseName: courseNames.get(item.course) || "",
        type: item.material_type,
        meta: item.description || "",
        url: item.file || item.link || "",
        text: item.text_content || "",
      }));
    const realNotifications = inbox.items;

    const guardianById = new Map(guardians.items.map((item) => [item.id, item]));
    const realParents = links.items
      .filter((link) => !studentId || link.student === studentId)
      .map((link) => {
        const guardian = guardianById.get(link.guardian) || {};
        return {
          id: link.id,
          name: guardian.full_name || "",
          relation: link.relationship || "",
          phone: guardian.phone || guardian.email || "",
          connected: false,
        };
      })
      .filter((item) => item.name);
    // Word tests from the vocab app, taken on the server (ExamScreen: start →
    // answers → finish). `questions` stays empty: the server hands them out
    // per attempt and never sends the right answers before the end.
    const realExams = vocabExams.items.map((item) => ({
      id: item.id,
      live: true,
      title: item.title,
      courseName: item.course_name || item.list_title || "",
      questionsCount: item.questions_count || item.word_count || 0,
      durationMin: item.time_limit_sec ? Math.round(item.time_limit_sec / 60) : 0,
      dueAt: item.closes_at ? new Date(item.closes_at) : null,
      opensAt: item.opens_at ? new Date(item.opens_at) : null,
      status: item.passed || (item.attempts_used && !item.can_start) ? "done" : "upcoming",
      score: item.best_score ?? null,
      state: item.state || "open",
      canStart: Boolean(item.can_start),
      inProgressAttempt: item.in_progress_attempt || null,
      attemptsAllowed: item.attempts_allowed ?? null,
      attemptsUsed: item.attempts_used ?? 0,
      passScore: item.pass_score ?? 70,
      passed: item.passed ?? null,
      lastAttempt: item.last_attempt || null,
      questions: [],
    }));

    const useDemoAssignments = demo && !realAssignments.length;
    const useDemoMaterials = demo && !realMaterials.length;
    const useDemoInbox = demo && !realNotifications.length;
    const notifications = useDemoInbox ? DEMO_NOTIFICATIONS : realNotifications;

    setState({
      loading: false,
      demo,
      attendance: attendance.items,
      parents: demo ? DEMO_PARENTS : realParents,
      exams: demo ? DEMO_EXAMS : realExams,
      assignments: useDemoAssignments ? DEMO_ASSIGNMENTS : realAssignments,
      assignmentsDemo: useDemoAssignments,
      materials: useDemoMaterials ? DEMO_MATERIALS : realMaterials,
      materialsDemo: useDemoMaterials,
      notifications,
      notificationsDemo: useDemoInbox,
      unread: useDemoInbox
        ? notifications.filter((item) => !item.read).length
        : Number(unread.data?.count || 0),
    });
  }, [sources]);

  useEffect(() => {
    setLocalSubmissions({});
    load();
  }, [load, tenantId]);

  const markAllRead = useCallback(async () => {
    setState((prev) => ({
      ...prev,
      unread: 0,
      notifications: prev.notifications.map((item) => ({ ...item, read: true })),
    }));
    if (!state.notificationsDemo) {
      try {
        await api.post("/notifications/read-all");
      } catch {
        // The badge is cosmetic; the next refresh shows the server state.
      }
    }
  }, [state.notificationsDemo]);

  // Homework from the server is really handed in: save the text as a draft,
  // upload each photographed page, then submit. Demo and older-backend tasks
  // stay on the device and move to «На проверке».
  const submitAssignment = useCallback(
    async (id, answer) => {
      const item = state.assignments.find((row) => row.id === id);
      if (item?.source === "homework" && !state.assignmentsDemo) {
        const draft = await api.put(`/homeworks/${id}/my-submission`, { text: answer.text || "" });
        for (const [index, uri] of (answer.pages || []).entries()) {
          const form = new FormData();
          form.append("file", { uri, name: `page-${index + 1}.jpg`, type: "image/jpeg" });
          await api.post(`/homework-submissions/${draft.id}/files`, form);
        }
        await api.post(`/homework-submissions/${draft.id}/submit`);
        await load();
        return;
      }
      setLocalSubmissions((prev) => ({ ...prev, [id]: { answer, submittedAt: new Date() } }));
    },
    [state.assignments, state.assignmentsDemo, load],
  );

  // Homework missions (Figma 4.4, 4.14–4.16). Progress and stars live on the
  // device until the backend gets endpoints for them.
  const [missionSteps, setMissionSteps] = useState({});
  const [stars, setStars] = useState(DEMO_STARS);
  const [goalBonus, setGoalBonus] = useState(0);
  // Experience only grows; a new level opens the «Новый уровень» overlay.
  const [xp, setXp] = useState(DEMO_XP);
  const [levelUp, setLevelUp] = useState(null);
  const gainXp = useCallback((count) => {
    setXp((prev) => {
      const next = prev + count;
      const before = levelInfo(prev).level;
      const after = levelInfo(next);
      if (after.level > before) setLevelUp(after);
      return next;
    });
  }, []);
  const dismissLevelUp = useCallback(() => setLevelUp(null), []);
  const advanceMission = useCallback((id, startStep = 0) => {
    setMissionSteps((prev) => ({ ...prev, [id]: (prev[id] ?? startStep) + 1 }));
  }, []);
  const addStars = useCallback(
    (count) => {
      setStars((prev) => prev + count);
      gainXp(count);
    },
    [gainXp],
  );
  const spendStars = useCallback(
    (count) => {
      if (stars < count) return false;
      setStars((prev) => prev - count);
      return true;
    },
    [stars],
  );
  const finishMission = useCallback((id, stepsCount) => {
    setMissionSteps((prev) => ({ ...prev, [id]: stepsCount }));
    setStars((prev) => prev + MISSION_STARS);
    gainXp(MISSION_STARS);
    setGoalBonus((prev) => prev + 1);
  }, [gainXp]);

  const realStreak = useMemo(() => buildStreak(state.attendance), [state.attendance]);
  const realStars = useMemo(
    () => earnedStars({ assignments: state.assignments, attendance: state.attendance }),
    [state.assignments, state.attendance],
  );
  // A real account levels up when a reload brings new stars (e.g. after a
  // hand-in or a new grade), never on the first load.
  const lastRealLevel = useRef(null);
  useEffect(() => {
    if (state.loading || state.demo) return;
    const info = levelInfo(realStars);
    if (lastRealLevel.current != null && info.level > lastRealLevel.current) setLevelUp(info);
    lastRealLevel.current = info.level;
  }, [realStars, state.loading, state.demo]);

  const value = useMemo(() => {
    const realCourses = buildCourses(sources);
    const demo = state.demo;
    const coursesDemo = demo && !realCourses.length;
    const assignments = state.assignments.map((item) =>
      localSubmissions[item.id]
        ? { ...item, status: "review", submittedAt: localSubmissions[item.id].submittedAt }
        : item,
    );
    return {
      ...state,
      assignments,
      courses: coursesDemo ? DEMO_COURSES : realCourses,
      coursesDemo,
      exams: state.exams || [],
      examsDemo: demo,
      reload: load,
      markAllRead,
      submitAssignment,
      missionStep: (item) => missionSteps[item.id] ?? item.mission?.startStep ?? 0,
      advanceMission,
      finishMission,
      // Real accounts earn stars from what the server knows: lessons attended,
      // work handed in and grades. There is no prize shop on the server yet.
      stars: demo ? stars : realStars,
      addStars,
      spendStars: demo ? spendStars : () => false,
      xp: demo ? xp : realStars,
      level: levelInfo(demo ? xp : realStars),
      levelUp,
      dismissLevelUp,
      groupGoal: demo ? { ...DEMO_GROUP_GOAL, percent: DEMO_GROUP_GOAL.percent + goalBonus } : null,
      streak: demo ? DEMO_STREAK : realStreak,
      newGrade: demo ? DEMO_NEW_GRADE : latestGrade(assignments),
      praise: demo ? DEMO_PRAISE : null,
      achievements: demo ? null : buildAchievements({ assignments, attendance: state.attendance, streak: realStreak }),
      rewards: demo ? null : [],
    };
  }, [
    state,
    sources,
    localSubmissions,
    load,
    markAllRead,
    submitAssignment,
    missionSteps,
    advanceMission,
    finishMission,
    stars,
    addStars,
    spendStars,
    goalBonus,
    xp,
    levelUp,
    dismissLevelUp,
    realStars,
    realStreak,
  ]);

  return <StudyContext.Provider value={value}>{children}</StudyContext.Provider>;
}

export function useStudy() {
  const ctx = useContext(StudyContext);
  if (!ctx) throw new Error("useStudy must be used within StudyProvider");
  return ctx;
}
