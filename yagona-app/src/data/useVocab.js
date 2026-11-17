// The student's words from the vocab app: word lists with progress and the
// flashcard queue for today (Leitner boxes are kept on the server).
//   GET  /vocab-lists              → lists with word_count / learned_count
//   GET  /vocab-practice[?list=]   → { due_count, cards: [...] }
//   POST /vocab-practice/review    → { word_id, known }
// In the offline demo the answers come from data/mockServer.js.
import { useCallback, useEffect, useState } from "react";
import { api, getOptional, getOptionalList } from "../api";

export function useVocab(listId) {
  const [state, setState] = useState({ loading: true, lists: [], cards: [], due: 0, error: null });

  const load = useCallback(async () => {
    const [lists, queue] = await Promise.all([
      getOptionalList("/vocab-lists?page_size=100"),
      getOptional(listId ? `/vocab-practice?list=${encodeURIComponent(listId)}` : "/vocab-practice"),
    ]);
    setState({
      loading: false,
      lists: lists.items || [],
      cards: queue.data?.cards || [],
      due: Number(queue.data?.due_count || 0),
      error: lists.error && queue.error ? queue.error : null,
    });
  }, [listId]);

  useEffect(() => {
    load();
  }, [load]);

  // Records one answer. The queue on screen moves on at once; a failed
  // request is not fatal, the word simply comes back on the next load.
  const review = useCallback(async (wordId, known) => {
    try {
      await api.post("/vocab-practice/review", { word_id: wordId, known });
      return true;
    } catch {
      return false;
    }
  }, []);

  // «Make a sentence»: Yagona AI checks it; the server also saves the word's progress.
  const checkSentence = useCallback(
    (wordId, sentence, language) =>
      api.post("/ai/vocab-sentence", { word_id: wordId, sentence, language }, { timeout: 45000 }),
    [],
  );

  return { ...state, reload: load, review, checkSentence };
}
