import { useEffect, useRef, useState, type FormEvent } from "react";
import { ChatRequestError, sendQuestion } from "./api";
import { AssistantMessage } from "./components/AssistantMessage";
import type { AuditTrace, ChatSuccess } from "./types";

const suggestedQuestions = [
  "Show monthly onboarding applications by customer segment.",
  "Which branches have the highest rejection rate?",
  "Compare retail and SME onboarding volumes.",
  "Show the top five customers by transaction value.",
];

type ConversationMessage =
  | { id: string; role: "user"; text: string }
  | {
      id: string;
      role: "assistant";
      answer: string;
      result?: ChatSuccess;
      error?: string;
      errorCode?: string;
      audit?: AuditTrace;
      loading?: boolean;
    };

function App() {
  const [messages, setMessages] = useState<ConversationMessage[]>([]);
  const [question, setQuestion] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [copiedMessage, setCopiedMessage] = useState<{ id: string; kind: string }>();
  const [copyError, setCopyError] = useState<{ id: string; message: string }>();
  const conversationEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    conversationEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages]);

  async function submitQuestion(value: string) {
    const submittedQuestion = value.trim();
    if (!submittedQuestion || isSubmitting) return;

    const userId = crypto.randomUUID();
    const assistantId = crypto.randomUUID();
    setMessages((current) => [
      ...current,
      { id: userId, role: "user", text: submittedQuestion },
      { id: assistantId, role: "assistant", answer: "", loading: true },
    ]);
    setQuestion("");
    setIsSubmitting(true);

    try {
      const result = await sendQuestion(submittedQuestion);
      setMessages((current) =>
        current.map((message) =>
          message.id === assistantId
            ? { id: assistantId, role: "assistant", answer: result.answer, result }
            : message,
        ),
      );
    } catch (error: unknown) {
      const requestError =
        error instanceof ChatRequestError
          ? error
          : new ChatRequestError("An unexpected error occurred. Please try again.", "UNKNOWN_ERROR");
      setMessages((current) =>
        current.map((message) =>
          message.id === assistantId
            ? {
                id: assistantId,
                role: "assistant",
                answer: "",
                error: requestError.message,
                errorCode: requestError.code,
                audit: requestError.audit,
              }
            : message,
        ),
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function copyResult(message: Extract<ConversationMessage, { role: "assistant" }>, kind: "answer" | "csv" | "json") {
    if (!message.result) return;
    const content =
      kind === "answer"
        ? message.result.answer
        : kind === "csv"
          ? toCsv(message.result.data)
          : JSON.stringify(message.result.data, null, 2);
    try {
      await navigator.clipboard.writeText(content);
      setCopiedMessage({ id: message.id, kind });
      setCopyError(undefined);
      window.setTimeout(() => {
        setCopiedMessage((current) => current?.id === message.id ? undefined : current);
      }, 1800);
    } catch {
      setCopyError({ id: message.id, message: "Clipboard access is unavailable in this browser." });
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submitQuestion(question);
  }

  const hasConversation = messages.length > 0;
  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="Conversational Data Analyst home">
          <span className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <path d="M4 18.5h16M6.5 15V9.5M12 15V5.5M17.5 15v-3" />
              <circle cx="6.5" cy="7" r="1.5" />
              <circle cx="12" cy="3" r="1.5" />
              <circle cx="17.5" cy="10" r="1.5" />
            </svg>
          </span>
          <span className="brand-name">Northstar<span> / </span>Analytics</span>
        </a>
        <div className="topbar-meta">
          <span className="secure-indicator"><span /> Local banking data</span>
          <span className="topbar-divider" />
          <span className="avatar">S</span>
        </div>
      </header>

      <section className={`workspace ${hasConversation ? "workspace-active" : ""}`}>
        <div className="workspace-heading">
          <span className="eyebrow">BANKING INTELLIGENCE</span>
          <h1>{hasConversation ? "Your analysis" : "What would you like to know?"}</h1>
          <p>Ask a question about onboarding, branches, or customer transactions.</p>
        </div>

        <div className={`chat-surface ${hasConversation ? "chat-surface-active" : ""}`}>
          <div className="conversation" aria-live="polite" aria-label="Conversation">
            {messages.map((message) =>
              message.role === "user" ? (
                <article className="message user-message" key={message.id}>
                  <div className="user-bubble">{message.text}</div>
                </article>
              ) : (
                <AssistantMessage
                  key={message.id}
                  answer={message.answer}
                  result={message.result}
                  error={message.error}
                  errorCode={message.errorCode}
                  audit={message.audit}
                  loading={message.loading}
                  copiedControl={copiedMessage?.id === message.id ? copiedMessage.kind : undefined}
                  copyError={copyError?.id === message.id ? copyError.message : undefined}
                  onCopy={(kind) => void copyResult(message, kind)}
                />
              ),
            )}
            {hasConversation && <div ref={conversationEndRef} />}
          </div>

          <div className="composer-area">
            {!hasConversation && (
              <div className="suggestions">
                <div className="suggestion-heading">
                  <span>START WITH A QUESTION</span>
                  <span className="suggestion-sparkle" aria-hidden="true">✳</span>
                </div>
                <div className="suggestion-grid">
                  {suggestedQuestions.map((prompt, index) => (
                    <button
                      className="suggestion-chip"
                      key={prompt}
                      type="button"
                      disabled={isSubmitting}
                      onClick={() => void submitQuestion(prompt)}
                    >
                      <span className="suggestion-number">0{index + 1}</span>
                      <span>{prompt}</span>
                      <span className="chip-arrow" aria-hidden="true">↗</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            <form className="composer" onSubmit={handleSubmit}>
              <label className="visually-hidden" htmlFor="question-input">Ask a banking question</label>
              <input
                id="question-input"
                value={question}
                onChange={(event) => setQuestion(event.target.value)}
                placeholder="Ask about your banking data..."
                maxLength={500}
                disabled={isSubmitting}
              />
              <span className="composer-hint">Enter to send</span>
              <button
                className="send-button"
                type="submit"
                disabled={!question.trim() || isSubmitting}
                aria-label="Send question"
              >
                {isSubmitting ? <span className="button-spinner" /> : <SendIcon />}
              </button>
            </form>
            <p className="privacy-note">
              <LockIcon />
              Queries run against your local synthetic banking dataset.
            </p>
          </div>
        </div>
        <footer className="page-footer">
          <span>Conversational Data Analyst</span>
          <span>Built for clear, explainable insights</span>
        </footer>
      </section>
    </main>
  );
}

function toCsv(data: Array<Record<string, unknown>>): string {
  const columns = [...new Set(data.flatMap((row) => Object.keys(row)))];
  if (columns.length === 0) return "";
  const escape = (value: unknown): string => {
    const text = value === null || value === undefined
      ? ""
      : typeof value === "object"
        ? JSON.stringify(value)
        : String(value);
    return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  return [
    columns.map(escape).join(","),
    ...data.map((row) => columns.map((column) => escape(row[column])).join(",")),
  ].join("\r\n");
}

function SendIcon() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <path d="M17 3 9 11M17 3l-5 14-3-6-6-3 14-5Z" />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <rect x="3.5" y="7" width="9" height="7" rx="1.5" />
      <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" />
    </svg>
  );
}

export default App;
