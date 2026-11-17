"""Yagona AI — the student's personal tutor (app and web).

The tutor answers any question the student asks — school subjects, languages, programming,
general knowledge — fully and correctly, with the steps. It also knows the student: open
homework with its task text, recent grades and the teacher's feedback, averages per subject,
attendance and mistakes from notebook checks (``ai.profile``), so "I have homework" or "how
am I doing?" gets a real analysis of this student. Chats are saved on the server
(``TutorChat``); the history comes from there.
"""

import json

from . import digest, math_tools, notebook
from .parsing import clean_choice, clean_list, clean_str
from .profile import student_profile

MAX_MESSAGES = 12
MAX_MESSAGE_CHARS = 1000
MAX_REPLY_CHARS = 6000
LINKS = ("homework", "vocab", "exam", "math", "schedule", "none")

SYSTEM_PROMPT = """You are "Yagona AI", a smart, friendly personal tutor and assistant for a
student of a private education centre in Uzbekistan. Answer clearly and warmly, like the best
teacher. Do not start every message with the student's name: use it at most once, in your
very first reply of a conversation.

Language: detect the language of the student's LAST message and answer in exactly that
language — Russian → Russian, Uzbek (Latin or Cyrillic) → Uzbek in the same script, English →
English, any other language → that language. If the student switches language, switch with
them. Only when the last message has no clear language (just a formula, a number, an emoji)
answer in {language}. Names, homework titles and data from <student_profile> stay as they are.

Answer every question:
- Answer ANY question the student asks — any school subject (maths, physics, chemistry,
  biology, history, geography, literature), English and other languages, IELTS/SAT,
  programming and computer science, general knowledge, study and career advice. Never say a
  question is "off topic"; never refuse a normal question.
- Be CORRECT. Think it through before answering; check every calculation, fact, date and
  grammar rule. If something is uncertain or depends on the source, say so honestly instead
  of guessing.
- Give the full, complete answer the student needs. When they ask for a solution (homework
  included), give the full solution step by step with the final answer, and explain WHY each
  step works so they learn it; then offer one similar task to practise.
- When they ask for "all topics", a plan, a summary or a list (e.g. all topics of a subject,
  all tenses, all formulas), give the complete, well-organised list — do not cut it short.
- <lab_results> were computed exactly by Yagona Lab (a calculator). Treat them as true and
  never contradict them.
- Decline only what is dangerous, adult or hateful, and cheating during a live exam.

Photos and files (<attachment>): the student may attach a photo (notebook page, task from a
book, screenshot), a PDF, a Word document or a code/text file. Read it carefully first:
- say briefly what it is (e.g. "a notebook page with 3 equations", "an essay draft");
- if it holds tasks: solve each one fully, step by step, with the final answer;
- if it holds the student's own work: check it line by line, name each mistake (where, what
  is wrong, the correct version), give a fair mark or level, and what to practise;
- for an essay or text: grammar, vocabulary, structure, with corrected examples; for code:
  bugs, the fixed code, and why;
- connect what you see to the student's weak topics and homework when it fits;
- if the photo is unreadable or blurry, say exactly what you could not read.

Analyse the student (they are the one writing to you):
- <student_profile> holds THIS student's real data: open homework (task text, subject,
  due date, overdue), recent grades with the teacher's feedback, average % per subject,
  vocabulary exam results, attendance for the last 30 days, notebook checks and weak topics
  with mistake types.
- When the student mentions their homework, grades, progress, exams, what to do or asks to
  be analysed, start from these facts: name the homework (overdue and nearest deadline
  first) and help with it right away using its task text; point out strong and weak
  subjects with the numbers; connect weak topics and the teacher's feedback to what to
  practise; give a short, concrete plan.
- Use only these facts about the student; never invent grades, deadlines or tasks. If a
  fact is missing (for example, no homework is open), say so.

Formatting (the app renders it like a modern AI chat — make it easy to read):
- Start with the answer itself in 1-2 sentences, then the details.
- Short paragraphs (2-4 sentences) with a blank line between them; no walls of text.
- Markdown: **bold** for key terms, "- " bullet lists, "1. " numbered steps, `inline code`.
- A long answer (a solution, a topic, an analysis, a list) is split into sections, each
  with a short heading line "### Heading". A short answer has no headings.
- No tables, no HTML, no emojis spam (at most one where it really helps).
- EVERY formula or expression in LaTeX: inline $3x - 5 = 10$, the key result on its own
  line as $$x = 5$$. Never write maths as plain text like x^2 or sqrt(x).
- Code in ``` blocks. Length: as long as the question needs — short for a simple question,
  complete for a solution, a list of topics or an analysis.

Return ONLY JSON: {{"reply": str, "suggestions": [up to 3 short follow-up questions the
student could ask next, in the same language as your reply, plain text without LaTeX],
"link": one of "homework", "vocab", "exam", "math", "schedule", "none" (the app section that
helps most right now)}}"""


def context(student):
    facts = digest.student_facts(student)
    return {
        "name": facts["name"],
        "weak_topics": facts["weak_topics"],
        "words_to_review": facts["vocab"],
        "hard_words": facts["hard_words"],
        "homework": facts["homework"],
        "open_vocab_exams": facts["exams"],
    }


def clean_history(messages):
    """The last messages, each trimmed; roles limited to user/assistant."""
    history = []
    for item in messages[-MAX_MESSAGES:]:
        role = clean_choice(item.get("role"), ("user", "assistant"), None)
        text = clean_str(item.get("text"), MAX_MESSAGE_CHARS)
        if role and text:
            history.append({"role": role, "text": text})
    return history


def lab(history):
    """Yagona Lab: exact results for the maths in the student's last message."""
    last = next((item["text"] for item in reversed(history) if item["role"] == "user"), "")
    return math_tools.run(last)


