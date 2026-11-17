import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { activeLanguage } from "@/i18n";
import { tr } from "@/i18n/studentText";
import { api } from "@/services/api/client";
import MathText, { MathFormula } from "./math/MathText";
import "@/styles/student-tutor.css";

/* Yagona AI — the student's personal tutor (web). Chats are saved on the server
   (GET /ai/tutor/chats), like in other AI apps: the same chats on the site and in the app.
   Each question goes to POST /ai/tutor with the chat id. Answers come as Markdown + LaTeX;
   «Yagona Lab» cards show maths the server computed exactly. */

const LINKS = {
  homework: "/student/homework",
  vocab: "/student/vocab/practice",
  exam: "/student/vocab",
  math: "/student/math",
  schedule: "/student/schedule",
};

function lang() {
  const value = activeLanguage();
  return ["uz", "ru", "en"].includes(value) ? value : "uz";
}

/** Today / last 7 days / earlier — like the chat list in other AI apps. */
function groupChats(chats) {
  const now = new Date();
  const today = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
  ).getTime();
  const groups = [
    { key: "today", label: tr("Сегодня"), items: [] },
    { key: "week", label: tr("Последние 7 дней"), items: [] },
    { key: "older", label: tr("Ранее"), items: [] },
  ];
  chats.forEach((chat) => {
    const time = new Date(chat.updated_at).getTime();
    const group = time >= today ? 0 : time >= today - 6 * 86400000 ? 1 : 2;
    groups[group].items.push(chat);
  });
  return groups.filter((group) => group.items.length);
}

function IconChats() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 6h16M4 12h16M4 18h10" />
    </svg>
  );
}

function IconTrash() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
    </svg>
  );
}

function IconPen() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 20h4L19 9l-4-4L4 16z" />
    </svg>
  );
}

function ChatList({
  chats,
  activeId,
  loading,
  onOpen,
  onNew,
  onRename,
  onDelete,
}) {
  return (
    <>
      <button type="button" className="tu-side-new" onClick={onNew}>
        <IconSpark size={16} /> {tr("Новый диалог")}
      </button>
      <div className="tu-side-list">
        {loading && !chats.length ? (
          <p className="tu-side-empty">{tr("Загрузка…")}</p>
        ) : null}
        {!loading && !chats.length ? (
          <p className="tu-side-empty">{tr("Здесь появятся ваши чаты")}</p>
        ) : null}
        {groupChats(chats).map((group) => (
          <div key={group.key} className="tu-side-group">
            <span className="tu-side-label">{group.label}</span>
            {group.items.map((chat) => (
              <div
                key={chat.id}
                className={`tu-side-item${chat.id === activeId ? " is-active" : ""}`}
              >
                <button
                  type="button"
                  className="tu-side-open"
                  onClick={() => onOpen(chat.id)}
                  title={chat.title}
                >
                  {chat.title || tr("Новый диалог")}
                </button>
                <button
                  type="button"
                  className="tu-side-act"
                  onClick={() => onRename(chat)}
                  aria-label={tr("Переименовать")}
                >
                  <IconPen />
                </button>
                <button
                  type="button"
                  className="tu-side-act"
                  onClick={() => onDelete(chat)}
                  aria-label={tr("Удалить")}
                >
                  <IconTrash />
                </button>
              </div>
            ))}
          </div>
        ))}
      </div>
    </>
  );
}

function errorText(error) {
  const status = error?.status;
  if (status === 0 || error?.payload?.code === "network")
    return tr("Нет связи с сервером. Проверьте интернет.");
  if (status === 404)
    return tr(
      "На этом сервере нет Yagona AI — запустите новую версию бэкенда.",
    );
  if (status === 401 || status === 403)
    return tr("Сессия закончилась. Войдите снова.");
  if (status === 429) return tr("Слишком много вопросов. Подождите минуту.");
  if (status === 503) return tr("AI сейчас занят. Попробуйте чуть позже.");
  return tr("AI сейчас не ответил. Попробуй ещё раз.");
}

export function IconSpark({ size = 18 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 3.5l1.9 4.9 4.9 1.9-4.9 1.9L12 17.1l-1.9-4.9-4.9-1.9 4.9-1.9z" />
      <path d="M18.5 15.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" />
    </svg>
  );
}

function IconFlask() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M9 3h6M10 3v6.5L4.8 18.2A1.8 1.8 0 0 0 6.3 21h11.4a1.8 1.8 0 0 0 1.5-2.8L14 9.5V3" />
      <path d="M7.5 15h9" />
    </svg>
  );
}

