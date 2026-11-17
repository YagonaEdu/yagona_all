// Demo content for parts of the student app the backend does not serve yet
// (exams for students, grades history, knowledge map, achievements, parents).
// Screens that use it show a «Демо» badge.

function at(daysFromToday, hours, minutes = 0) {
  const date = new Date();
  date.setDate(date.getDate() + daysFromToday);
  date.setHours(hours, minutes, 0, 0);
  return date;
}

export const DEMO_COURSES = [
  {
    id: "demo-en",
    name: "Английский · B1",
    groupName: "Группа E-7",
    days: "Пн, Ср, Пт",
    teacherName: "Малика Юсупова",
    progress: 0.4,
    color: "blue",
    nextLesson: at(0, 14),
    modules: [
      { title: "Unit 1 · Present Simple", done: true },
      { title: "Unit 2 · Past Simple", done: true },
      { title: "Unit 3 · Present Perfect", done: false, current: true },
      { title: "Unit 4 · Future forms", done: false },
      { title: "Unit 5 · Conditionals", done: false },
    ],
  },
  {
    id: "demo-math",
    name: "Математика",
    groupName: "Группа M-12",
    days: "Вт, Чт",
    teacherName: "Бахтиёр Рахимов",
    progress: 0.62,
    color: "teal",
    nextLesson: at(1, 9),
    modules: [
      { title: "Натуральные числа", done: true },
      { title: "Дроби", done: true },
      { title: "Проценты", done: false, current: true },
      { title: "Уравнения", done: false },
    ],
  },
  {
    id: "demo-py",
    name: "Python для начинающих",
    groupName: "Группа P-3",
    days: "Пн, Пт",
    teacherName: "Сардор Алиев",
    progress: 0.15,
    color: "navy",
    nextLesson: at(0, 17),
    modules: [
      { title: "Модуль 1 · Переменные", done: false, current: true },
      { title: "Модуль 2 · Условия", done: false },
      { title: "Модуль 3 · Циклы", done: false },
    ],
  },
];

export const DEMO_ASSIGNMENTS = [
  {
    id: "demo-a1",
    title: "Эссе «My hometown»",
    courseName: "Английский",
    topic: "Unit 3",
    status: "new",
    dueAt: at(0, 20),
    icon: "document-text-outline",
    description:
      "Напиши эссе на 120–150 слов о своём городе. Используй минимум 5 глаголов в Present Perfect. Можно от руки в тетради: сфотографируй страницы.",
    maxScore: 100,
    files: [
      { name: "Essay plan.pdf", meta: "PDF · 340 КБ" },
      { name: "Пример эссе.docx", meta: "Word · 25 КБ" },
    ],
    mission: {
      minutes: 25,
      startStep: 1,
      steps: [
        { kind: "read", title: "Прочитай план эссе", sub: "2 мин · файл ниже" },
        {
          kind: "quiz",
          title: "Разминка: 3 вопроса",
          sub: "мгновенная проверка",
          questions: [
            {
              text: "She ___ to school every day.",
              translation: "Она ходит в школу каждый день.",
              options: ["go", "goes", "going"],
              answer: 1,
              explain: "«goes»: она (she) + Present Simple, добавляем -es.",
              hint: "Кто делает действие? Она. Что происходит с глаголом в Present Simple, когда это he / she / it?",
              example: "Пример: He watches TV every evening.",
            },
            {
              text: "I ___ in Tashkent all my life.",
              translation: "Я живу в Ташкенте всю жизнь.",
              options: ["lived", "have lived", "am living"],
              answer: 1,
              explain: "«have lived»: началось в прошлом и длится до сих пор.",
              hint: "Ты жил в Ташкенте раньше и живёшь сейчас. Какое время связывает прошлое с настоящим? Ищи вариант с have / has.",
              example: "Пример: She has studied here since 2022.",
            },
            {
              text: "We ___ this film already.",
              translation: "Мы уже посмотрели этот фильм.",
              options: ["saw", "have seen", "see"],
              answer: 1,
              explain: "«have seen»: слово already подсказывает Present Perfect.",
              hint: "Обрати внимание на слово already. С каким временем оно дружит?",
              example: "Пример: I have already done my homework.",
            },
          ],
        },
        { kind: "write", title: "Напиши эссе в тетради", sub: "120–150 слов" },
        { kind: "submit", title: "Сфотографируй и сдай", sub: "учитель ответит за 1 день" },
      ],
    },
  },
  {
    id: "demo-a2",
    title: "Упражнения 12–18",
    courseName: "Математика",
    topic: "Дроби",
    status: "new",
    dueAt: at(1, 9),
    icon: "checkbox-outline",
    description: "Реши упражнения 12–18 на странице 54. Покажи ход решения.",
    maxScore: 10,
    files: [],
    mission: {
      minutes: 15,
      startStep: 0,
      steps: [
        { kind: "read", title: "Посмотри пример на с. 53", sub: "3 мин · как складывать дроби" },
        {
          kind: "quiz",
          title: "Разминка: 2 вопроса",
          sub: "мгновенная проверка",
          questions: [
            {
              text: "1/4 + 2/4 = ?",
              options: ["3/8", "3/4", "2/4"],
              answer: 1,
              explain: "Знаменатели одинаковые, складываем только числители: 1 + 2 = 3.",
              hint: "Внизу у обеих дробей 4. Что тогда нужно сложить?",
              example: "Пример: 2/5 + 1/5 = 3/5",
            },
            {
              text: "Какая дробь больше: 2/3 или 3/5?",
              options: ["2/3", "3/5", "Они равны"],
              answer: 0,
              explain: "2/3 = 10/15, а 3/5 = 9/15, значит 2/3 больше.",
              hint: "Приведи обе дроби к одному знаменателю, например к 15.",
              example: "Пример: 1/2 = 3/6, 1/3 = 2/6",
            },
          ],
        },
        { kind: "submit", title: "Реши 12–18 и сфотографируй", sub: "учитель ответит за 1 день" },
      ],
    },
  },
  {
    id: "demo-a3",
    title: "Сочинение «Мой выходной»",
    courseName: "Английский",
    topic: "Unit 2",
    status: "rework",
    dueAt: at(2, 18),
    icon: "create-outline",
    description: "Опиши свой выходной в Past Simple, 100 слов.",
    feedback: "Хорошая структура! Исправь времена глаголов во втором абзаце и пришли снова.",
    maxScore: 100,
    files: [],
    mission: {
      minutes: 10,
      startStep: 0,
      fixes: 1,
      steps: [
        { kind: "write", title: "Исправь времена во втором абзаце", sub: "смотри комментарий учителя" },
        { kind: "submit", title: "Сфотографируй и сдай снова", sub: "учитель ответит за 1 день" },
      ],
    },
  },
  {
    id: "demo-a4",
    title: "Мини-проект: калькулятор",
    courseName: "Python",
    topic: "Модуль 1",
    status: "review",
    dueAt: at(-1, 18),
    submittedAt: at(-1, 16),
    icon: "code-slash-outline",
    description: "Напиши консольный калькулятор на Python: +, −, ×, ÷.",
    maxScore: 100,
    files: [],
  },
  {
    id: "demo-a5",
    title: "Контрольная: проценты",
    courseName: "Математика",
    topic: "Проценты",
    status: "graded",
    dueAt: at(-3, 18),
    icon: "checkmark-done-outline",
    description: "Контрольная работа по теме «Проценты».",
    score: 92,
    maxScore: 100,
    feedback: "Отличная работа, только в задаче 4 потерян знак.",
    files: [],
  },
];

