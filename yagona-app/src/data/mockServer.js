// Offline demo server. When the session has `demo: true` (the «Демо-вход»
// button on the login screen), api.request() answers from here instead of
// the network, so the app can be opened in Expo Go without a backend.
// Shapes follow the Django API in YagonaEdu/Backend (/api/v1).

const DEMO_USER = {
  id: 1,
  first_name: "Азиз",
  last_name: "Каримов",
  name: "Азиз Каримов",
  phone: "998901234567",
  email: "student@registon.demo",
};

const TENANTS = [
  { tenant_id: "t-registon", tenant_name: "Registon Academy", role: "student" },
  { tenant_id: "t-smart", tenant_name: "Smart Math Academy", role: "student" },
];

function at(dayOffset, hours, minutes = 0) {
  const date = new Date();
  date.setDate(date.getDate() + dayOffset);
  date.setHours(hours, minutes, 0, 0);
  return date.toISOString();
}

function dateOnly(dayOffset) {
  return at(dayOffset, 12).slice(0, 10);
}

const staffMember = (id, first, last, phone) => ({
  id,
  user: { first_name: first, last_name: last, phone },
});

// Lessons for three weeks around today, on the group's weekdays.
function weekLessons(groupId, weekdays, hour, room, teacher, topics) {
  const rows = [];
  let n = 0;
  for (let offset = -14; offset <= 14; offset += 1) {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    if (!weekdays.includes(d.getDay())) continue;
    n += 1;
    rows.push({
      id: `${groupId}-${offset}`,
      group: groupId,
      room,
      teacher,
      topic: topics[n % topics.length],
      starts_at: at(offset, hour),
      ends_at: at(offset, hour + 1, 30),
      status: offset < 0 ? "completed" : "scheduled",
    });
  }
  return rows;
}

const DATA = {
  "t-registon": {
    student: { id: 101, full_name: "Азиз Каримов", phone: DEMO_USER.phone, email: DEMO_USER.email },
    courses: [
      { id: 1, name: "Английский · B1" },
      { id: 2, name: "IELTS · подготовка" },
    ],
    groups: [
      { id: 11, name: "Группа E-7", course: 1, teacher: 21 },
      { id: 12, name: "Группа IELTS-3", course: 2, teacher: 22 },
    ],
    rooms: [
      { id: 31, name: "Кабинет 204" },
      { id: 32, name: "Онлайн · Zoom" },
    ],
    staff: [
      staffMember(21, "Малика", "Юсупова", "998901112233"),
      staffMember(22, "Дильшод", "Ахмедов", "998903334455"),
    ],
    lessons: [
      ...weekLessons(11, [1, 3, 5], 14, 31, 21, ["Present Perfect", "Past Simple", "Speaking club"]),
      ...weekLessons(12, [2, 6], 17, 32, 22, ["Reading · True/False", "Writing Task 2", "Listening"]),
    ],
    enrollments: [
      { id: 41, group: 11, status: "active" },
      { id: 42, group: 12, status: "active" },
    ],
    invoices: [
      { id: 51, status: "issued", amount: 450000, balance: 450000, currency: "UZS", due_at: at(5, 18) },
    ],
    plans: [{ id: 61, name: "12 занятий", billing_type: "lessons" }],
    subscriptions: [
      { id: 71, plan: 61, status: "active", remaining_lessons: 7, total_lessons: 12, ends_on: dateOnly(24) },
    ],
  },
  "t-smart": {
    student: { id: 201, full_name: "Азиз Каримов", phone: DEMO_USER.phone, email: DEMO_USER.email },
    courses: [{ id: 3, name: "Математика" }],
    groups: [{ id: 13, name: "Группа M-12", course: 3, teacher: 23 }],
    rooms: [{ id: 33, name: "Кабинет 3" }],
    staff: [staffMember(23, "Бахтиёр", "Рахимов", "998905556677")],
    lessons: weekLessons(13, [2, 4], 9, 33, 23, ["Дроби", "Уравнения", "Проценты"]),
    enrollments: [{ id: 43, group: 13, status: "active" }],
    invoices: [],
    plans: [{ id: 62, name: "Месячный", billing_type: "monthly" }],
    subscriptions: [{ id: 72, plan: 62, status: "active", ends_on: dateOnly(18) }],
  },
};