function LabCard({ items }) {
  const [open, setOpen] = useState(false);
  if (!items?.length) return null;
  const withSteps = items.some((item) => item.steps?.length);
  return (
    <div className="tu-lab">
      <div className="tu-lab-head">
        <span className="tu-lab-icon">
          <IconFlask />
        </span>
        <strong>Yagona Lab</strong>
        <span className="tu-lab-note">{tr("точно вычислено")}</span>
        {withSteps ? (
          <button type="button" onClick={() => setOpen((value) => !value)}>
            {open ? tr("Скрыть шаги") : tr("Показать шаги")}
          </button>
        ) : null}
      </div>
      {items.map((item, index) => (
        <div key={`${index}-${item.input}`} className="tu-lab-item">
          <MathFormula tex={`${item.input}`} className="tu-lab-input" />
          <span className="tu-lab-arrow" aria-hidden="true">
            →
          </span>
          <MathFormula tex={item.result} className="tu-lab-result" />
          {open && item.steps?.length ? (
            <div className="tu-lab-steps">
              {item.steps.map((step) => (
                <MathFormula key={step} tex={step} />
              ))}
            </div>
          ) : null}
        </div>
      ))}
    </div>
  );
}

const MAX_FILE_BYTES = 8 * 1024 * 1024;
const FILE_ACCEPT =
  "image/jpeg,image/png,image/webp,application/pdf,.pdf,.docx,.txt,.md,.csv,.json,.py,.js,.jsx,.ts,.java,.c,.cpp,.cs,.go,.php,.html,.css,.sql";

function IconClip() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M21 11.5l-8.6 8.6a5.5 5.5 0 0 1-7.8-7.8l8.6-8.6a3.7 3.7 0 0 1 5.2 5.2l-8.6 8.6a1.8 1.8 0 0 1-2.6-2.6l7.9-7.9" />
    </svg>
  );
}

function fileKind(file) {
  return /^image\//.test(file?.type || "") ? "image" : "file";
}

/** The file a message carries: a thumbnail for a photo sent now, else a name chip. */
function AttachmentChip({ attachment }) {
  if (!attachment) return null;
  if (attachment.preview) {
    return (
      <img
        className="tu-att-img"
        src={attachment.preview}
        alt={attachment.name}
      />
    );
  }
  return (
    <span className="tu-att-chip">
      <IconClip /> {attachment.name}
    </span>
  );
}

function Message({ item }) {
  if (item.role === "user") {
    return (
      <div className="tu-msg is-me">
        <div className="tu-me-wrap">
          <AttachmentChip attachment={item.attachment} />
          <div className="tu-me">{item.text}</div>
        </div>
      </div>
    );
  }
  return (
    <div className="tu-msg is-ai">
      <span className="tu-avatar" aria-hidden="true">
        <IconSpark size={15} />
      </span>
      <div className="tu-ai">
        <MathText text={item.text} className="tu-ai-text" />
        <LabCard items={item.lab} />
      </div>
    </div>
  );
}