export const DEMO_EXAMS = [
  {
    id: "demo-e1",
    title: "Экзамен: Unit 3",
    courseName: "Английский",
    questionsCount: 5,
    durationMin: 20,
    dueAt: at(3, 18),
    status: "upcoming",
    questions: [
      {
        text: "I ___ never been to London.",
        options: ["have", "has", "had", "am"],
        correct: 0,
      },
      {
        text: "She ___ her homework already.",
        options: ["did", "has done", "do", "have done"],
        correct: 1,
      },
      {
        text: "Выберите правильный перевод: «Я только что пришёл».",
        options: ["I just came", "I have just come", "I come just", "I had come"],
        correct: 1,
      },
      {
        text: "How long ___ you known him?",
        options: ["do", "did", "have", "are"],
        correct: 2,
      },
      {
        text: "We ___ in Tashkent since 2020.",
        options: ["live", "lived", "are living", "have lived"],
        correct: 3,
      },
    ],
  },
  {
    id: "demo-e2",
    title: "Тест: дроби",
    courseName: "Математика",
    questionsCount: 12,
    durationMin: 30,
    dueAt: at(-6, 10),
    status: "done",
    score: 88,
    questions: [],
  },
];

export const DEMO_MATERIALS = [
  { id: "demo-m1", title: "Present Perfect: шпаргалка", courseName: "Английский", type: "pdf", meta: "PDF · 2 стр." },
  { id: "demo-m2", title: "Видеоурок: дроби", courseName: "Математика", type: "video", meta: "Видео · 12 мин" },
  { id: "demo-m3", title: "Слова Unit 3", courseName: "Английский", type: "text", meta: "40 слов" },
  { id: "demo-m4", title: "Установка Python", courseName: "Python", type: "link", meta: "Ссылка" },
];

export const DEMO_GRADES = {
  average: 87,
  delta: 4,
  bars: [0.62, 0.78, 0.7, 0.84, 0.9, 0.87],
  courses: [
    { name: "Английский · B1", count: 12, avg: 89, trend: "up", color: "blue" },
    { name: "Математика", count: 9, avg: 91, trend: "up", color: "teal" },
    { name: "Python", count: 4, avg: 76, trend: "down", color: "amber" },
  ],
  recent: [
    { id: "g1", title: "Математика · контрольная", date: at(0, 10), score: 92, max: 100, teacher: "Бахтиёр Рахимов", comment: "Отличная работа, только в задаче 4 потерян знак." },
    { id: "g2", title: "Английский · эссе", date: at(-1, 15), score: 95, max: 100, teacher: "Малика Юсупова", comment: "Богатая лексика и хорошая структура." },
    { id: "g3", title: "Python · тест", date: at(-3, 17), score: 74, max: 100, teacher: "Сардор Алиев", comment: "Повтори тему циклов." },
    { id: "g4", title: "Английский · словарный диктант", date: at(-5, 14), score: 88, max: 100, teacher: "Малика Юсупова", comment: "" },
  ],
};