// Word lists and the flashcard queue of the vocab app (/vocab-lists,
// /vocab-practice). `box` is the Leitner box the server keeps per word.
const VOCAB_LISTS = [
  { id: "vl-1", title: "Unit 3 · School life", course_name: "Английский", level: "B1", word_count: 24, learned_count: 15 },
  { id: "vl-2", title: "Irregular verbs · 1", course_name: "Английский", level: "B1", word_count: 30, learned_count: 9 },
  { id: "vl-3", title: "IELTS · Environment", course_name: "IELTS", level: "B2", word_count: 20, learned_count: 2 },
];

const word = (id, list, list_title, term, translation, transcription, example, part_of_speech, box) => ({
  id,
  list,
  list_title,
  term,
  translation,
  transcription,
  example,
  part_of_speech,
  box,
});

const VOCAB_CARDS = [
  word("w1", "vl-1", "Unit 3 · School life", "timetable", "расписание", "ˈtaɪmˌteɪbl", "Our timetable changes every term.", "noun", 1),
  word("w2", "vl-1", "Unit 3 · School life", "homework", "домашнее задание", "ˈhəʊmwɜːk", "I do my homework after dinner.", "noun", 2),
  word("w3", "vl-1", "Unit 3 · School life", "to revise", "повторять (материал)", "rɪˈvaɪz", "She is revising for the exam.", "verb", 1),
  word("w4", "vl-2", "Irregular verbs · 1", "bring – brought – brought", "приносить", "brɪŋ", "He brought his notebook.", "verb", 0),
  word("w5", "vl-2", "Irregular verbs · 1", "teach – taught – taught", "учить, преподавать", "tiːtʃ", "Malika taught us this rule.", "verb", 0),
  word("w6", "vl-3", "IELTS · Environment", "pollution", "загрязнение", "pəˈluːʃn", "Air pollution is a big problem in cities.", "noun", 0),
  word("w7", "vl-3", "IELTS · Environment", "renewable", "возобновляемый", "rɪˈnjuːəbl", "Solar power is a renewable source.", "adjective", 0),
  word("w8", "vl-1", "Unit 3 · School life", "to attend", "посещать", "əˈtend", "I attend classes three times a week.", "verb", 3),
];

const LISTS = ["courses", "groups", "rooms", "staff", "lessons", "enrollments", "invoices", "plans", "subscriptions"];

export const DEMO_LOGIN = "demo";

export function demoTokens() {
  return { access: "demo-access", refresh: "demo-refresh", user: DEMO_USER };
}