export default function TutorPage() {
  const [intro, setIntro] = useState(null);
  const [messages, setMessages] = useState([]);
  const [chats, setChats] = useState([]);
  const [chatId, setChatId] = useState(null);
  const [chatsLoading, setChatsLoading] = useState(true);
  const [sideOpen, setSideOpen] = useState(false);
  const [suggestions, setSuggestions] = useState([]);
  const [link, setLink] = useState("none");
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [demo, setDemo] = useState(false);
  const [file, setFile] = useState(null);
  const [filePreview, setFilePreview] = useState("");
  const endRef = useRef(null);
  const inputRef = useRef(null);
  const fileRef = useRef(null);

  function pickFile(next) {
    if (!next) return;
    if (next.size > MAX_FILE_BYTES) {
      setError(tr("Файл больше 8 МБ."));
      return;
    }
    setError("");
    setFile(next);
    setFilePreview(fileKind(next) === "image" ? URL.createObjectURL(next) : "");
    inputRef.current?.focus();
  }

  function clearFile() {
    setFile(null);
    setFilePreview("");
    if (fileRef.current) fileRef.current.value = "";
  }

  useEffect(() => {
    let cancelled = false;
    api
      .get(`/ai/tutor?language=${lang()}`)
      .then((data) => {
        if (cancelled || !data?.greeting) return;
        setIntro(data);
        setDemo(Boolean(data.demo));
      })
      .catch((err) => {
        if (!cancelled) setError(errorText(err));
      });
    api
      .get("/ai/tutor/chats")
      .then((data) => {
        if (!cancelled)
          setChats(Array.isArray(data?.results) ? data.results : []);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setChatsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (messages.length || busy)
      endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, busy, error]);

  const ask = useCallback(
    async (text, base = messages, attached = null) => {
      const upload = attached?.file || null;
      const question =
        String(text || "").trim() ||
        (upload ? tr("Проанализируй этот файл") : "");
      if (!question || busy) return;
      const attachment = upload
        ? {
            name: upload.name,
            kind: fileKind(upload),
            preview: attached.preview || "",
          }
        : null;
      const next = [
        ...base,
        {
          role: "user",
          text: question,
          ...(attachment ? { attachment, upload } : {}),
        },
      ];
      setMessages(next);
      setDraft("");
      setSuggestions([]);
      setLink("none");
      setError("");
      setBusy(true);
      try {
        let body;
        if (upload) {
          // A photo or file goes as multipart; the server reads it once and keeps only its name.
          body = new FormData();
          body.append("file", upload);
          body.append("text", question);
          body.append("language", lang());
          if (chatId) body.append("chat", chatId);
        } else {
          // A saved chat keeps its history on the server: only the new question is sent.
          body = {
            messages: [{ role: "user", text: question }],
            chat: chatId,
            language: lang(),
          };
        }
        const data = await api.post("/ai/tutor", body, { timeout: 90000 });
        setMessages([
          ...next,
          {
            role: "assistant",
            text: data?.reply || tr("AI сейчас не ответил. Попробуй ещё раз."),
            lab: Array.isArray(data?.lab) ? data.lab : [],
          },
        ]);
        setSuggestions(
          Array.isArray(data?.suggestions) ? data.suggestions : [],
        );
        setLink(data?.link || "none");
        setDemo(Boolean(data?.demo));
        if (data?.chat?.id) {
          setChatId(data.chat.id);
          setChats((list) => [
            data.chat,
            ...list.filter((chat) => chat.id !== data.chat.id),
          ]);
        }
      } catch (err) {
        setError(errorText(err));
      } finally {
        setBusy(false);
        inputRef.current?.focus();
      }
    },
    [busy, messages, chatId],
  );

  function retry() {
    const last = messages[messages.length - 1];
    if (last?.role !== "user") return;
    const attached = last.upload
      ? { file: last.upload, preview: last.attachment?.preview }
      : null;
    ask(last.text, messages.slice(0, -1), attached);
  }

  function send() {
    if (busy || (!draft.trim() && !file)) return;
    ask(draft, messages, file ? { file, preview: filePreview } : null);
    clearFile();
  }

  function reset() {
    setChatId(null);
    setMessages([]);
    setSuggestions([]);
    setLink("none");
    setError("");
    setSideOpen(false);
    inputRef.current?.focus();
  }

  async function openChat(id) {
    setSideOpen(false);
    if (id === chatId || busy) return;
    setError("");
    setSuggestions([]);
    setLink("none");
    try {
      const data = await api.get(`/ai/tutor/chats/${id}`);
      setChatId(id);
      setMessages(Array.isArray(data?.messages) ? data.messages : []);
    } catch (err) {
      setError(errorText(err));
    }
  }

  async function renameChat(chat) {
    const title = window.prompt(tr("Название чата"), chat.title || "");
    if (!title || !title.trim() || title.trim() === chat.title) return;
    try {
      const data = await api.patch(`/ai/tutor/chats/${chat.id}`, {
        title: title.trim(),
      });
      setChats((list) =>
        list.map((item) =>
          item.id === chat.id ? { ...item, title: data.title } : item,
        ),
      );
    } catch (err) {
      setError(errorText(err));
    }
  }

  async function deleteChat(chat) {
    if (
      !window.confirm(
        tr("Удалить чат «{p0}»?", { p0: chat.title || tr("Новый диалог") }),
      )
    )
      return;
    try {
      await api.del(`/ai/tutor/chats/${chat.id}`);
      setChats((list) => list.filter((item) => item.id !== chat.id));
      if (chat.id === chatId) reset();
    } catch (err) {
      setError(errorText(err));
    }
  }

  const empty = !messages.length;
  const ctx = intro?.context;
  const target = LINKS[link];

  return (
    <div className="tu-shell">
      <aside
        className={`tu-side${sideOpen ? " is-open" : ""}`}
        aria-label={tr("Мои чаты")}
      >
        <ChatList
          chats={chats}
          activeId={chatId}
          loading={chatsLoading}
          onOpen={openChat}
          onNew={reset}
          onRename={renameChat}
          onDelete={deleteChat}
        />
      </aside>
      {sideOpen ? (
        <button
          type="button"
          className="tu-side-backdrop"
          aria-label={tr("Закрыть")}
          onClick={() => setSideOpen(false)}
        />
      ) : null}
      <div className={`tu-page${empty ? " is-empty" : ""}`}>
        <header className="tu-bar">
          <button
            type="button"
            className="tu-side-toggle"
            onClick={() => setSideOpen(true)}
            aria-label={tr("Мои чаты")}
          >
            <IconChats />
          </button>
          <span className="tu-bar-logo" aria-hidden="true">
            <IconSpark size={18} />
          </span>
          <strong>Yagona AI</strong>
          {demo ? <span className="tu-demo">Demo</span> : null}
          <span className="tu-bar-sub">{tr("Личный репетитор — 24/7")}</span>
          {!empty ? (
            <button type="button" className="tu-new" onClick={reset}>
              + {tr("Новый диалог")}
            </button>
          ) : null}
        </header>

        {empty ? (
          <section className="tu-welcome">
            <span className="tu-orb" aria-hidden="true">
              <IconSpark size={34} />
            </span>
            <h2>{intro?.greeting || tr("Чем помочь сегодня?")}</h2>
            {ctx ? (
              <div className="tu-pills">
                {ctx.weak_topics?.map((topic) => (
                  <span key={topic} className="tu-pill is-weak">
                    {tr("Слабая тема")}: {topic}
                  </span>
                ))}
                {ctx.words_to_review ? (
                  <span className="tu-pill">
                    {tr("Слов к повторению: {p0}", { p0: ctx.words_to_review })}
                  </span>
                ) : null}
                <span className="tu-pill is-lab">
                  <IconFlask /> {tr("Математику проверяет Yagona Lab")}
                </span>
              </div>
            ) : null}
            <div className="tu-cards">
              {(intro?.suggestions || []).map((item) => (
                <button
                  key={item}
                  type="button"
                  className="tu-card"
                  onClick={() => ask(item)}
                >
                  <IconSpark size={16} />
                  <span>{item}</span>
                </button>
              ))}
            </div>
            <p className="tu-note">
              {tr("Отвечаю на любые вопросы и разбираю твою учёбу 💡")}
            </p>
          </section>
        ) : (
          <section className="tu-thread" aria-live="polite">
            {messages.map((item, index) => (
              <Message key={`${index}-${item.role}`} item={item} />
            ))}
            {busy ? (
              <div className="tu-msg is-ai">
                <span className="tu-avatar is-busy" aria-hidden="true">
                  <IconSpark size={15} />
                </span>
                <div className="tu-ai tu-thinking">
                  <span className="tu-dots" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                  {tr("Yagona AI думает…")}
                </div>
              </div>
            ) : null}
            {!busy && (target || suggestions.length) ? (
              <div className="tu-follow">
                {target ? (
                  <Link to={target} className="tu-go">
                    {tr("Перейти в раздел")} →
                  </Link>
                ) : null}
                {suggestions.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    className="tu-chip"
                    onClick={() => ask(chip)}
                  >
                    {chip}
                  </button>
                ))}
              </div>
            ) : null}
            <div ref={endRef} />
          </section>
        )}

        {error ? (
          <div className="tu-error" role="alert">
            <span>{error}</span>
            {messages[messages.length - 1]?.role === "user" ? (
              <button type="button" onClick={retry}>
                {tr("Отправить снова")}
              </button>
            ) : null}
          </div>
        ) : null}

        {file ? (
          <div className="tu-attached">
            {filePreview ? (
              <img src={filePreview} alt="" className="tu-attached-thumb" />
            ) : (
              <span className="tu-attached-icon">
                <IconClip />
              </span>
            )}
            <span className="tu-attached-name">{file.name}</span>
            <button
              type="button"
              className="tu-attached-x"
              onClick={clearFile}
              aria-label={tr("Убрать файл")}
            >
              ×
            </button>
          </div>
        ) : null}

        <form
          className="tu-input"
          onSubmit={(event) => {
            event.preventDefault();
            send();
          }}
        >
          <input
            ref={fileRef}
            type="file"
            accept={FILE_ACCEPT}
            hidden
            onChange={(event) => pickFile(event.target.files?.[0])}
          />
          <button
            type="button"
            className="tu-clip"
            onClick={() => fileRef.current?.click()}
            disabled={busy}
            aria-label={tr("Прикрепить фото или файл")}
            title={tr("Фото, PDF, DOCX или файл с кодом — до 8 МБ")}
          >
            <IconClip />
          </button>
          <textarea
            ref={inputRef}
            rows={1}
            value={draft}
            maxLength={1000}
            placeholder={
              file
                ? tr("Что сделать с файлом? (можно пусто)")
                : tr("Спросите Yagona AI…")
            }
            aria-label={tr("Спросите Yagona AI…")}
            onChange={(event) => setDraft(event.target.value)}
            onPaste={(event) => {
              const pasted = [...(event.clipboardData?.files || [])].find(
                (item) => /^image\//.test(item.type),
              );
              if (pasted) {
                event.preventDefault();
                pickFile(pasted);
              }
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                send();
              }
            }}
          />
          <button
            type="submit"
            className="tu-send"
            disabled={(!draft.trim() && !file) || busy}
            aria-label={tr("Отправить")}
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12 19V5M5 12l7-7 7 7" />
            </svg>
          </button>
        </form>
        <p className="tu-help">
          {tr("Yagona AI может ошибаться — сверяйте важное с учителем.")}
        </p>
      </div>
    </div>
  );
}
