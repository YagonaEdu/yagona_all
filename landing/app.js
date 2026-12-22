/* Yagona landing: language switch (UZ / RU / EN), role tabs, mobile menu,
   and the demo request (opens a ready message in Telegram). */
(function () {
  "use strict";

  var TELEGRAM = "https://t.me/yagona_app";
  document.documentElement.classList.add("js");

  /* ---------- texts (Uzbek comes from the HTML itself) ---------- */
  var T = {
    ru: {
      skip: "Перейти к содержимому",
      navProduct: "Продукт",
      navAi: "Yagona AI",
      navPrice: "Цены",
      navFaq: "Вопросы",
      ctaDemo: "Запросить демо",
      syTitle: "В нашем знаке три вещи",
      sy1: "Книга",
      sy1t: "Уроки, задания и оценки собираются в одном месте.",
      sy2: "Ученик",
      sy2t: "Всё вокруг него: посещаемость, результаты и помощь.",
      sy3: "Центр",
      sy3t: "Расписание, оплаты и команда под одной крышей. Отсюда и имя: yagona по-узбекски значит «единый».",
      heroEyebrow: "CRM и мобильное приложение для учебных центров",
      heroT1: "Управление центром —",
      heroT2: "в одном приложении.",
      ctaTry: "14 дней бесплатно",
      ctaWatch: "Смотреть AI-демо",
      kv1: "4 роли",
      kl1: "владелец, учитель, ученик и родители — в одной системе",
      kv2: "3 языка",
      kl2: "узбекский, русский и английский",
      kv3: "5 секунд",
      kl3: "проверка тетради с AI",
      kv4: "7 дней",
      kl4: "от подключения до полной работы",
      dv2: "Отвечает на узбекском, русском или английском",
      dv3: "Последнее слово — всегда за человеком",
      heroLead: "Расписание, посещаемость, оплаты и домашние задания — в одном месте. Yagona AI проверяет тетрадь по фото, заранее показывает, кто может уйти, и пишет отчёты родителям.",
      rOwner: "Владелец центра",
      rTeacher: "Учитель",
      rStudent: "Ученик",
      rParent: "Родители",
      whyTitle: "Центр работает как система, а не как таблица",
      whySub: "Сегодня одно и то же делается дважды: из тетради в Excel, из Excel в Telegram. В Yagona всё записывается один раз и видно везде.",
      baBefore: "Сейчас",
      b1: "Посещаемость в тетради, потом её переписывают в Excel",
      b2: "Оплаты сверяют вручную, должников держат в голове",
      b3: "Родители звонят: «когда урок, сколько осталось?»",
      b4: "Об уходе ученика узнаёте, только когда не пришла оплата",
      b5: "Учитель проверяет тетради по вечерам",
      baAfter: "С Yagona",
      a1x: "Посещаемость в одно нажатие на уроке — отчёт готов сам",
      a2x: "Оплаты и долги автоматически, напоминания уходят сами",
      a3x: "Родители и ученик видят всё в приложении",
      a4x: "AI заранее показывает, кто может уйти",
      a5x: "AI проверяет тетрадь за 5 секунд, оценку ставит учитель",
      clTitle: "Сколько времени в месяц уходит на ручную работу?",
      clSub: "Мешает не Excel — мешает писать одно и то же дважды. Укажите число учеников и учителей.",
      clStudents: "Ученики",
      clTeachers: "Учителя",
      clLost: "Каждый месяц уходит на ручную работу",
      clHours: "часов",
      clDays: "Это рабочих дней по 8 часов —",
      cr1: "Перенос журналов и отчётов в таблицы",
      cr2: "Ручная сверка оплат и абонементов",
      cr3: "Ответы на вопросы, ответ на которые уже есть",
      clMin: "минут/мес",
      clPlan: "Ваш тариф:",
      sumMonth: "сум/мес",
      howTitle: "У каждой роли — свой кабинет",
      ai1: "Проверка тетрадей",
      ai1t: "Ошибки по фото: «где — что — как правильно» и предложенная оценка. Фото не хранится.",
      ai2: "Риск ухода",
      ai2t: "По посещаемости, оплатам и оценкам — кто может уйти и кому позвонить сегодня.",
      ai3: "Отчёт родителям",
      ai3t: "Тёплый еженедельный отчёт — учитель правит и отправляет в Telegram.",
      ai4: "Личный репетитор",
      ai4t: "Пошаговый ответ на любой вопрос, разбор фото и файлов, анализ учёбы самого ученика.",
      ai5: "Генератор заданий",
      ai5t: "Новые задачи по слабым темам группы. Если AI ошибся — код исправит ответ.",
      ai6: "Тренировка слов",
      ai6t: "Повторение по Лейтнеру, тесты и составление предложений — AI проверяет.",
      stTitle: "Рабочий кабинет за неделю",
      stD1: "1-й день",
      st1: "Подключаем центр",
      st1t: "Кабинет центра, владелец и лицензия: CRM + приложение.",
      stD3: "3-й день",
      st2: "Настраиваем работу",
      st2t: "Сотрудники и роли, курсы, группы, лиды и расписание. Списки загрузим из Excel.",
      stD7: "7-й день",
      st3: "Открываем ученикам",
      st3t: "Каждый ученик получает вход в приложение. Центр видит всё в вебе.",
      pTitle: "Цена зависит только от числа учеников",
      pSub: "Все модули в каждом тарифе. Считаются только активные ученики — с действующим абонементом.",
      pHow: "Сколько учеников в вашем центре?",
      pUpTo100: "до 100 учеников",
      t50: "до 50",
      t100: "до 100",
      t150: "до 150",
      t200: "до 200",
      t300: "до 300",
      t500: "до 500",
      t1000: "до 1 000",
      tMore: "больше 1 000",
      tFrom: "от 2 800 000",
      pTrial: "Пробный",
      pTrialT: "14 дней бесплатно",
      pc1: "CRM центра",
      pc2: "Кабинет сотрудников",
      pc3: "Приложение ученика и Yagona AI",
      pTry: "Попробовать",
      pAll: "Без доплат",
      pAllT: "Всё включено",
      pc4: "CRM, ученики, расписание, посещаемость, оплаты",
      pc5: "Все филиалы и сотрудники — без доплаты",
      pc6: "Подключение, обучение и поддержка",
      pConnect: "Подключить",
      pPay: "Оплата",
      pPayT: "Помесячно, без срока",
      pc7: "Оплатите год — работайте 14 месяцев",
      pc8: "Не берём процент с оплат ваших учеников",
      pc9: "Данные в Excel в любой момент",
      pTerms: "Узнать условия",
      faqTitle: "Частые вопросы",
      q1: "Сколько времени занимает запуск?",
      q1a: "Центр, группы и учеников можно внести за день. Список можно загрузить из Excel — остальное настроим вместе.",
      q2: "AI сам ставит оценки?",
      q2a: "Нет. AI только предлагает и показывает ошибки. Итоговую оценку всегда подтверждает учитель.",
      q3: "Данные в безопасности?",
      q3a: "Данные каждого центра изолированы от других. Фото тетради не хранится, в AI уходит только необходимое.",
      q4: "А если у нас несколько филиалов?",
      q4a: "С одним аккаунтом можно переключаться между центрами и филиалами в два нажатия.",
      q5: "Работает при медленном интернете?",
      q5a: "Да. Приложение лёгкое, страницы открываются быстро, а если AI не ответил — сработает готовый шаблон.",
      ctaTitle: "Попробуйте в своём центре",
      ctaSub: "Покажем короткое демо, ответим на вопросы и настроим под ваш центр.",
      fName: "Ваше имя",
      fPhone: "Телефон",
      fCenter: "Название центра",
      fSendTg: "Отправить в Telegram",
      fNoteTg: "Заявка откроется в Telegram готовым сообщением — останется нажать «Отправить».",
      cCall: "Позвонить",
      fNeed: "Укажите имя и телефон.",
      fOpened: "Открыли Telegram — осталось нажать «Отправить».",
      msgHead: "Заявка на демо Yagona",
      perStudent: "≈ {n} сум за ученика",
      individual: "Индивидуальное предложение",
      navStart: "Подключение",
      howSub: "Все работают в одной системе, но каждый видит только то, что нужно ему.",
      roH: "Всё, что происходит в центре, на одном экране",
      roP: "От лидов до финансов: данные вносят один раз, отчёт собирается сам.",
      ro1: "Лиды и пробные уроки",
      ro2: "Расписание, кабинеты и группы",
      ro3: "Оплаты, долги и финансы",
      ro4: "Недельный AI-дайджест и риск ухода",
      rtH: "Больше времени на урок, меньше на бумаги",
      rtP: "Посещаемость, задания и оценки в одном окне. AI помогает с проверкой, оценку ставит учитель.",
      rt1: "Посещаемость всей группы в одно нажатие",
      rt2: "Проверка тетради по фото",
      rt3: "Новые задания по слабым темам",
      rt4: "Материалы и результаты по группам",
      rsH: "Учёба в телефоне, всегда под рукой",
      rsP: "Расписание, задания и оценки в приложении. Непонятное Yagona AI объяснит по шагам.",
      rs1: "Сдача домашних заданий из приложения",
      rs2: "AI-репетитор в любое время",
      rs3: "Тренировка слов и экзамены",
      rs4: "Тесты для самопроверки",
      rpH: "Родители в курсе без звонков",
      rpP: "Был ли ребёнок на уроке, какие оценки и сколько платить: всё в кабинете.",
      rp1: "Посещаемость и оценки",
      rp2: "Комментарии учителя",
      rp3: "Счета и история оплат",
      rp4: "Недельный отчёт в Telegram",
      dvTitle: "Yagona AI берёт на себя ежедневную рутину",
      dvSub: "Риск ухода, проверка тетради, репетитор и отчёт родителям. Посмотрите на четырёх примерах.",
      dv1: "Опирается на посещаемость, оплаты и оценки",
      dvLive: "пример",
      dvNote: "Пример показан в виде чата. В приложении у каждой функции свой раздел.",
      heroNote: "Подключение, обучение и поддержка входят в тариф",
      scParent: "Отчёт",
      footPrivacy: "Политика конфиденциальности",
      footOffer: "Оферта",
      metaTitle: "Yagona — CRM для учебных центров и мобильное приложение",
      metaDesc: "CRM для учебных центров Узбекистана: лиды, расписание, посещаемость, оплаты и домашние задания. Yagona AI проверяет тетради. 14 дней бесплатно.",
      altBilling: "Yagona: оплаты, долги и график поступлений",
      altSchedule: "Расписание занятий на неделю",
      altJournal: "Журнал группы: отметка посещаемости",
      altStudent: "Кабинет ученика: главная страница",
      altParent: "Кабинет родителя: оценки и посещаемость",
      altPhone: "Мобильное приложение Yagona: тренировка слов",
      fPhoneBad: "Проверьте номер: нужно минимум 9 цифр.",
      fBlocked: "Telegram не открылся. Напишите нам: @yagona_app",
    },
    en: {
      skip: "Skip to content",
      navProduct: "Product",
      navAi: "Yagona AI",
      navPrice: "Pricing",
      navFaq: "FAQ",
      ctaDemo: "Request a demo",
      syTitle: "Our mark holds three things",
      sy1: "A book",
      sy1t: "Lessons, homework and grades come together in one place.",
      sy2: "A student",
      sy2t: "Everything is built around them: attendance, results and help.",
      sy3: "A centre",
      sy3t: "Schedule, payments and the team under one roof. Hence the name: yagona is Uzbek for “united as one”.",
      heroEyebrow: "CRM and mobile app for learning centres",
      heroT1: "Run your centre —",
      heroT2: "from one app.",
      ctaTry: "Try 14 days free",
      ctaWatch: "Watch the AI demo",
      kv1: "4 roles",
      kl1: "owner, teacher, student and parent — in one system",
      kv2: "3 languages",
      kl2: "Uzbek, Russian and English",
      kv3: "5 seconds",
      kl3: "to check a notebook with AI",
      kv4: "7 days",
      kl4: "from setup to full use",
      dv2: "Answers in Uzbek, Russian or English",
      dv3: "A person always has the final say",
      heroLead: "Schedule, attendance, payments and homework in one place. Yagona AI checks notebooks from a photo, shows who may leave before they do, and writes reports for parents.",
      rOwner: "Centre owner",
      rTeacher: "Teacher",
      rStudent: "Student",
      rParent: "Parent",
      whyTitle: "Your centre runs as a system, not a spreadsheet",
      whySub: "Today the same work is done twice: from the notebook to Excel, from Excel to Telegram. In Yagona everything is entered once and seen everywhere.",
      baBefore: "Today",
      b1: "Attendance in a notebook, then copied into Excel",
      b2: "Payments checked by hand, debtors kept in your head",
      b3: "Parents call: “when is the lesson, how much is left?”",
      b4: "You learn a student left only when the payment doesn't come",
      b5: "Teachers check notebooks in the evening",
      baAfter: "With Yagona",
      a1x: "Attendance in one tap during the lesson — the report builds itself",
      a2x: "Payments and debts are automatic, reminders go out on their own",
      a3x: "Parents and students see everything in the app",
      a4x: "AI shows in advance who may leave",
      a5x: "AI checks a notebook in 5 seconds, the teacher sets the mark",
      clTitle: "How much time goes to manual work each month?",
      clSub: "Excel isn't the problem — writing the same thing twice is. Enter your number of students and teachers.",
      clStudents: "Students",
      clTeachers: "Teachers",
      clLost: "Lost to manual work every month",
      clHours: "hours",
      clDays: "In 8-hour working days —",
      cr1: "Copying registers and reports into spreadsheets",
      cr2: "Matching payments and passes by hand",
      cr3: "Answering questions that already have an answer",
      clMin: "min/month",
      clPlan: "Your plan:",
      sumMonth: "UZS/month",
      howTitle: "Every role has its own workspace",
      ai1: "Notebook checking",
      ai1t: "Mistakes from a photo: where — what — how it should be, plus a suggested mark. The photo is not stored.",
      ai2: "Churn risk",
      ai2t: "From attendance, payments and grades — who may leave and whom to call today.",
      ai3: "Report for parents",
      ai3t: "A warm weekly report — the teacher edits it and sends it to Telegram.",
      ai4: "Personal tutor",
      ai4t: "Step-by-step answers to any question, photo and file analysis, and a look at the student's own progress.",
      ai5: "Task generator",
      ai5t: "New tasks from the group's weak topics. If the AI is wrong, code corrects the answer.",
      ai6: "Word practice",
      ai6t: "Leitner reviews, tests and writing sentences — checked by AI.",
      stTitle: "A working system in one week",
      stD1: "Day 1",
      st1: "We connect your centre",
      st1t: "Centre workspace, owner and licence: CRM + app.",
      stD3: "Day 3",
      st2: "We set up the work",
      st2t: "Staff and roles, courses, groups, leads and schedule. We import your lists from Excel.",
      stD7: "Day 7",
      st3: "We open it to students",
      st3t: "Every student gets access to the app. The centre sees everything on the web.",
      pTitle: "The price depends only on the number of students",
      pSub: "Every module in every plan. Only active students — with a valid pass — are counted.",
      pHow: "How many students does your centre have?",
      pUpTo100: "up to 100 students",
      t50: "up to 50",
      t100: "up to 100",
      t150: "up to 150",
      t200: "up to 200",
      t300: "up to 300",
      t500: "up to 500",
      t1000: "up to 1,000",
      tMore: "over 1,000",
      tFrom: "from 2,800,000",
      pTrial: "Trial",
      pTrialT: "14 days free",
      pc1: "Centre CRM",
      pc2: "Staff workspace",
      pc3: "Student app and Yagona AI",
      pTry: "Try it",
      pAll: "No extra fees",
      pAllT: "Everything included",
      pc4: "CRM, students, schedule, attendance, payments",
      pc5: "All branches and staff — at no extra cost",
      pc6: "Setup, training and support",
      pConnect: "Get connected",
      pPay: "Payment",
      pPayT: "Monthly, no lock-in",
      pc7: "Pay for a year — use it for 14 months",
      pc8: "We take no cut of your students' payments",
      pc9: "Export your data to Excel at any time",
      pTerms: "See the terms",
      faqTitle: "Frequently asked questions",
      q1: "How long does it take to start?",
      q1a: "The centre, groups and students can be added in a day. Lists can be imported from Excel — we set up the rest together.",
      q2: "Does the AI give grades by itself?",
      q2a: "No. AI only suggests and points out mistakes. The teacher always confirms the final grade.",
      q3: "Is the data safe?",
      q3a: "Each centre's data is isolated from the others. Notebook photos are not stored; only what is needed goes to the AI.",
      q4: "What if we have several branches?",
      q4a: "One account switches between centres and branches in two taps.",
      q5: "Does it work on slow internet?",
      q5a: "Yes. The app is light, pages open fast, and if the AI does not answer a ready template is used.",
      ctaTitle: "Try it in your centre",
      ctaSub: "We'll show a short demo, answer your questions and set it up for your centre.",
      fName: "Your name",
      fPhone: "Phone",
      fCenter: "Centre name",
      fSendTg: "Send via Telegram",
      fNoteTg: "The request opens in Telegram as a ready message — just press Send.",
      cCall: "Call",
      fNeed: "Please enter your name and phone.",
      fOpened: "Telegram is open — just press Send.",
      msgHead: "Yagona demo request",
      perStudent: "≈ {n} UZS per student",
      individual: "Individual offer",
      navStart: "Getting started",
      howSub: "Everyone works in one system, and each person sees only what they need.",
      roH: "Everything in your centre on one screen",
      roP: "From leads to finance: data is entered once and the report builds itself.",
      ro1: "Leads and trial lessons",
      ro2: "Schedule, rooms and groups",
      ro3: "Payments, debts and finance",
      ro4: "Weekly AI digest and churn risk",
      rtH: "More time for the lesson, less for paperwork",
      rtP: "Attendance, homework and grades in one window. AI helps with checking, the teacher sets the grade.",
      rt1: "Whole-group attendance in one tap",
      rt2: "Notebook checking from a photo",
      rt3: "New tasks for weak topics",
      rt4: "Materials and results by group",
      rsH: "Learning on the phone, always at hand",
      rsP: "Schedule, homework and grades in the app. Yagona AI explains hard parts step by step.",
      rs1: "Hand in homework from the app",
      rs2: "An AI tutor at any time",
      rs3: "Word practice and exams",
      rs4: "Self-check tests",
      rpH: "Parents stay informed without calling",
      rpP: "Whether the child attended, what grades they got and what is due: all in one place.",
      rp1: "Attendance and grades",
      rp2: "Teacher comments",
      rp3: "Invoices and payment history",
      rp4: "Weekly report in Telegram",
      dvTitle: "Yagona AI takes on the daily routine",
      dvSub: "Churn risk, notebook checks, a tutor and reports for parents. See four examples.",
      dv1: "Works from attendance, payments and grades",
      dvLive: "example",
      dvNote: "Shown as a chat. In the app each feature has its own section.",
      heroNote: "Setup, training and support are included in every plan",
      scParent: "Report",
      footPrivacy: "Privacy policy",
      footOffer: "Terms",
      metaTitle: "Yagona — CRM and mobile app for learning centres",
      metaDesc: "CRM for learning centres in Uzbekistan: leads, schedule, attendance, payments and homework in one app. Yagona AI checks notebooks. Free for 14 days.",
      altBilling: "Yagona: payments, debts and income chart",
      altSchedule: "Class schedule: week view",
      altJournal: "Group register: marking attendance",
      altStudent: "Student account: home page",
      altParent: "Parent account: grades and attendance",
      altPhone: "Yagona mobile app: vocabulary practice",
      fPhoneBad: "Check the number: at least 9 digits are needed.",
      fBlocked: "Telegram did not open. Write to us: @yagona_app",
    },
  };
  var nodes = Array.prototype.slice.call(document.querySelectorAll("[data-i18n]"));
  var pictures = Array.prototype.slice.call(document.querySelectorAll("[data-i18n-alt]"));
  /* build.mjs makes a ready page for each language (/uz/, /ru/, /en/): there the switch is a plain link */
  var ready = document.documentElement.hasAttribute("data-ready");
  T.uz = { metaTitle: document.title, metaDesc: document.querySelector('meta[name="description"]').content, fPhoneBad: "Raqamni tekshiring: kamida 9 ta raqam kerak.", fBlocked: "Telegram ochilmadi. Bizga yozing: @yagona_app", fNeed: "Ism va telefonni kiriting.", fOpened: "Telegram ochildi — «Yuborish»ni bosing.", msgHead: "Yagona demo so‘rovi", perStudent: "≈ o‘quvchi boshiga {n} so‘m", individual: "Individual taklif" };
  nodes.forEach(function (el) {
    T.uz[el.getAttribute("data-i18n")] = el.textContent;
  });
  pictures.forEach(function (el) {
    T.uz[el.getAttribute("data-i18n-alt")] = el.alt;
  });

  var current = "uz";
  function tr(key) {
    return (T[current] && T[current][key]) || T.uz[key] || "";
  }

  function setLang(lang) {
    if (!T[lang]) lang = "uz";
    current = lang;
    document.documentElement.lang = lang;
    document.title = tr("metaTitle");
    document.querySelector('meta[name="description"]').content = tr("metaDesc");
    nodes.forEach(function (el) {
      var value = tr(el.getAttribute("data-i18n"));
      if (value) el.textContent = value;
    });
    pictures.forEach(function (el) {
      el.alt = tr(el.getAttribute("data-i18n-alt"));
    });
    Array.prototype.forEach.call(document.querySelectorAll(".lang a"), function (link) {
      if (link.getAttribute("data-lang") === lang) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
    document.dispatchEvent(new CustomEvent("yagona:lang", { detail: lang }));
    if (ready) return;
    try {
      localStorage.setItem("yagona-landing-lang", lang);
    } catch (e) {
      /* private mode: the choice is simply not remembered */
    }
  }

  Array.prototype.forEach.call(document.querySelectorAll(".lang a"), function (link) {
    link.addEventListener("click", function (event) {
      if (ready) {
        link.hash = location.hash; /* stay at the same section */
        return;
      }
      event.preventDefault();
      setLang(link.getAttribute("data-lang"));
    });
  });

  /* ?lang=ru in a link (ads, Telegram) opens the page in that language */
  var query = new URLSearchParams(location.search);
  var asked = query.get("lang");
  if (ready) {
    setLang(document.documentElement.lang);
    if (T[asked] && asked !== current) {
      var target = new URL(document.querySelector('.lang a[data-lang="' + asked + '"]').href);
      query.delete("lang");
      target.search = query.toString();
      target.hash = location.hash;
      location.replace(target.href);
    }
  } else {
    /* по умолчанию узбекский; язык браузера не учитываем, только выбор самого посетителя */
    var saved = null;
    try {
      saved = localStorage.getItem("yagona-landing-lang");
    } catch (e) {
      saved = null;
    }
    setLang(T[asked] ? asked : saved || "uz");
  }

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

  function closeMenu(focus) {
    if (!links.classList.contains("is-open")) return;
    links.classList.remove("is-open");
    burger.setAttribute("aria-expanded", "false");
    if (focus) burger.focus();
  }
  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape") closeMenu(true);
  });
  document.addEventListener("click", function (event) {
    if (!nav.contains(event.target)) closeMenu(false);
  });

  /* логотип: плавно наверх (шапка липкая, поэтому #top сам не прокручивает) */
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  Array.prototype.forEach.call(document.querySelectorAll(".brand"), function (a) {
    a.addEventListener("click", function (e) {
      e.preventDefault();
      links.classList.remove("is-open");
      burger.setAttribute("aria-expanded", "false");
      window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
      if (location.hash) history.replaceState(null, "", location.pathname + location.search);
    });
  });

  /* ---------- demo request: a prepared message in Telegram ---------- */
  var form = document.getElementById("demoForm");
  var note = document.getElementById("formNote");
  form.addEventListener("submit", function (event) {
    event.preventDefault();
    var name = form.elements.name.value.trim();
    var phone = form.elements.phone.value.trim();
    var center = form.elements.center.value.trim();
    var phoneOk = phone.replace(/\D/g, "").length >= 9;
    form.elements.name.setAttribute("aria-invalid", String(!name));
    form.elements.phone.setAttribute("aria-invalid", String(!phoneOk));
    note.classList.toggle("is-error", !name || !phoneOk);
    if (!name || !phoneOk) {
      note.textContent = tr(name && phone ? "fPhoneBad" : "fNeed");
      form.elements[name ? "phone" : "name"].focus();
      return;
    }
    var body = [tr("msgHead"), tr("fName") + ": " + name, tr("fPhone") + ": " + phone, tr("fCenter") + ": " + (center || "—")].join("\n");
    var opened = window.open(TELEGRAM + "?text=" + encodeURIComponent(body), "_blank");
    if (opened) opened.opener = null;
    note.classList.toggle("is-error", !opened);
    note.textContent = tr(opened ? "fOpened" : "fBlocked");
  });

  window.yagonaTr = tr;

  document.getElementById("year").textContent = String(new Date().getFullYear());
})();