// Returns the JSON body for a request, or throws { status } like ApiError.
export function mockRequest(path, { method = "GET", tenantId, body } = {}) {
  const [route] = path.split("?");
  const center = DATA[tenantId] || DATA["t-registon"];

  const chatMatch = route.match(/^\/ai\/tutor\/chats\/([^/]+)$/);
  if (chatMatch) {
    const chat = MOCK_CHATS.find((item) => item.id === chatMatch[1]);
    if (!chat) throw { status: 404 };
    if (method === "DELETE") {
      MOCK_CHATS.splice(MOCK_CHATS.indexOf(chat), 1);
      return null;
    }
    if (method === "PATCH" && body?.title) chat.title = String(body.title).slice(0, 120);
    return { ...chatSummary(chat), messages: chat.messages };
  }
  if (route === "/ai/tutor/chats") return { results: MOCK_CHATS.map(chatSummary) };

  if (method === "POST") {
    if (route === "/auth/token") return demoTokens();
    // Offline demo of Yagona AI: answers follow the question, marked «demo».
    if (route === "/ai/tutor") return demoTutorReply(body);
    if (route === "/ai/vocab-sentence") {
      const word = VOCAB_CARDS.find((item) => item.id === body?.word_id);
      const sentence = String(body?.sentence || "");
      const stem = String(word?.term || "").toLowerCase().slice(0, 4);
      const correct = sentence.split(/\s+/).length >= 3 && Boolean(stem) && sentence.toLowerCase().includes(stem);
      return {
        correct,
        feedback: correct ? "Zo‘r! So‘z gapda to‘g‘ri ishlatilgan." : `Gapda «${word?.term || ""}» so‘zini ishlating (kamida 3 ta so‘z).`,
        corrected: sentence,
        example: word?.example || "",
        demo: true,
      };
    }
    return { ok: true };
  }
  if (route === "/ai/tutor") {
    return {
      greeting:
        "Salom! Men — Yagona AI. Mavzuni tushuntiraman, so‘zlarni so‘rayman va uy vazifasida yo‘l ko‘rsataman.",
      suggestions: ["Chiziqli tenglamalarni tushuntiring", "Inglizcha so‘zlardan sinab ko‘ring"],
      context: { weak_topics: ["Chiziqli tenglamalar"], words_to_review: 12, homework: 2 },
      demo: true,
    };
  }
  if (route === "/me") return DEMO_USER;
  if (route === "/me/tenants") return TENANTS;
  if (route === "/students") return { results: [center.student] };
  if (route === "/notifications/unread-count") return { count: 0 };
  if (route === "/vocab-lists") return { results: VOCAB_LISTS };
  if (route === "/vocab-practice") {
    const listId = new URLSearchParams(path.split("?")[1] || "").get("list");
    const cards = listId ? VOCAB_CARDS.filter((card) => card.list === listId) : VOCAB_CARDS;
    return { due_count: cards.length, cards: cards.map((card, index) => demoExercise(card, index, VOCAB_CARDS)) };
  }

  const attendance = route.match(/^\/lessons\/([^/]+)\/attendance$/);
  if (attendance) {
    return [{ student: center.student.id, status: "present" }];
  }
  // The student's whole history in one list, as the real /attendance returns it.
  if (route === "/attendance") {
    return {
      results: (center.lessons || []).map((lesson) => ({
        lesson: lesson.id,
        student: center.student.id,
        status: "present",
      })),
    };
  }

  const list = LISTS.find((name) => route === `/${name}`);
  if (list) return { results: center[list] };

  // Assignments, materials, notifications and anything else: empty, so the
  // screens fall back to the demo content in data/demo.js.
  return { results: [] };
}


// AI Ustoz without a server: a few honest demo answers chosen by the question.
const TUTOR_DEMO = [
  {
    // The student's answer to the demo exercise: checked before the topic rules.
    test: /^\s*(x\s*=\s*5|5)\b/i,
    reply: "Barakalla, to‘g‘ri! 3x − 5 = 10 → 3x = 15 → x = 5. Qiyinroq misolga o‘tamizmi?",
    suggestions: ["Ha, qiyinroq misol", "So‘zlarni takrorlaymiz"],
    link: "none",
  },
  {
    test: /tenglama|уравнен|equation|x\s*=|\dx/i,
    reply:
      "Chiziqli tenglamada maqsad — x ni topish. x li hadlarni bir tomonga, sonlarni ikkinchi " +
      "tomonga o‘tkazamiz va ishorasini almashtiramiz.\n\nMasalan: 2x + 3 = 7 → 2x = 7 − 3 → " +
      "2x = 4 → x = 2.\n\nEndi o‘zingiz: 3x − 5 = 10. x nechaga teng?",
    suggestions: ["x = 5 chiqdi", "Yana bitta misol bering"],
    link: "math",
  },
  {
    test: /so‘z|so'z|слов|word|lug‘at|vocab/i,
    reply:
      "Keling, so‘zlarni takrorlaymiz! 1) «apple» — tarjimasi nima? 2) «bridge» — gapda ishlating. 3) «castle» qaysi so‘z turkumiga kiradi? Javoblaringizni yozing — tekshiraman.",
    suggestions: ["olma", "Yana 3 ta so‘z bering"],
    link: "vocab",
  },
  {
    test: /vazifa|задан|homework|essay|эссе|insho/i,
    reply:
      "Vazifani birga boshlaymiz. Avval rejani tuzing: kirish (1–2 gap), asosiy qism (3 ta fikr) va xulosa. Birinchi gapingizni yozing — men qanday yaxshilashni aytaman. Tayyor javobni bermayman, lekin har qadamda yordam beraman.",
    suggestions: ["Kirish gapini qanday yozay?", "Misol bering"],
    link: "homework",
  },
];

