/* Yagona landing — live demo: a scripted Yagona AI chat that plays like a video.
   Four scenes (owner, teacher, student, parent): the question is typed, Yagona AI
   "thinks", the answer streams in word by word, then a small product card appears.
   Starts when the player scrolls into view, pauses when it leaves, loops.
   Language follows the page switch (app.js fires "yagona:lang"). */
(function () {
  "use strict";

  var SCRIPTS = {
    uz: [
      {
        who: "Dilshod · markaz egasi",
        user: "Markazim uchun qaysi CRM’ni tanlasam to‘g‘ri bo‘ladi? Hozir Excel va Telegram guruhlarda ishlayapmiz.",
        ai: [
          { p: "Yaxshi savol. Tanlashda **4 narsaga** qarang:" },
          { ol: ["Davomat, to‘lov va vazifalar **bitta joyda**", "O‘qituvchi uchun **tezlik** — davomat bir bosishda", "Ota-onalar bilan **avtomatik aloqa**", "**O‘zbek tilida** va telefonda ishlashi"] },
          { p: "Yagona bularning hammasini qiladi. Bonus: AI qaysi o‘quvchi ketishi mumkinligini **oldindan** ko‘rsatadi — markazingizdagi misol:" },
        ],
        card: { value: "3", label: "o‘quvchi ketishi mumkin — bugun qo‘ng‘iroq qiling", tag: "Ketish xavfi", tone: "red" },
      },
      {
        who: "Nodira · o‘qituvchi",
        photo: true,
        user: "Shu daftarni tekshirib ber",
        ai: [
          { p: "Tekshirdim. **2-qatorda xato:** +3 o‘ng tomonga **−3** bo‘lib o‘tishi kerak edi." },
          { p: "To‘g‘ri yechim: 2x = 11 − 3 = 8, demak **x = 4**." },
        ],
        card: { value: "3 / 5", label: "taklif qilingan baho — yakuniy bahoni siz qo‘yasiz", tag: "5 soniya", tone: "blue" },
      },
      {
        who: "Sardor · o‘quvchi",
        user: "Ertaga ingliz tilidan imtihon. Nimani takrorlashim kerak?",
        ai: [
          { p: "Baholaringiz va daftar tekshiruvlaringizga qaradim. Eng ko‘p xato — **Past Simple**." },
          { ol: ["15 daqiqa — noto‘g‘ri fe’llar (go → went, buy → bought)", "10 ta so‘z mashqi — «Unit 5» lug‘atidan", "Esse rejasini yozib, menga yuboring — tekshiraman"] },
          { p: "Boshlaymizmi? Birinchi savol: **«I ___ to school yesterday»**" },
        ],
      },
      {
        who: "Nodira · o‘qituvchi",
        user: "Sardorning ota-onasiga haftalik hisobot tayyorla",
        ai: [{ p: "Tayyor. Telegram’ga **yuborildi:**" }],
        tg: ["Assalomu alaykum! Sardorning haftalik hisoboti:", "Davomat: 5 darsdan 5 tasi ✓", "Baholar: matematika 4,6 · ingliz tili 4,8", "E’tibor bering: Past Simple — uyda 10 daqiqa yetarli."],
      },
    ],
    ru: [
      {
        who: "Дильшод · владелец центра",
        user: "Какую CRM выбрать для моего центра? Сейчас работаем в Excel и Telegram-группах.",
        ai: [
          { p: "Хороший вопрос. При выборе смотрите на **4 вещи:**" },
          { ol: ["Посещаемость, оплаты и задания **в одном месте**", "**Скорость** для учителя — посещаемость в одно нажатие", "**Автоматическая связь** с родителями", "Работа **на узбекском** и с телефона"] },
          { p: "Yagona делает всё это. Бонус: AI **заранее** показывает, кто из учеников может уйти — пример из вашего центра:" },
        ],
        card: { value: "3", label: "ученика могут уйти — позвоните сегодня", tag: "Риск ухода", tone: "red" },
      },
      {
        who: "Нодира · учитель",
        photo: true,
        user: "Проверь эту тетрадь",
        ai: [
          { p: "Проверил. **Ошибка во 2-й строке:** +3 нужно было перенести вправо как **−3**." },
          { p: "Правильно: 2x = 11 − 3 = 8, значит **x = 4**." },
        ],
        card: { value: "3 / 5", label: "предложенная оценка — итоговую ставите вы", tag: "5 секунд", tone: "blue" },
      },
      {
        who: "Сардор · ученик",
        user: "Завтра экзамен по английскому. Что повторить?",
        ai: [
          { p: "Посмотрел твои оценки и проверки тетрадей. Больше всего ошибок — **Past Simple**." },
          { ol: ["15 минут — неправильные глаголы (go → went, buy → bought)", "10 слов из словаря «Unit 5»", "Напиши план эссе и пришли мне — проверю"] },
          { p: "Начнём? Первый вопрос: **«I ___ to school yesterday»**" },
        ],
      },
      {
        who: "Нодира · учитель",
        user: "Подготовь недельный отчёт родителям Сардора",
        ai: [{ p: "Готово. **Отправлено** в Telegram:" }],
        tg: ["Здравствуйте! Недельный отчёт Сардора:", "Посещаемость: 5 из 5 уроков ✓", "Оценки: математика 4,6 · английский 4,8", "Обратите внимание: Past Simple — дома хватит 10 минут."],
      },
    ],
    en: [
      {
        who: "Dilshod · centre owner",
        user: "Which CRM should I choose for my centre? Right now we use Excel and Telegram groups.",
        ai: [
          { p: "Good question. Look at **4 things:**" },
          { ol: ["Attendance, payments and homework **in one place**", "**Speed** for teachers — attendance in one tap", "**Automatic contact** with parents", "Works **in Uzbek** and on the phone"] },
          { p: "Yagona does all of it. Bonus: AI shows **in advance** which students may leave — an example from your centre:" },
        ],
        card: { value: "3", label: "students may leave — call them today", tag: "Churn risk", tone: "red" },
      },
      {
        who: "Nodira · teacher",
        photo: true,
        user: "Check this notebook",
        ai: [
          { p: "Checked. **Mistake on line 2:** +3 should move to the right as **−3**." },
          { p: "Correct: 2x = 11 − 3 = 8, so **x = 4**." },
        ],
        card: { value: "3 / 5", label: "suggested mark — you set the final one", tag: "5 seconds", tone: "blue" },
      },
      {
        who: "Sardor · student",
        user: "I have an English exam tomorrow. What should I review?",
        ai: [
          { p: "I looked at your grades and notebook checks. Most mistakes are in **Past Simple**." },
          { ol: ["15 minutes — irregular verbs (go → went, buy → bought)", "10 words from the “Unit 5” list", "Write an essay plan and send it to me — I'll check it"] },
          { p: "Shall we start? First question: **“I ___ to school yesterday”**" },
        ],
      },
      {
        who: "Nodira · teacher",
        user: "Prepare a weekly report for Sardor's parents",
        ai: [{ p: "Done. **Sent** to Telegram:" }],
        tg: ["Hello! Sardor's weekly report:", "Attendance: 5 of 5 lessons ✓", "Grades: maths 4.6 · English 4.8", "Focus on: Past Simple — 10 minutes at home is enough."],
      },
    ],
  };
  var PLACEHOLDER = { uz: "Savol bering…", ru: "Задайте вопрос…", en: "Ask a question…" };

  var root = document.getElementById("player");
  if (!root) return;
  var chat = document.getElementById("playerChat");
  var typing = document.getElementById("playerTyping");
  var inputBar = root.querySelector(".player-input");
  var who = document.getElementById("playerWho");
  var toggle = document.getElementById("playerToggle");
  var restart = document.getElementById("playerRestart");
  var sceneBtns = Array.prototype.slice.call(root.querySelectorAll(".scene-btn"));
  var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  var lang = document.documentElement.lang || "uz";
  var token = 0;
  var userPaused = false;
  var autoPaused = true; // until the player is on screen
  var started = false;
  var current = 0;
  var onScreen = false;

  /* ---------- timing that respects pause and cancellation ---------- */
  function wait(ms, run) {
    return new Promise(function (resolve, reject) {
      var left = ms;
      var last = Date.now();
      (function tick() {
        if (run !== token) return reject(new Error("cancelled"));
        var now = Date.now();
        if (!userPaused && !autoPaused) left -= now - last;
        last = now;
        if (left <= 0) return resolve();
        setTimeout(tick, 40);
      })();
    });
  }

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  function badge() {
    var b = el("span", "ai-badge");
    var img = el("img");
    img.src = "assets/yagona-mark.png";
    img.alt = "";
    b.appendChild(img);
    return b;
  }

  function scrollDown() {
    chat.scrollTop = chat.scrollHeight;
  }

  function setProgress(index, fraction) {
    sceneBtns.forEach(function (btn, i) {
      btn.classList.toggle("is-on", i === index);
      btn.classList.toggle("is-done", i < index);
      var fill = btn.querySelector(".scene-fill");
      fill.style.transition = i === index ? "width 0.5s ease" : "none";
      fill.style.width = i < index ? "100%" : i === index ? Math.round(fraction * 100) + "%" : "0%";
    });
  }

  /* ---------- pieces of a scene ---------- */
  function photoBubble() {
    var box = el("div", "pm pm-photo");
    ["2x + 3 = 11", "2x = 11 + 3", "2x = 14", "x = 7"].forEach(function (line, i) {
      box.appendChild(el("div", i === 1 ? "bad" : "", line));
    });
    return box;
  }

  function cardNode(card) {
    var box = el("div", "pm-card");
    box.appendChild(el("strong", "", card.value));
    var text = el("span");
    text.appendChild(el("small", "", card.label));
    box.appendChild(text);
    box.appendChild(el("span", "tag tag-" + card.tone, card.tag));
    return box;
  }

  function tgNode(lines) {
    var box = el("div", "pm pm-tg");
    var head = el("div", "pm-tg-head");
    var img = document.createElement("img");
    img.src = "assets/yagona-mark.png";
    img.alt = "";
    img.width = 22;
    img.height = 22;
    head.appendChild(img);
    head.appendChild(el("span", "", "Yagona"));
    head.appendChild(el("small", "", "bot · 18:04"));
    box.appendChild(head);
    var msg = el("div", "pm-tg-msg");
    lines.forEach(function (line, i) {
      var p = el("p", "", line);
      if (i === 0) p.style.fontWeight = "700";
      msg.appendChild(p);
    });
    box.appendChild(msg);
    return box;
  }

  function aiShell() {
    var row = el("div", "pm pm-ai");
    row.appendChild(badge());
    var body = el("div", "pm-body");
    row.appendChild(body);
    return { row: row, body: body };
  }

  /* Streams text word by word; "**bold**" becomes <b> (no HTML is ever parsed). */
  async function streamText(node, text, run) {
    var parts = String(text).split(/(\*\*[^*]+\*\*)/).filter(Boolean);
    for (var i = 0; i < parts.length; i++) {
      var bold = parts[i].indexOf("**") === 0;
      var target = bold ? node.appendChild(el("b")) : node;
      var words = (bold ? parts[i].slice(2, -2) : parts[i]).split(/(\s+)/);
      for (var w = 0; w < words.length; w++) {
        if (!words[w]) continue;
        if (bold) target.textContent += words[w];
        else target.appendChild(document.createTextNode(words[w]));
        if (/\S/.test(words[w])) {
          scrollDown();
          await wait(reduced ? 0 : 38, run);
        }
      }
    }
  }

  async function typeQuestion(text, run) {
    typing.textContent = "";
    inputBar.classList.remove("is-ready");
    var span = el("span");
    typing.appendChild(span);
    typing.appendChild(el("span", "caret"));
    if (reduced) {
      span.textContent = text;
    } else {
      for (var i = 0; i < text.length; i++) {
        span.textContent += text[i];
        await wait(text[i] === " " ? 30 : 22, run);
      }
    }
    inputBar.classList.add("is-ready");
    await wait(reduced ? 0 : 450, run);
    typing.textContent = "";
    inputBar.classList.remove("is-ready");
  }

  async function playScene(index, run) {
    var scene = (SCRIPTS[lang] || SCRIPTS.uz)[index];
    current = index;
    chat.textContent = "";
    who.textContent = scene.who;
    setProgress(index, 0.05);

    await wait(reduced ? 0 : 500, run);
    if (scene.photo) {
      chat.appendChild(photoBubble());
      scrollDown();
      await wait(reduced ? 0 : 500, run);
    }
    await typeQuestion(scene.user, run);
    chat.appendChild(el("div", "pm pm-me", scene.user));
    scrollDown();
    setProgress(index, 0.3);

    var think = el("div", "pm pm-typing");
    think.appendChild(badge());
    var dots = el("span", "dots");
    dots.appendChild(el("i"));
    dots.appendChild(el("i"));
    dots.appendChild(el("i"));
    think.appendChild(dots);
    chat.appendChild(think);
    scrollDown();
    await wait(reduced ? 0 : 1100, run);
    think.remove();

    var shell = aiShell();
    chat.appendChild(shell.row);
    for (var b = 0; b < scene.ai.length; b++) {
      var block = scene.ai[b];
      if (block.ol) {
        var ol = el("ol");
        shell.body.appendChild(ol);
        for (var k = 0; k < block.ol.length; k++) {
          var li = el("li");
          ol.appendChild(li);
          await streamText(li, block.ol[k], run);
        }
      } else {
        var p = el("p");
        shell.body.appendChild(p);
        await streamText(p, block.p, run);
      }
      setProgress(index, 0.3 + 0.5 * ((b + 1) / scene.ai.length));
    }
    if (scene.card) {
      await wait(reduced ? 0 : 350, run);
      shell.body.appendChild(cardNode(scene.card));
      scrollDown();
    }
    if (scene.tg) {
      await wait(reduced ? 0 : 450, run);
      chat.appendChild(tgNode(scene.tg));
      scrollDown();
    }
    setProgress(index, 1);
    await wait(reduced ? 6000 : 3200, run);
  }

  async function playFrom(index) {
    var run = ++token;
    try {
      var i = index;
      for (;;) {
        await playScene(i, run);
        i = (i + 1) % sceneBtns.length;
      }
    } catch (e) {
      /* cancelled: a newer run took over */
    }
  }

  /* ---------- controls ---------- */
  function setUserPaused(value) {
    userPaused = value;
    root.classList.toggle("is-paused", value);
    toggle.setAttribute("aria-label", value ? "Play" : "Pause");
  }

  toggle.addEventListener("click", function () {
    setUserPaused(!userPaused);
  });
  restart.addEventListener("click", function () {
    setUserPaused(false);
    playFrom(0);
  });
  sceneBtns.forEach(function (btn, i) {
    btn.addEventListener("click", function () {
      setUserPaused(false);
      autoPaused = false;
      started = true;
      playFrom(i);
    });
  });

  document.addEventListener("yagona:lang", function (event) {
    lang = event.detail || "uz";
    typing.setAttribute("data-ph", PLACEHOLDER[lang] || PLACEHOLDER.uz);
    if (started) playFrom(current);
  });
  typing.setAttribute("data-ph", PLACEHOLDER[lang] || PLACEHOLDER.uz);

  /* Start when on screen; pause automatically when scrolled away or the tab is hidden. */
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(
      function (entries) {
        var visible = entries[0].isIntersecting;
        onScreen = visible;
        autoPaused = !visible || document.hidden;
        if (visible && !started) {
          started = true;
          playFrom(0);
        }
      },
      { threshold: 0.35 },
    ).observe(root);
  } else {
    onScreen = true;
    autoPaused = false;
    started = true;
    playFrom(0);
  }
  document.addEventListener("visibilitychange", function () {
    autoPaused = document.hidden || !onScreen;
  });
})();
