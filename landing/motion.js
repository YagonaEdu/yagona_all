/* Yagona landing: the hours calculator and the pricing slider. */
(function () {
  "use strict";

  var tr = window.yagonaTr || function () { return ""; };

  function fmt(n) {
    return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  }
  function lang() {
    return document.documentElement.lang || "uz";
  }
  function paintRange(input) {
    var p = ((input.value - input.min) / (input.max - input.min)) * 100;
    input.style.setProperty("--p", p + "%");
  }

  /* ---------- prices (yagona.app): by active students ---------- */
  var TIERS = [
    { max: 50, price: 290000 },
    { max: 100, price: 420000 },
    { max: 150, price: 560000 },
    { max: 200, price: 690000 },
    { max: 300, price: 890000 },
    { max: 500, price: 1150000 },
    { max: 1000, price: 1450000 },
    { max: 99999, price: 0 },
  ];
  function tierFor(students) {
    for (var i = 0; i < TIERS.length; i++) if (students <= TIERS[i].max) return TIERS[i];
    return TIERS[TIERS.length - 1];
  }

  /* ---------- hours lost to manual work (method from yagona.app) ---------- */
  var cS = document.getElementById("cStudents");
  var cT = document.getElementById("cTeachers");
  function calc() {
    if (!cS || !cT) return;
    var students = Number(cS.value);
    var teachers = Number(cT.value);
    var r1 = teachers * 20 * 4.3; // registers and reports: 20 min a week per teacher
    var r2 = students * 4; // matching payments: 4 min a month per student
    var r3 = students * 6; // repeated questions: 6 min a month per student
    var hours = (r1 + r2 + r3) / 60;
    document.getElementById("cStudentsOut").textContent = String(students);
    document.getElementById("cTeachersOut").textContent = String(teachers);
    document.getElementById("cHours").textContent = fmt(hours);
    document.getElementById("cDays").textContent = (hours / 8).toFixed(1).replace(".", lang() === "en" ? "." : ",");
    document.getElementById("cR1").textContent = fmt(r1);
    document.getElementById("cR2").textContent = fmt(r2);
    document.getElementById("cR3").textContent = fmt(r3);
    var tier = tierFor(students);
    document.getElementById("cPlan").textContent = tier.price ? fmt(tier.price) : tr("tFrom");
    paintRange(cS);
    paintRange(cT);
  }
  if (cS && cT) {
    cS.addEventListener("input", calc);
    cT.addEventListener("input", calc);
  }

  /* ---------- pricing slider ---------- */
  var pS = document.getElementById("pStudents");
  var tierEls = Array.prototype.slice.call(document.querySelectorAll("#tiers .tier"));
  function price() {
    if (!pS) return;
    var students = Number(pS.value);
    var tier = tierFor(students);
    document.getElementById("pStudentsOut").textContent = students >= 1200 ? "1 200+" : String(students);
    var label = tierEls.filter(function (el) { return Number(el.getAttribute("data-max")) === tier.max; })[0];
    tierEls.forEach(function (el) { el.classList.toggle("is-on", el === label); el.setAttribute("aria-pressed", String(el === label)); });
    document.getElementById("pTier").textContent = label ? label.querySelector("small").textContent : "";
    document.getElementById("pPrice").textContent = tier.price ? fmt(tier.price) : tr("tFrom");
    document.getElementById("pPer").textContent = tier.price
      ? tr("perStudent").replace("{n}", fmt(tier.price / Math.max(students, 1)))
      : tr("individual");
    paintRange(pS);
  }
  if (pS) pS.addEventListener("input", price);
  tierEls.forEach(function (el) {
    el.addEventListener("click", function () {
      if (!pS) return;
      pS.value = String(Math.min(Number(el.getAttribute("data-max")), Number(pS.max)));
      price();
    });
  });

  calc();
  price();
  document.addEventListener("yagona:lang", function () {
    calc();
    price();
  });
})();