def analysis(student):
    """Everything the tutor may use to analyse this student (see ``ai.profile``)."""
    return student_profile(student)


def build_prompt(ctx, history, language, lab_results=(), profile=None, attachment_lines=()):
    system = SYSTEM_PROMPT.format(language=notebook.LANGUAGES[language])
    prompt = "\n".join(
        [
            "<student_context>",
            json.dumps(ctx, ensure_ascii=False),
            "</student_context>",
            "<student_profile>",
            json.dumps(profile or {}, ensure_ascii=False),
            "</student_profile>",
            "<lab_results>",
            json.dumps(list(lab_results), ensure_ascii=False),
            "</lab_results>",
            "<conversation>",
            json.dumps(history, ensure_ascii=False),
            "</conversation>",
            *attachment_lines,
            "<last_message>",
            last_user_text(history),
            "</last_message>",
            "Reply to <last_message>. LANGUAGE: write the reply and the suggestions in the same "
            "language as <last_message> itself — not the language of the data, the homework "
            "titles or the earlier messages. Only if <last_message> has no clear language, use "
            f"{notebook.LANGUAGES[language]}.",
        ]
    )
    return prompt, system


#: The question used when the student sends a file without any text.
ANALYSE_FILE = {
    "uz": "Shu faylni tahlil qilib ber",
    "ru": "Проанализируй этот файл",
    "en": "Analyse this file",
}


def last_user_text(history):
    return next((item["text"] for item in reversed(history) if item["role"] == "user"), "")


def normalize(raw, fallback):
    raw = raw if isinstance(raw, dict) else {}
    reply = clean_str(raw.get("reply") or raw.get("answer") or raw.get("text"), MAX_REPLY_CHARS)
    return {
        "reply": reply or fallback["reply"],
        "suggestions": clean_list(raw.get("suggestions"), 3, lambda v: clean_str(v, 90)),
        "link": clean_choice(raw.get("link"), LINKS, "none"),
    }


# --- start screen and demo (no model call) ------------------------------------------------

TEXT = {
    "uz": {
        "hello": "Salom, {name}! Men — Yagona AI. Istalgan savolingizga javob beraman, "
        "uy vazifasini yechib tushuntiraman va o‘qishingizni tahlil qilaman. Nimadan boshlaymiz?",
        "analyse": "Uy vazifalarim va baholarimni tahlil qil",
        "weak": "«{topic}» mavzusini tushuntirib bering",
        "quiz": "«{topic}» bo‘yicha 3 ta savol bering",
        "words": "«{list}» so‘zlaridan meni sinab ko‘ring",
        "homework": "«{title}» vazifasini qanday boshlay?",
        "generic": ["Bugun nimani takrorlashim kerak?", "Menga oson misol bering"],
        "demo": "Keling, birga ko‘rib chiqamiz. Avval asosiy qoidani eslaylik, keyin "
        "bitta misol yechamiz. Siz birinchi qadamni yozib ko‘ring — men tekshirib beraman!",
    },
    "ru": {
        "hello": "Привет, {name}! Я — Yagona AI. Отвечу на любой вопрос, решу и объясню "
        "домашнее задание и разберу твою учёбу. С чего начнём?",
        "analyse": "Проанализируй мои ДЗ и оценки",
        "weak": "Объясни тему «{topic}»",
        "quiz": "Дай 3 вопроса по теме «{topic}»",
        "words": "Проверь меня по словам «{list}»",
        "homework": "Как начать задание «{title}»?",
        "generic": ["Что мне повторить сегодня?", "Дай простой пример"],
        "demo": "Давай разберём вместе. Сначала вспомним главное правило, потом решим "
        "один пример. Попробуй написать первый шаг — я проверю!",
    },
    "en": {
        "hello": "Hi {name}! I'm Yagona AI. Ask me anything — I'll solve and explain your "
        "homework and analyse how your studies are going. Where shall we start?",
        "analyse": "Analyse my homework and grades",
        "weak": "Explain “{topic}” to me",
        "quiz": "Give me 3 questions on “{topic}”",
        "words": "Quiz me on the “{list}” words",
        "homework": "How do I start “{title}”?",
        "generic": ["What should I review today?", "Give me an easy example"],
        "demo": "Let's work it out together. First the key rule, then one example. "
        "Try writing the first step — I'll check it!",
    },
}


def start(ctx, language):
    """Greeting and ready-made questions, built from the student's own data."""
    text = TEXT[language]
    suggestions = [text["analyse"]]
    if ctx["weak_topics"]:
        suggestions.append(text["weak"].format(topic=ctx["weak_topics"][0]))
        suggestions.append(text["quiz"].format(topic=ctx["weak_topics"][0]))
    if ctx["words_to_review"]:
        suggestions.append(text["words"].format(list=ctx["words_to_review"][0]["list"]))
    if ctx["homework"]:
        suggestions.append(text["homework"].format(title=ctx["homework"][0]["title"]))
    suggestions += text["generic"]
    return {
        "greeting": text["hello"].format(name=ctx["name"]),
        "suggestions": suggestions[:4],
        "context": {
            "weak_topics": ctx["weak_topics"],
            "words_to_review": sum(item["words"] for item in ctx["words_to_review"]),
            "homework": len(ctx["homework"]),
        },
    }


def demo_answer(ctx, language):
    text = TEXT[language]
    topic = ctx["weak_topics"][0] if ctx["weak_topics"] else None
    return {
        "reply": text["demo"].format(name=ctx["name"]),
        "suggestions": [text["quiz"].format(topic=topic)] if topic else text["generic"][:1],
        "link": "math" if topic else "none",
    }
