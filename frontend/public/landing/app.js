/* Yagona landing: language switch (UZ / RU / EN), role tabs, mobile menu,
   reveal on scroll and the demo request (opens the visitor's mail app). */
(function () {
  "use strict";

  var DEMO_EMAIL = "hello@yagona.app";
  document.documentElement.classList.add("js");

  /* ---------- texts (Uzbek comes from the HTML itself) ---------- */
  var T = {
    ru: {
      skip: "Перейти к содержимому",
      navHow: "Как это работает", navAi: "Yagona AI", navApp: "Приложение", navFaq: "Вопросы",
      login: "Войти", ctaDemo: "Запросить демо", ctaHow: "Посмотреть, как это работает", ctaWatch: "Смотреть демо",
      dvKicker: "Живое демо", dvTitle: "Одна минута с Yagona AI", dvLive: "живое демо",
      dvSub: "Владелец центра, учитель, ученик и родители — каждый задаёт свой вопрос. Посмотрите, как отвечает Yagona AI.",
      dvNote: "Демо-сценарий — настоящие экраны в приложении.",
      scKicker: "Настоящие экраны", scTitle: "Красиво, понятно и на вашем языке",
      scSub: "Это не картинки — это настоящие страницы Yagona. Каждая роль получает свой кабинет.",
      scOwner: "Руководитель", scPhone: "На телефоне",
      scOwnerCap: "Кабинет руководителя: доход, долги, еженедельный AI-дайджест и риск ухода — на одном экране.",
      scTeacherCap: "Кабинет учителя: быстрые действия, уроки на сегодня и работы на проверке.",
      scStudentCap: "Репетитор Yagona AI: сохранённые чаты, формулы и пошаговые решения.",
      scPhoneCap: "На телефоне: тренировка слов и Yagona AI — всегда рядом с учеником.",
      heroEyebrow: "Платформа для учебных центров",
      heroTitle: "Учебный центр в одном приложении — с Yagona AI",
      heroLead: "Расписание, посещаемость, оплаты и домашние задания в одном месте. Yagona AI проверяет тетради по фото, заранее показывает учеников, которые могут уйти, и пишет отчёты родителям.",
      heroP1: "Для владельца, учителя, ученика и родителей", heroP2: "На узбекском, русском и английском", heroP3: "Веб-сайт и мобильное приложение",
      mDashHello: "Добрый день, Дильшод", mDashSub: "Inha Academy · сегодня 14 уроков", mDashAi: "AI-дайджест готов",
      mKpiStudents: "Ученики", mKpiIncome: "Доход, месяц", mMln: "млн", mKpiAtt: "Посещаемость", mKpiRisk: "Риск ухода", mKpiRiskNote: "позвонить",
      mChart: "Доход за неделю", mRisk: "Риск ухода", mRisk1: "пропустил 3 урока", mRisk2: "просрочена оплата", mRisk3: "оценки снизились", mHigh: "высокий", mMid: "средний",
      mOnline: "онлайн", mChatQ: "Как решить 2x + 3 = 11?", mChatA1: "Переносим 3 вправо, меняя знак:", mLab: "Проверено Yagona Lab", mAsk: "Задайте вопрос…",
      rOwner: "Владелец центра", rOwnerT: "Деньги, ученики и сотрудники — с одного взгляда",
      rTeacher: "Учитель", rTeacherT: "Посещаемость, задания и проверка — быстро",
      rStudent: "Ученик", rStudentT: "Задания, слова и личный репетитор",
      rParent: "Родители", rParentT: "Еженедельный отчёт о ребёнке",
      howKicker: "Как это работает", howTitle: "Каждая роль делает свою работу за пару нажатий",
      howSub: "Выберите роль — покажем экран, который она видит, и как проходит её день.",
      o1: "Одно окно с утра", o1t: "Доход, должники, посещаемость и уроки на сегодня — не нужно собирать отчёты.",
      o2: "Риск ухода заранее", o2t: "AI подскажет, кто может уйти, почему и кому позвонить сегодня.",
      o3: "Еженедельный AI-дайджест", o3t: "3 вывода и 3 конкретных действия за неделю — готово к понедельнику.",
      dTitle: "Еженедельный AI-дайджест", dWeek: "11–17 ноября", dInsights: "Выводы", dActions: "Сделать на неделе",
      d1: "Доход на 8% выше прошлой недели", d2: "В группе Math B посещаемость упала до 74%", d3: "5 новых лидов — 2 записались на пробный урок",
      a1: "Позвонить родителям Жасура Т.", a2: "Напомнить 3 должникам", a3: "Добавить урок для Math B",
      t1: "Посещаемость в одно нажатие", t1t: "Урок начался — отмечаете по списку, родители получают уведомление.",
      t2: "Проверка тетради по фото", t2t: "Сфотографируйте — AI найдёт ошибки и предложит оценку. Итоговую ставите вы.",
      t3: "Задания составляет AI", t3t: "Задачи по слабым темам группы — ответы проверены кодом.",
      cTitle: "AI-проверка", cTime: "5 секунд", cSuggest: "Предложение", cWhere: "2-я строка", cWhat: "+3 нужно было перенести как −3", cConfirm: "Подтвердить",
      s1: "Что сделать сегодня", s1t: "Следующий урок, ближайшие задания и слова на повторение — на главном экране.",
      s2: "Тренировка слов", s2t: "Выбор варианта, слово по переводу и своё предложение — его проверяет AI.",
      s3: "Личный репетитор 24/7", s3t: "Любой вопрос — объяснение, шаги решения и разбор собственных оценок ученика.",
      qTitle: "Тренировка слов", qKind: "Выберите перевод", qo1: "возможность", qo2: "достижение", qo3: "опыт", qo4: "цель",
      p1: "Отчёт в Telegram", p1t: "Учитель отправляет в одно нажатие — тепло, конкретно и с цифрами.",
      p2: "Посещаемость и оплаты", p2t: "Если ребёнок пропустил урок или скоро оплата — придёт сообщение.",
      p3: "На что обратить внимание", p3t: "Слабые темы и как помочь дома.",
      tgBot: "бот", tgHello: "Здравствуйте! Еженедельный отчёт Сардора:", tgAtt: "Посещаемость: 5 из 5 уроков",
      tgGrades: "Оценки: математика 4,6 · английский 4,8", tgWeak: "Обратите внимание: квадратные уравнения", tgTip: "Дома достаточно 10 минут примеров в день.",
      aiKicker: "Yagona AI", aiTitle: "Искусственный интеллект — в ежедневной работе, а не для витрины",
      aiSub: "Каждая AI-функция решает конкретную задачу центра. Последнее слово всегда за человеком.",
      ai1: "Проверка тетрадей", ai1t: "Ошибки по фото: «где — что — как правильно» и предложенная оценка. Фото не хранится.",
      ai2: "Риск ухода", ai2t: "По посещаемости, оплатам и оценкам — кто может уйти и кому позвонить сегодня.",
      ai3: "Отчёт родителям", ai3t: "Тёплый еженедельный отчёт — учитель правит и отправляет в Telegram.",
      ai4: "Личный репетитор", ai4t: "Пошаговый ответ на любой вопрос, разбор фото и файлов, анализ учёбы самого ученика.",
      ai5: "Генератор заданий", ai5t: "Новые задачи по слабым темам группы. Если AI ошибся — код исправит ответ.",
      ai6: "Тренировка слов", ai6t: "Повторение по Лейтнеру, тесты и составление предложений — AI проверяет.",
      appKicker: "Мобильное приложение", appTitle: "Ученик и учитель — всегда в кармане",
      appSub: "Сдать задание фотографией, увидеть следующий урок, повторить слова и спросить Yagona AI — с телефона.",
      app1: "Сдача тетради фотографией", app2: "Уведомления об уроках, заданиях и оплатах", app3: "Один аккаунт — несколько центров",
      hDate: "Вторник, 17 ноября", hHello: "Добрый день, Сардор", hNext: "Следующий урок · 16:00", hSubject: "Математика", hRoom: "Каб. A-101 · Н. Каримова",
      hq1: "Расписание", hq2: "Задания", hq3: "Слова", hq4: "Оценки",
      snKind: "Составьте предложение", snOk: "Отлично, слово использовано верно!", snMore: "Ещё пример: She sounded confident.",
      fSec: "с", f1: "проверка тетради с AI", f2: "репетитор для ученика", f3: "языка: узбекский, русский, английский", f4: "приложение — для всех ролей",
      faqKicker: "Вопросы", faqTitle: "Частые вопросы",
      q1: "Сколько времени занимает запуск?", q1a: "Центр, группы и учеников можно внести за день. Список можно загрузить из Excel — остальное настроим вместе.",
      q2: "AI сам ставит оценки?", q2a: "Нет. AI только предлагает и показывает ошибки. Итоговую оценку всегда подтверждает учитель.",
      q3: "Данные в безопасности?", q3a: "Данные каждого центра изолированы от других. Фото тетради не хранится, в AI уходит только необходимое.",
      q4: "А если у нас несколько филиалов?", q4a: "С одним аккаунтом можно переключаться между центрами и филиалами в два нажатия.",
      q5: "Работает при медленном интернете?", q5a: "Да. Приложение лёгкое, страницы открываются быстро, а если AI не ответил — сработает готовый шаблон.",
      ctaTitle: "Попробуйте в своём центре", ctaSub: "Покажем короткое демо, ответим на вопросы и настроим под ваш центр.",
      fName: "Ваше имя", fPhone: "Телефон", fCenter: "Название центра", fSend: "Запросить демо",
      fNote: "Заявка откроется в вашем почтовом приложении и уйдёт на hello@yagona.app.",
      fNeed: "Укажите имя и телефон.", fOpened: "Открыли письмо в почтовом приложении — осталось нажать «Отправить».",
      mailSubject: "Заявка на демо Yagona",
    },
    en: {
      skip: "Skip to content",
      navHow: "How it works", navAi: "Yagona AI", navApp: "App", navFaq: "FAQ",
      login: "Sign in", ctaDemo: "Request a demo", ctaHow: "See how it works", ctaWatch: "Watch the demo",
      dvKicker: "Live demo", dvTitle: "One minute with Yagona AI", dvLive: "live demo",
      dvSub: "A centre owner, a teacher, a student and a parent each ask their own question. See how Yagona AI answers.",
      dvNote: "Demo script — the real screens are in the app.",
      scKicker: "Real screens", scTitle: "Beautiful, clear and in your language",
      scSub: "These are not mock-ups — they are real Yagona pages. Every role gets its own workspace.",
      scOwner: "Manager", scPhone: "On the phone",
      scOwnerCap: "Manager workspace: revenue, debts, the weekly AI digest and churn risk — on one screen.",
      scTeacherCap: "Teacher workspace: quick actions, today's lessons and work waiting for a grade.",
      scStudentCap: "Yagona AI tutor: saved chats, formulas and step-by-step solutions.",
      scPhoneCap: "On the phone: word practice and Yagona AI — always with the student.",
      heroEyebrow: "A platform for learning centres",
      heroTitle: "Your learning centre in one app — with Yagona AI",
      heroLead: "Schedule, attendance, payments and homework in one place. Yagona AI checks notebooks from a photo, spots students who may leave and writes reports for parents.",
      heroP1: "For owners, teachers, students and parents", heroP2: "In Uzbek, Russian and English", heroP3: "Website and mobile app",
      mDashHello: "Good afternoon, Dilshod", mDashSub: "Inha Academy · 14 lessons today", mDashAi: "AI digest ready",
      mKpiStudents: "Students", mKpiIncome: "Revenue, month", mMln: "M", mKpiAtt: "Attendance", mKpiRisk: "At risk", mKpiRiskNote: "to call",
      mChart: "Weekly revenue", mRisk: "At risk of leaving", mRisk1: "missed 3 lessons", mRisk2: "payment overdue", mRisk3: "grades dropped", mHigh: "high", mMid: "medium",
      mOnline: "online", mChatQ: "How do I solve 2x + 3 = 11?", mChatA1: "Move 3 to the right and change its sign:", mLab: "Checked by Yagona Lab", mAsk: "Ask a question…",
      rOwner: "Centre owner", rOwnerT: "Money, students and staff at a glance",
      rTeacher: "Teacher", rTeacherT: "Attendance, homework and checking — fast",
      rStudent: "Student", rStudentT: "Homework, words and a personal tutor",
      rParent: "Parent", rParentT: "A weekly report about their child",
      howKicker: "How it works", howTitle: "Every role gets its job done in a few taps",
      howSub: "Pick a role — see the screen they use and how their day goes.",
      o1: "One screen in the morning", o1t: "Revenue, debtors, attendance and today's lessons — no reports to collect.",
      o2: "Churn risk in advance", o2t: "AI shows who may leave, why, and whom to call today.",
      o3: "Weekly AI digest", o3t: "3 insights and 3 concrete actions for the week — ready on Monday.",
      dTitle: "Weekly AI digest", dWeek: "Nov 11–17", dInsights: "Insights", dActions: "Do this week",
      d1: "Revenue is 8% above last week", d2: "Attendance in Math B fell to 74%", d3: "5 new leads — 2 booked a trial lesson",
      a1: "Call Jasur T.'s parents", a2: "Remind 3 debtors", a3: "Add an extra lesson for Math B",
      t1: "Attendance in one tap", t1t: "The lesson starts — mark the list, parents get notified.",
      t2: "Check a notebook from a photo", t2t: "Take a photo — AI finds the mistakes and suggests a mark. You set the final one.",
      t3: "AI writes the tasks", t3t: "Tasks on the group's weak topics — answers verified by code.",
      cTitle: "AI check", cTime: "5 seconds", cSuggest: "Suggested", cWhere: "Line 2", cWhat: "+3 should move across as −3", cConfirm: "Confirm",
      s1: "What to do today", s1t: "Next lesson, homework due soon and words to review — on the home screen.",
      s2: "Word practice", s2t: "Multiple choice, word from translation and your own sentence — checked by AI.",
      s3: "A personal tutor 24/7", s3t: "Any question — explanations, solution steps and an analysis of the student's own grades.",
      qTitle: "Word practice", qKind: "Choose the translation", qo1: "opportunity", qo2: "achievement", qo3: "experience", qo4: "goal",
      p1: "Report in Telegram", p1t: "The teacher sends it in one tap — warm, specific and with numbers.",
      p2: "Attendance and payments", p2t: "A message comes if the child misses a lesson or a payment is due.",
      p3: "What to focus on", p3t: "Weak topics and how to help at home.",
      tgBot: "bot", tgHello: "Hello! Sardor's weekly report:", tgAtt: "Attendance: 5 of 5 lessons",
      tgGrades: "Grades: maths 4.6 · English 4.8", tgWeak: "Focus on: quadratic equations", tgTip: "10 minutes of practice a day at home is enough.",
      aiKicker: "Yagona AI", aiTitle: "AI in everyday work, not for show",
      aiSub: "Every AI feature solves a specific problem of a centre. A person always has the final say.",
      ai1: "Notebook checking", ai1t: "Mistakes from a photo: where — what — how it should be, plus a suggested mark. The photo is not stored.",
      ai2: "Churn risk", ai2t: "From attendance, payments and grades — who may leave and whom to call today.",
      ai3: "Report for parents", ai3t: "A warm weekly report — the teacher edits it and sends it to Telegram.",
      ai4: "Personal tutor", ai4t: "Step-by-step answers to any question, photo and file analysis, and a look at the student's own progress.",
      ai5: "Task generator", ai5t: "New tasks from the group's weak topics. If the AI is wrong, code corrects the answer.",
      ai6: "Word practice", ai6t: "Leitner reviews, tests and writing sentences — checked by AI.",
      appKicker: "Mobile app", appTitle: "Students and teachers — always in their pocket",
      appSub: "Hand in homework with a photo, see the next lesson, review words and ask Yagona AI — on the phone.",
      app1: "Hand in a notebook with a photo", app2: "Notifications about lessons, homework and payments", app3: "One account — several centres",
      hDate: "Tuesday, 17 November", hHello: "Good afternoon, Sardor", hNext: "Next lesson · 16:00", hSubject: "Mathematics", hRoom: "Room A-101 · N. Karimova",
      hq1: "Schedule", hq2: "Homework", hq3: "Words", hq4: "Grades",
      snKind: "Make a sentence", snOk: "Great, the word is used correctly!", snMore: "Another example: She sounded confident.",
      fSec: "s", f1: "to check a notebook with AI", f2: "tutor for every student", f3: "languages: Uzbek, Russian, English", f4: "app for every role",
      faqKicker: "FAQ", faqTitle: "Frequently asked questions",
      q1: "How long does it take to start?", q1a: "The centre, groups and students can be added in a day. Lists can be imported from Excel — we set up the rest together.",
      q2: "Does the AI give grades by itself?", q2a: "No. AI only suggests and points out mistakes. The teacher always confirms the final grade.",
      q3: "Is the data safe?", q3a: "Each centre's data is isolated from the others. Notebook photos are not stored; only what is needed goes to the AI.",
      q4: "What if we have several branches?", q4a: "One account switches between centres and branches in two taps.",
      q5: "Does it work on slow internet?", q5a: "Yes. The app is light, pages open fast, and if the AI does not answer a ready template is used.",
      ctaTitle: "Try it in your centre", ctaSub: "We'll show a short demo, answer your questions and set it up for your centre.",
      fName: "Your name", fPhone: "Phone", fCenter: "Centre name", fSend: "Request a demo",
      fNote: "The request opens in your mail app and goes to hello@yagona.app.",
      fNeed: "Please enter your name and phone.", fOpened: "We opened an email in your mail app — just press Send.",
      mailSubject: "Yagona demo request",
    },
  };

  var nodes = Array.prototype.slice.call(document.querySelectorAll("[data-i18n]"));
  T.uz = { fNeed: "Ism va telefonni kiriting.", fOpened: "Pochta ilovangizda xat ochildi — «Yuborish»ni bosing.", mailSubject: "Yagona demo so‘rovi" };
  nodes.forEach(function (el) {
    T.uz[el.getAttribute("data-i18n")] = el.textContent;
  });

  var current = "uz";
  function tr(key) {
    return (T[current] && T[current][key]) || T.uz[key] || "";
  }

  function setLang(lang) {
    if (!T[lang]) lang = "uz";
    current = lang;
    document.documentElement.lang = lang;
    nodes.forEach(function (el) {
      var value = tr(el.getAttribute("data-i18n"));
      if (value) el.textContent = value;
    });
    Array.prototype.forEach.call(document.querySelectorAll(".lang button"), function (btn) {
      btn.setAttribute("aria-pressed", String(btn.getAttribute("data-lang") === lang));
    });
    document.dispatchEvent(new CustomEvent("yagona:lang", { detail: lang }));
    try {
      localStorage.setItem("yagona-landing-lang", lang);
    } catch (e) {
      /* private mode: the choice is simply not remembered */
    }
  }

  Array.prototype.forEach.call(document.querySelectorAll(".lang button"), function (btn) {
    btn.addEventListener("click", function () {
      setLang(btn.getAttribute("data-lang"));
    });
  });

  var saved = null;
  try {
    saved = localStorage.getItem("yagona-landing-lang");
  } catch (e) {
    saved = null;
  }
  var browser = (navigator.language || "uz").slice(0, 2).toLowerCase();
  setLang(saved || (browser === "ru" || browser === "en" ? browser : "uz"));

  /* ---------- tabs: each tablist on its own (arrow keys move between tabs) ---------- */
  Array.prototype.forEach.call(document.querySelectorAll('[role="tablist"]'), function (list) {
    var tabs = Array.prototype.slice.call(list.querySelectorAll('[role="tab"]'));
    function selectTab(tab) {
      tabs.forEach(function (item) {
        var on = item === tab;
        item.setAttribute("aria-selected", String(on));
        item.tabIndex = on ? 0 : -1;
        document.getElementById(item.getAttribute("aria-controls")).hidden = !on;
      });
    }
    tabs.forEach(function (tab, index) {
      tab.addEventListener("click", function () {
        selectTab(tab);
      });
      tab.addEventListener("keydown", function (event) {
        var step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
        if (!step) return;
        event.preventDefault();
        var next = tabs[(index + step + tabs.length) % tabs.length];
        selectTab(next);
        next.focus();
      });
    });
  });

  /* ---------- header: border on scroll, mobile menu ---------- */
  var nav = document.querySelector(".nav");
  function onScroll() {
    nav.classList.toggle("is-scrolled", window.scrollY > 8);
  }
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  var burger = document.querySelector(".burger");
  var links = document.getElementById("navLinks");
  burger.addEventListener("click", function () {
    var open = links.classList.toggle("is-open");
    burger.setAttribute("aria-expanded", String(open));
  });
  Array.prototype.forEach.call(links.querySelectorAll("a"), function (a) {
    a.addEventListener("click", function () {
      links.classList.remove("is-open");
      burger.setAttribute("aria-expanded", "false");
    });
  });

  /* ---------- reveal on scroll ---------- */
  var reveals = document.querySelectorAll(".reveal");
  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-in");
            io.unobserve(entry.target);
          }
        });
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.08 },
    );
    Array.prototype.forEach.call(reveals, function (el) {
      io.observe(el);
    });
  } else {
    Array.prototype.forEach.call(reveals, function (el) {
      el.classList.add("is-in");
    });
  }

  /* ---------- demo request: a prepared email in the visitor's mail app ---------- */
  var form = document.getElementById("demoForm");
  var note = document.getElementById("formNote");
  form.addEventListener("submit", function (event) {
    event.preventDefault();
    var name = form.elements.name.value.trim();
    var phone = form.elements.phone.value.trim();
    var center = form.elements.center.value.trim();
    form.elements.name.setAttribute("aria-invalid", String(!name));
    form.elements.phone.setAttribute("aria-invalid", String(!phone));
    if (!name || !phone) {
      note.textContent = tr("fNeed");
      return;
    }
    var body = [tr("fName") + ": " + name, tr("fPhone") + ": " + phone, tr("fCenter") + ": " + (center || "—")].join("\n");
    window.location.href =
      "mailto:" + DEMO_EMAIL + "?subject=" + encodeURIComponent(tr("mailSubject")) + "&body=" + encodeURIComponent(body);
    note.textContent = tr("fOpened");
  });

  document.getElementById("year").textContent = String(new Date().getFullYear());
})();
