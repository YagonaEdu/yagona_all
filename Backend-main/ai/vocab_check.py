"""Vocabulary practice: AI checks a sentence the student wrote with a word.

The student sees a word (box 3+ of the Leitner system) and writes their own sentence with
it. The model says whether the word is used correctly and naturally, explains briefly and
offers a corrected version. Without an AI key a simple rule is used: the sentence must
contain the word and have at least three words.
"""

import re

from .notebook import LANGUAGES
from .parsing import clean_str

MAX_SENTENCE_CHARS = 300

SYSTEM_PROMPT = """You are a friendly language teacher checking one practice sentence.
The student must use the given word in their own sentence. Decide "correct": true only if
the word (or its normal grammatical form) is used with the right meaning and the sentence
is understandable; small grammar slips elsewhere do not make it wrong, but mention them.
Write "feedback" in {language}: 1-2 short, kind sentences — what is good, what to fix.
"corrected": the sentence with mistakes fixed (same idea, in the sentence's language), or
the same sentence when it is already fine. "example": one more natural example sentence
with the word. Return ONLY JSON: {{"correct": bool, "feedback": str, "corrected": str,
"example": str}}"""

DEMO_TEXT = {
    "uz": ("Zo‘r! So‘z gapda ishlatilgan.", "Gapda «{term}» so‘zini ishlating (kamida 3 ta so‘z)."),
    "ru": (
        "Отлично! Слово использовано в предложении.",
        "Используйте слово «{term}» в предложении (минимум 3 слова).",
    ),
    "en": (
        "Great! The word is used in your sentence.",
        "Use the word “{term}” in a sentence (at least 3 words).",
    ),
}


def build_prompt(word, sentence, language):
    system = SYSTEM_PROMPT.format(language=LANGUAGES[language])
    prompt = "\n".join(
        [
            f"<word>{word.term}</word>",
            f"<meaning>{word.translation}</meaning>",
            f"<student_sentence>{sentence}</student_sentence>",
        ]
    )
    return prompt, system


def _stem(term):
    first = term.strip().lower().split()[0] if term.strip() else ""
    return first[: max(3, len(first) - 2)] if len(first) > 4 else first


def demo_check(word, sentence, language):
    """No-AI rule: the word (or its stem) is in a sentence of 3+ words."""
    words = re.findall(r"\w+", sentence.lower())
    stem = _stem(word.term)
    correct = len(words) >= 3 and bool(stem) and any(w.startswith(stem) for w in words)
    good, bad = DEMO_TEXT[language]
    return {
        "correct": correct,
        "feedback": good if correct else bad.format(term=word.term),
        "corrected": sentence,
        "example": word.example or "",
    }


def normalize(raw, fallback):
    raw = raw if isinstance(raw, dict) else {}
    correct = raw.get("correct")
    if not isinstance(correct, bool):
        return fallback
    return {
        "correct": correct,
        "feedback": clean_str(raw.get("feedback"), 400) or fallback["feedback"],
        "corrected": clean_str(raw.get("corrected"), MAX_SENTENCE_CHARS + 100),
        "example": clean_str(raw.get("example"), 300),
    }
