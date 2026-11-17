/* Yagona landing: language switch (UZ / RU / EN), role tabs, mobile menu,
   reveal on scroll and the demo request (opens a ready message in Telegram). */
(function () {
  "use strict";

  var TELEGRAM = "https://t.me/+998946484450";
  document.documentElement.classList.add("js");

  /* ---------- texts (Uzbek comes from the HTML itself) ---------- */
  var T = {
    ru: {
      skip: "Перейти к содержимому",
      navProduct: "Продукт", navHow: "Как это работает", navAi: "Yagona AI", navPrice: "Цены", navFaq: "Вопросы",
      login: "Войти", ctaDemo: "Запросить демо", ctaSee: "Посмотреть продукт",
      heroPill: "Новое: Yagona AI — помощник для каждой роли",
heroEyebrow: "CRM и мобильное приложение для учебных центров",
      heroT1: "Управление центром —", heroT2: "в одном приложении.",
      ctaTry: "14 дней бесплатно", ctaWatch: "Смотреть AI-демо", heroNote: "Подключение, обучение и поддержка входят в тариф",
      kv1: "4 роли", kl1: "владелец, учитель, ученик и родители — в одной системе", kv2: "3 языка", kl2: "узбекский, русский и английский",
      kv3: "5 секунд", kl3: "проверка тетради с AI", kv4: "7 дней", kl4: "от подключения до полной работы",
      dvKicker: "Yagona AI", dvTitle: "Задайте вопрос — AI ответит по данным вашего центра",
      dvSub: "Владелец, учитель, ученик и родители — каждый задаёт свой вопрос. Посмотрите, как отвечает Yagona AI.",
      dv1: "Знает посещаемость, оплаты и оценки", dv2: "Отвечает на узбекском, русском или английском", dv3: "Последнее слово — всегда за человеком",
      heroLead: "Расписание, посещаемость, оплаты и домашние задания — в одном месте. Yagona AI проверяет тетрадь по фото, заранее показывает, кто может уйти, и пишет отчёты родителям.",
      rOwner: "Владелец центра", rTeacher: "Учитель", rStudent: "Ученик", rParent: "Родители",
      dvLive: "живое демо", dvNote: "Демо-сценарий — настоящие экраны в приложении.",
      whyKicker: "Зачем Yagona", whyTitle: "Центр работает как система, а не как таблица",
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
      prKicker: "Один экран", prTitle: "Весь центр — с одного взгляда",
      prSub: "Доход, долги, посещаемость, уроки на сегодня и выводы AI. Собирать отчёты не нужно.",
      fc1: "Посещаемость отмечена", fc1s: "IELTS · 11 учеников", fc2: "3 ученика могут уйти", fc2s: "AI советует позвонить сегодня",
      clKicker: "Посчитайте на своих цифрах", clTitle: "Сколько времени в месяц уходит на ручную работу?",
      clSub: "Мешает не Excel — мешает писать одно и то же дважды. Укажите число учеников и учителей.",
      clStudents: "Ученики", clTeachers: "Учителя", clLost: "Каждый месяц уходит на ручную работу",
      clHours: "часов", clDays: "Это рабочих дней по 8 часов —",
      cr1: "Перенос журналов и отчётов в таблицы", cr2: "Ручная сверка оплат и абонементов", cr3: "Ответы на вопросы, ответ на которые уже есть",
      clMin: "минут/мес", clPlan: "Ваш тариф:", sumMonth: "сум/мес",
      howKicker: "Как это работает", howTitle: "У каждой роли — свой кабинет",
      o2: "Риск ухода — заранее", o2t: "AI подскажет, кто может уйти, почему и кому позвонить сегодня. Каждый понедельник — AI-дайджест недели.",
      t2: "Проверка тетради по фото", t2t: "Сфотографируйте — AI найдёт ошибки и предложит оценку. Посещаемость в одно нажатие, задания составляет AI.",
      s3: "Личный репетитор 24/7", s3t: "Любой вопрос — объяснение, формулы и пошаговое решение. Чаты сохраняются.",
      scPhone: "На телефоне",
      s2: "Тренировка слов", s2t: "Выбор варианта, слово по переводу и своё предложение — проверяет AI. Всё на телефоне.",
      aiKicker: "Yagona AI", aiTitle2: "Шесть AI-помощников. Одна платформа.",
      aiSub: "Каждая AI-функция решает конкретную задачу центра. Последнее слово всегда за человеком.",
      ai1: "Проверка тетрадей", ai1t: "Ошибки по фото: «где — что — как правильно» и предложенная оценка. Фото не хранится.",
      ai2: "Риск ухода", ai2t: "По посещаемости, оплатам и оценкам — кто может уйти и кому позвонить сегодня.",
      ai3: "Отчёт родителям", ai3t: "Тёплый еженедельный отчёт — учитель правит и отправляет в Telegram.",
      ai4: "Личный репетитор", ai4t: "Пошаговый ответ на любой вопрос, разбор фото и файлов, анализ учёбы самого ученика.",
      ai5: "Генератор заданий", ai5t: "Новые задачи по слабым темам группы. Если AI ошибся — код исправит ответ.",
      ai6: "Тренировка слов", ai6t: "Повторение по Лейтнеру, тесты и составление предложений — AI проверяет.",
      stKicker: "Как подключаем", stTitle: "Рабочий кабинет за неделю",
      stD1: "1-й день", st1: "Подключаем центр", st1t: "Кабинет центра, владелец и лицензия: CRM + приложение.",
      stD3: "3-й день", st2: "Настраиваем работу", st2t: "Сотрудники и роли, курсы, группы, лиды и расписание. Списки загрузим из Excel.",
      stD7: "7-й день", st3: "Открываем ученикам", st3t: "Каждый ученик получает вход в приложение. Центр видит всё в вебе.",
      pKicker: "Тарифы", pTitle: "Цена зависит только от числа учеников",
      pSub: "Все модули в каждом тарифе. Считаются только активные ученики — с действующим абонементом.",
      pHow: "Сколько учеников в вашем центре?", pUpTo100: "до 100 учеников",
      t50: "до 50", t100: "до 100", t150: "до 150", t200: "до 200", t300: "до 300", t500: "до 500", t1000: "до 1 000", tMore: "больше 1 000", tFrom: "от 2 800 000",
      pTrial: "Пробный", pTrialT: "14 дней бесплатно", pc1: "CRM центра", pc2: "Кабинет сотрудников", pc3: "Приложение ученика и Yagona AI", pTry: "Попробовать",
      pAll: "Без доплат", pAllT: "Всё включено", pc4: "CRM, ученики, расписание, посещаемость, оплаты", pc5: "Все филиалы и сотрудники — без доплаты", pc6: "Подключение, обучение и поддержка", pConnect: "Подключить",
      pPay: "Оплата", pPayT: "Помесячно, без срока", pc7: "Оплатите год — работайте 14 месяцев", pc8: "Не берём процент с оплат ваших учеников", pc9: "Данные в Excel в любой момент", pTerms: "Узнать условия",
      fSec: "с", f1: "проверка тетради с AI", f2: "репетитор для ученика", f3: "языка: узбекский, русский, английский", f4: "приложение — для всех ролей",
      faqKicker: "Вопросы", faqTitle: "Частые вопросы",
      q1: "Сколько времени занимает запуск?", q1a: "Центр, группы и учеников можно внести за день. Список можно загрузить из Excel — остальное настроим вместе.",
      q2: "AI сам ставит оценки?", q2a: "Нет. AI только предлагает и показывает ошибки. Итоговую оценку всегда подтверждает учитель.",
      q3: "Данные в безопасности?", q3a: "Данные каждого центра изолированы от других. Фото тетради не хранится, в AI уходит только необходимое.",
      q4: "А если у нас несколько филиалов?", q4a: "С одним аккаунтом можно переключаться между центрами и филиалами в два нажатия.",
      q5: "Работает при медленном интернете?", q5a: "Да. Приложение лёгкое, страницы открываются быстро, а если AI не ответил — сработает готовый шаблон.",
      ctaTitle: "Попробуйте в своём центре", ctaSub: "Покажем короткое демо, ответим на вопросы и настроим под ваш центр.",
      fName: "Ваше имя", fPhone: "Телефон", fCenter: "Название центра", fSendTg: "Отправить в Telegram",
      fNoteTg: "Заявка откроется в Telegram готовым сообщением — останется нажать «Отправить».", cCall: "Позвонить",
      fNeed: "Укажите имя и телефон.", fOpened: "Открыли Telegram — осталось нажать «Отправить».", msgHead: "Заявка на демо Yagona",
      perStudent: "≈ {n} сум за ученика", individual: "Индивидуальное предложение",
    },
    en: {
      skip: "Skip to content",
      navProduct: "Product", navHow: "How it works", navAi: "Yagona AI", navPrice: "Pricing", navFaq: "FAQ",
      login: "Sign in", ctaDemo: "Request a demo", ctaSee: "See the product",
      heroPill: "New: Yagona AI — an assistant for every role",
heroEyebrow: "CRM and mobile app for learning centres",
      heroT1: "Run your centre —", heroT2: "from one app.",
      ctaTry: "Try 14 days free", ctaWatch: "Watch the AI demo", heroNote: "Setup, training and support are included in every plan",
      kv1: "4 roles", kl1: "owner, teacher, student and parent — in one system", kv2: "3 languages", kl2: "Uzbek, Russian and English",
      kv3: "5 seconds", kl3: "to check a notebook with AI", kv4: "7 days", kl4: "from setup to full use",
      dvKicker: "Yagona AI", dvTitle: "Ask a question — the AI answers with your centre data",
      dvSub: "The owner, a teacher, a student and a parent each ask their own question. See how Yagona AI answers.",
      dv1: "Knows attendance, payments and grades", dv2: "Answers in Uzbek, Russian or English", dv3: "A person always has the final say",
      heroLead: "Schedule, attendance, payments and homework in one place. Yagona AI checks notebooks from a photo, shows who may leave before they do, and writes reports for parents.",
      rOwner: "Centre owner", rTeacher: "Teacher", rStudent: "Student", rParent: "Parent",
      dvLive: "live demo", dvNote: "Demo script — the real screens are in the app.",
      whyKicker: "Why Yagona", whyTitle: "Your centre runs as a system, not a spreadsheet",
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
      prKicker: "One screen", prTitle: "The whole centre at a glance",
      prSub: "Revenue, debts, attendance, today's lessons and AI insights. No reports to collect.",
      fc1: "Attendance marked", fc1s: "IELTS · 11 students", fc2: "3 students may leave", fc2s: "AI suggests calling today",
      clKicker: "Count with your own numbers", clTitle: "How much time goes to manual work each month?",
      clSub: "Excel isn't the problem — writing the same thing twice is. Enter your number of students and teachers.",
      clStudents: "Students", clTeachers: "Teachers", clLost: "Lost to manual work every month",
      clHours: "hours", clDays: "In 8-hour working days —",
      cr1: "Copying registers and reports into spreadsheets", cr2: "Matching payments and passes by hand", cr3: "Answering questions that already have an answer",
      clMin: "min/month", clPlan: "Your plan:", sumMonth: "UZS/month",
      howKicker: "How it works", howTitle: "Every role has its own workspace",
      o2: "Churn risk in advance", o2t: "AI shows who may leave, why, and whom to call today. Every Monday — the weekly AI digest.",
      t2: "Check a notebook from a photo", t2t: "Take a photo — AI finds the mistakes and suggests a mark. Attendance in one tap, AI writes the tasks.",
      s3: "A personal tutor 24/7", s3t: "Any question — explanations, formulas and step-by-step solutions. Chats are saved.",
      scPhone: "On the phone",
      s2: "Word practice", s2t: "Multiple choice, word from translation and your own sentence — checked by AI. All on the phone.",
      aiKicker: "Yagona AI", aiTitle2: "Six AI assistants. One platform.",
      aiSub: "Every AI feature solves a specific problem of a centre. A person always has the final say.",
      ai1: "Notebook checking", ai1t: "Mistakes from a photo: where — what — how it should be, plus a suggested mark. The photo is not stored.",
      ai2: "Churn risk", ai2t: "From attendance, payments and grades — who may leave and whom to call today.",
      ai3: "Report for parents", ai3t: "A warm weekly report — the teacher edits it and sends it to Telegram.",
      ai4: "Personal tutor", ai4t: "Step-by-step answers to any question, photo and file analysis, and a look at the student's own progress.",
      ai5: "Task generator", ai5t: "New tasks from the group's weak topics. If the AI is wrong, code corrects the answer.",
      ai6: "Word practice", ai6t: "Leitner reviews, tests and writing sentences — checked by AI.",
      stKicker: "How we connect you", stTitle: "A working system in one week",
      stD1: "Day 1", st1: "We connect your centre", st1t: "Centre workspace, owner and licence: CRM + app.",
      stD3: "Day 3", st2: "We set up the work", st2t: "Staff and roles, courses, groups, leads and schedule. We import your lists from Excel.",
      stD7: "Day 7", st3: "We open it to students", st3t: "Every student gets access to the app. The centre sees everything on the web.",
      pKicker: "Pricing", pTitle: "The price depends only on the number of students",
      pSub: "Every module in every plan. Only active students — with a valid pass — are counted.",
      pHow: "How many students does your centre have?", pUpTo100: "up to 100 students",
      t50: "up to 50", t100: "up to 100", t150: "up to 150", t200: "up to 200", t300: "up to 300", t500: "up to 500", t1000: "up to 1,000", tMore: "over 1,000", tFrom: "from 2,800,000",
      pTrial: "Trial", pTrialT: "14 days free", pc1: "Centre CRM", pc2: "Staff workspace", pc3: "Student app and Yagona AI", pTry: "Try it",
      pAll: "No extra fees", pAllT: "Everything included", pc4: "CRM, students, schedule, attendance, payments", pc5: "All branches and staff — at no extra cost", pc6: "Setup, training and support", pConnect: "Get connected",
      pPay: "Payment", pPayT: "Monthly, no lock-in", pc7: "Pay for a year — use it for 14 months", pc8: "We take no cut of your students' payments", pc9: "Export your data to Excel at any time", pTerms: "See the terms",
      fSec: "s", f1: "to check a notebook with AI", f2: "tutor for every student", f3: "languages: Uzbek, Russian, English", f4: "app for every role",
      faqKicker: "FAQ", faqTitle: "Frequently asked questions",
      q1: "How long does it take to start?", q1a: "The centre, groups and students can be added in a day. Lists can be imported from Excel — we set up the rest together.",
      q2: "Does the AI give grades by itself?", q2a: "No. AI only suggests and points out mistakes. The teacher always confirms the final grade.",
      q3: "Is the data safe?", q3a: "Each centre's data is isolated from the others. Notebook photos are not stored; only what is needed goes to the AI.",
      q4: "What if we have several branches?", q4a: "One account switches between centres and branches in two taps.",
      q5: "Does it work on slow internet?", q5a: "Yes. The app is light, pages open fast, and if the AI does not answer a ready template is used.",
      ctaTitle: "Try it in your centre", ctaSub: "We'll show a short demo, answer your questions and set it up for your centre.",
      fName: "Your name", fPhone: "Phone", fCenter: "Centre name", fSendTg: "Send via Telegram",
      fNoteTg: "The request opens in Telegram as a ready message — just press Send.", cCall: "Call",
      fNeed: "Please enter your name and phone.", fOpened: "Telegram is open — just press Send.", msgHead: "Yagona demo request",
      perStudent: "≈ {n} UZS per student", individual: "Individual offer",
    },
  };

  var nodes = Array.prototype.slice.call(document.querySelectorAll("[data-i18n]"));
  T.uz = { fNeed: "Ism va telefonni kiriting.", fOpened: "Telegram ochildi — «Yuborish»ni bosing.", msgHead: "Yagona demo so‘rovi", perStudent: "≈ o‘quvchi boshiga {n} so‘m", individual: "Individual taklif" };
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

  /* ---------- demo request: a prepared message in Telegram ---------- */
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
    var body = [tr("msgHead"), tr("fName") + ": " + name, tr("fPhone") + ": " + phone, tr("fCenter") + ": " + (center || "—")].join("\n");
    window.open(TELEGRAM + "?text=" + encodeURIComponent(body), "_blank", "noopener");
    note.textContent = tr("fOpened");
  });

  window.yagonaTr = tr;

  document.getElementById("year").textContent = String(new Date().getFullYear());
})();