export const DEMO_KNOWLEDGE = [
  {
    course: "Английский · B1",
    topics: [
      { name: "Present Simple", level: 0.95 },
      { name: "Past Simple", level: 0.82 },
      { name: "Present Perfect", level: 0.55 },
      { name: "Лексика Unit 3", level: 0.7 },
      { name: "Conditionals", level: 0.1 },
    ],
  },
  {
    course: "Математика",
    topics: [
      { name: "Натуральные числа", level: 0.98 },
      { name: "Дроби", level: 0.86 },
      { name: "Проценты", level: 0.6 },
      { name: "Уравнения", level: 0.2 },
    ],
  },
];

export const DEMO_STREAK = {
  days: 12,
  girih: 5,
  freezes: 1,
  week: [true, true, true, true, false, false, false],
  hint: "Сдай задание до 20:00, чтобы сохранить серию",
};

export const DEMO_ACHIEVEMENTS = [
  { id: "x1", title: "Серия 7 дней", body: "Неделя без пропусков", icon: "flame", earned: true },
  { id: "x2", title: "Отличник", body: "5 оценок выше 90", icon: "trophy", earned: true },
  { id: "x3", title: "Пунктуальный", body: "10 заданий в срок", icon: "time", earned: true },
  { id: "x4", title: "Книжный червь", body: "Открыть 20 материалов", icon: "book", earned: false, progress: 0.6 },
  { id: "x5", title: "Серия 30 дней", body: "Месяц без пропусков", icon: "flame", earned: false, progress: 0.4 },
  { id: "x6", title: "Полиглот", body: "Выучить 300 слов", icon: "language", earned: false, progress: 0.25 },
];

export const DEMO_RATING = [
  { name: "Нодира Каримова", score: 96 },
  { name: "Азиз Каримов", score: 91, me: true },
  { name: "Жасур Тошматов", score: 88 },
  { name: "Лола Усмонова", score: 84 },
  { name: "Тимур Ахмедов", score: 79 },
];

export const DEMO_PARENTS = [
  { id: "p1", name: "Дилноза Каримова", relation: "Мама", phone: "+998 90 123 45 67", connected: true },
];

export const DEMO_NOTIFICATIONS = [
  { id: "n1", title: "Новое задание", message: "Эссе «My hometown» · сдать сегодня до 20:00", category: "assignment", created_at: at(0, 9).toISOString(), read: false },
  { id: "n2", title: "Оценка 92", message: "Математика · контрольная по процентам", category: "grade", created_at: at(0, 8).toISOString(), read: false },
  { id: "n3", title: "Счёт на оплату", message: "Октябрь · Английский B1 · 450 000 сум", category: "payment", created_at: at(-1, 12).toISOString(), read: true },
  { id: "n4", title: "Урок перенесён", message: "Python · пятница 17:00 → 18:00", category: "schedule", created_at: at(-2, 19).toISOString(), read: true },
  { id: "n5", title: "Праздничный концерт", message: "В субботу в 16:00 в актовом зале. Приглашаем всех!", category: "announcement", created_at: at(-3, 11).toISOString(), read: true },
];

// Stars are earned for missions, the streak and helping friends; the center
// chooses the prizes (Figma 5.6 «Магазин наград»).
export const DEMO_STARS = 340;
// Experience counts every star ever earned. 440 is just under level 4 (450),
// so two right answers in the demo warm-up show the «Новый уровень» moment.
export const DEMO_XP = 440;

export const DEMO_REWARDS = [
  { id: "freeze", title: "Заморозка серии", sub: "спасёт серию, если пропустишь день", price: 100, icon: "snow-outline", tone: "teal" },
  { id: "seat", title: "Выбор места в классе", sub: "на одну неделю", price: 150, icon: "people-outline", tone: "blue" },
  { id: "notebook", title: "Тетрадь и ручка Yagona", sub: "забрать на ресепшене", price: 300, icon: "book-outline", tone: "violet" },
  { id: "pizza", title: "Пицца с группой", sub: "когда вся группа наберёт 3000", price: 500, icon: "pizza-outline", tone: "amber" },
  { id: "discount", title: "Скидка 5% на месяц", sub: "для родителей, приходит в счёт", price: 1000, icon: "wallet-outline", tone: "teal" },
];

export const DEMO_GROUP_GOAL = {
  group: "E-7",
  title: "90% заданий за неделю: приз от центра",
  percent: 76,
  groupLeft: 6,
  mineLeft: 2,
};

export const DEMO_PRAISE = {
  from: "Мама",
  initials: "ДК",
  text: "Молодец, сынок!",
  reason: "за 95 баллов по эссе",
  ago: "10 мин назад",
};

export const DEMO_NEW_GRADE = { score: 92, course: "Математика", title: "Контрольная «Дроби»", max: 100 };