// Demo vocabulary tasks: choice, reverse choice and «make a sentence» in turn.
function demoExercise(card, index, all) {
  const others = all.filter((item) => item.id !== card.id);
  const pick = (field) => {
    const options = [card[field], ...others.slice(index % 3, (index % 3) + 3).map((item) => item[field])];
    return options.length >= 4 ? options.sort(() => 0.5 - Math.random()) : null;
  };
  const mode = ["choice", "reverse", "sentence"][index % 3];
  if (mode === "sentence") return { ...card, exercise: { mode, prompt: card.term, options: [], answer: "" } };
  const field = mode === "choice" ? "translation" : "term";
  const options = pick(field);
  if (!options) return card;
  return {
    ...card,
    exercise: { mode, prompt: mode === "choice" ? card.term : card.translation, options, answer: card[field] },
  };
}

// Saved chats of the offline demo (lost when the app restarts).
const MOCK_CHATS = [];

function chatSummary(chat) {
  const last = chat.messages[chat.messages.length - 1];
  return {
    id: chat.id,
    title: chat.title,
    preview: String(last?.text || "").slice(0, 90),
    count: chat.messages.length,
    updated_at: chat.updated_at,
  };
}

function demoTutorReply(body) {
  const messages = Array.isArray(body?.messages) ? body.messages : [];
  // A photo arrives as FormData: the question is its "text" field.
  const formText =
    typeof body?.get === "function"
      ? body.get("text")
      : body?._parts?.find?.(([key]) => key === "text")?.[1];
  const question = String(formText || messages[messages.length - 1]?.text || "");
  const found = TUTOR_DEMO.find((item) => item.test.test(question));
  const reply =
    found?.reply ||
    "Yaxshi savol! Keling, uni qadamma-qadam ko‘rib chiqamiz: avval asosiy qoidani eslaymiz, keyin bitta misol yechamiz. Qaysi mavzu sizga qiyinroq tuyulyapti?";
  const chatId = typeof body?.get === "function" ? body.get("chat") : body?._parts?.find?.(([key]) => key === "chat")?.[1] || body?.chat;
  let chat = MOCK_CHATS.find((item) => item.id === chatId);
  if (!chat) {
    chat = { id: `demo-${Date.now()}`, title: question.slice(0, 60), messages: [] };
    MOCK_CHATS.unshift(chat);
  } else {
    MOCK_CHATS.splice(MOCK_CHATS.indexOf(chat), 1);
    MOCK_CHATS.unshift(chat);
  }
  chat.messages.push({ role: "user", text: question }, { role: "assistant", text: reply, lab: [] });
  chat.updated_at = new Date().toISOString();
  return {
    reply,
    suggestions: found?.suggestions || ["Chiziqli tenglamalarni tushuntiring", "So‘zlardan sinab ko‘ring"],
    link: found?.link || "none",
    demo: true,
    chat: chatSummary(chat),
  };
}
