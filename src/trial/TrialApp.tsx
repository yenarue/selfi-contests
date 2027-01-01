import { useEffect, useMemo, useRef, useState } from "react";
import { importPhotos, type ImportProgress } from "../lib/importPhotos";
import { clearPhotos, loadPhotos, type StoredPhoto } from "../lib/photoStore";
import { Footer } from "./Footer";
import {
  buildReport,
  countBy,
  megabytes,
  METHOD_NAMES,
  QUESTIONS,
  seconds,
  SOURCE_NAMES,
  type Answers,
  type Method,
  type Run,
} from "./report";

const METHODS: { id: Method; help: string; accept?: string }[] = [
  { id: "gallery", help: "휴대폰의 사진 선택 화면이 열려요.", accept: "image/*" },
  // accept를 비워야 안드로이드가 갤러리 대신 파일 창을 연다.
  { id: "files", help: "메뉴나 목록에서 구글포토를 찾아 들어가 보세요." },
];

const SETTINGS_KEY = "photo-trial-settings";

function loadSettings(): { month?: string; answers?: Answers; runs?: Run[] } {
  try {
    return JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "{}");
  } catch {
    return {};
  }
}

const monthName = (month: string) => `${Number(month.slice(0, 4))}년 ${Number(month.slice(5))}월`;

/** 선택 창이 닫히고 화면으로 돌아온 시각을 기억한다. */
function useReturnTime() {
  const returnedAt = useRef<number | null>(null);
  useEffect(() => {
    const mark = () => {
      if (document.visibilityState === "visible") returnedAt.current ??= performance.now();
    };
    document.addEventListener("visibilitychange", mark);
    window.addEventListener("focus", mark);
    return () => {
      document.removeEventListener("visibilitychange", mark);
      window.removeEventListener("focus", mark);
    };
  }, []);
  return returnedAt;
}

function Photo({ blob, alt }: { blob: Blob; alt: string }) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    const next = URL.createObjectURL(blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [blob]);
  return url ? <img src={url} alt={alt} /> : null;
}

function Grid({ photos, onOpen }: { photos: StoredPhoto[]; onOpen: (photo: StoredPhoto) => void }) {
  return (
    <ul className="grid">
      {photos.map((photo, index) => (
        <li key={photo.id}>
          <button type="button" onClick={() => onOpen(photo)}>
            <Photo blob={photo.thumb} alt={`사진 ${index + 1} 크게 보기`} />
            {photo.dateSource !== "exif" && <span>{SOURCE_NAMES[photo.dateSource]}</span>}
          </button>
        </li>
      ))}
    </ul>
  );
}

export function TrialApp() {
  const [saved] = useState(loadSettings);
  const [month, setMonth] = useState(saved.month ?? "2026-12");
  const [answers, setAnswers] = useState<Answers>(saved.answers ?? {});
  const [runs, setRuns] = useState<Run[]>(saved.runs ?? []);
  const [photos, setPhotos] = useState<StoredPhoto[]>([]);
  const [restored, setRestored] = useState(0);
  const [ready, setReady] = useState(false);
  const [progress, setProgress] = useState<ImportProgress | null>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [opened, setOpened] = useState<StoredPhoto | null>(null);
  const [notice, setNotice] = useState("");
  const [copied, setCopied] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const returnedAt = useReturnTime();

  useEffect(() => {
    loadPhotos()
      .then((stored) => {
        setPhotos(stored);
        setRestored(stored.length);
      })
      .catch(() => setNotice("이 화면에서는 사진을 기기에 저장할 수 없어요. 고르기 시험은 그대로 할 수 있어요."))
      .finally(() => setReady(true));
    navigator.storage?.persisted?.().then(setPersisted, () => {});
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify({ month, answers, runs }));
    } catch {
      // 저장이 막힌 화면에서도 시험은 계속할 수 있다.
    }
  }, [month, answers, runs]);

  useEffect(() => {
    if (opened) dialog.current?.showModal();
  }, [opened]);

  const inMonth = useMemo(() => photos.filter((photo) => photo.month === month), [photos, month]);
  const outside = useMemo(() => photos.filter((photo) => photo.month !== month), [photos, month]);
  const monthCounts = useMemo(() => {
    const counts = countBy(photos, (photo) => photo.month ?? "날짜 모름");
    return Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)));
  }, [photos]);
  const largest = Math.max(1, ...Object.values(monthCounts));

  const report = buildReport({ runs, answers, month, monthCounts, restored, persisted, device: navigator.userAgent });
  const busy = progress !== null;
  const strip = Array.from({ length: 4 }, (_, index) => inMonth[index]);

  async function handleFiles(method: Method, files: File[]) {
    if (files.length === 0) return;
    const now = performance.now();
    const waitMs = returnedAt.current === null ? null : now - returnedAt.current;
    setNotice("");
    setProgress({ done: 0, total: files.length, photos: [], failures: [], duplicates: 0, saveError: null });
    navigator.storage?.persist?.().then(setPersisted, () => {});

    const result = await importPhotos(files, new Set(photos.map((photo) => photo.id)), setProgress);
    setPhotos((current) => [...current, ...result.photos]);
    setRuns((current) => [
      ...current,
      {
        method,
        picked: files.length,
        waitMs,
        processMs: performance.now() - now,
        originalBytes: files.reduce((sum, file) => sum + file.size, 0),
        savedBytes: result.photos.reduce((sum, photo) => sum + photo.image.size + photo.thumb.size, 0),
        sources: countBy(result.photos, (photo) => photo.dateSource),
        failures: countBy(result.failures, ({ type, reason }) => `${type} ${reason}`),
        duplicates: result.duplicates,
        saveError: result.saveError,
      },
    ]);
    setCopied(false);
    setProgress(null);
  }

  async function copyReport() {
    try {
      await navigator.clipboard.writeText(report);
      setCopied(true);
    } catch {
      const area = document.getElementById("report") as HTMLTextAreaElement;
      area.focus();
      area.select();
      setNotice("자동 복사가 안 돼서 결과를 선택해 뒀어요. 길게 눌러 복사해 주세요.");
    }
  }

  async function reset() {
    try {
      await clearPhotos();
    } catch {
      // 저장된 것이 없으면 화면만 비운다.
    }
    setPhotos([]);
    setRestored(0);
    setRuns([]);
    setAnswers({});
    setNotice("저장한 사진과 기록을 모두 지웠어요. 원본 사진은 그대로예요.");
  }

  return (
    <>
      <header>
        <div className="intro">
          <h1>한 달 치 사진 고르기</h1>
          <p>두 가지 창으로 사진을 골라 보고, 어느 쪽이 편한지 알려 주세요. 사진은 이 기기 안에서만 처리돼요.</p>
          <label htmlFor="month">시험할 달</label>
          <input id="month" type="month" value={month} onChange={(event) => event.target.value && setMonth(event.target.value)} />
        </div>
        <div className="strip" aria-hidden="true">
          {strip.map((photo, index) => (
            <div key={index}>
              {photo ? (
                <Photo blob={photo.thumb} alt="" />
              ) : (
                <svg viewBox="0 0 80 60">
                  <circle cx={index % 2 ? 31 : 29} cy="29" r="12" />
                  <circle cx={index % 2 ? 52 : 50} cy={index % 2 ? 26 : 32} r="12" />
                  <path d="M8 64c2-17 12-22 22-22s16 6 20 6 24-4 24 16z" />
                </svg>
              )}
            </div>
          ))}
        </div>
      </header>

      <main>
        <section>
          <h2>사진 가져오기</h2>
          <p>각 방법으로 {monthName(month)} 사진을 골라 주세요. 처음에는 10장 정도, 괜찮으면 한 달 치를 모두 골라 보세요.</p>
          <div className="methods">
            {METHODS.map(({ id, help, accept }) => (
              <div key={id} className="method">
                <input
                  id={`pick-${id}`}
                  type="file"
                  multiple
                  accept={accept}
                  disabled={busy || !ready}
                  onClick={() => {
                    returnedAt.current = null;
                  }}
                  onChange={(event) => {
                    const files = Array.from(event.target.files ?? []);
                    event.target.value = "";
                    void handleFiles(id, files);
                  }}
                />
                <label htmlFor={`pick-${id}`}>{METHOD_NAMES[id]}으로 고르기</label>
                <p>{help}</p>
                {QUESTIONS.map((question) => {
                  const key = `${id}-${question.id}` as const;
                  return (
                    <fieldset key={key}>
                      <legend>{question.text}</legend>
                      {(["yes", "no"] as const).map((value) => (
                        <label key={value}>
                          <input
                            id={`${key}-${value}`}
                            type="radio"
                            name={key}
                            checked={answers[key] === value}
                            onChange={() => setAnswers((current) => ({ ...current, [key]: value }))}
                          />
                          <span>{value === "yes" ? "네" : "아니요"}</span>
                        </label>
                      ))}
                    </fieldset>
                  );
                })}
              </div>
            ))}
          </div>
          <div role="status">
            {progress && (
              <div className="progress">
                <p>
                  {progress.total}장 중 {progress.done}장 처리했어요
                </p>
                <progress value={progress.done} max={progress.total} />
              </div>
            )}
            {notice && <p className="notice">{notice}</p>}
          </div>
        </section>

        {photos.length > 0 && (
          <section>
            <h2>
              {monthName(month)} 사진 {inMonth.length}장
            </h2>
            {restored > 0 && <p>지난번에 저장한 사진 {restored}장이 그대로 남아 있었어요.</p>}
            {inMonth.length > 0 ? <Grid photos={inMonth} onOpen={setOpened} /> : <p>이 달로 확인된 사진이 없어요.</p>}
            {outside.length > 0 && (
              <details>
                <summary>다른 달이거나 날짜를 모르는 사진 {outside.length}장</summary>
                <Grid photos={outside} onOpen={setOpened} />
              </details>
            )}
            <h3>달별로 나눈 결과</h3>
            <dl className="months">
              {Object.entries(monthCounts).map(([name, count]) => (
                <div key={name}>
                  <dt>{name === "날짜 모름" ? name : monthName(name)}</dt>
                  <dd>
                    <i className={name === month ? "on" : ""} style={{ width: `${(count / largest) * 100}%` }} />
                    <b>{count}장</b>
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        )}

        {runs.length > 0 && (
          <section>
            <h2>시험 결과</h2>
            <ul className="runs">
              {runs.map((run, index) => {
                const failed = Object.values(run.failures).reduce((sum, count) => sum + count, 0);
                return (
                  <li key={index}>
                    <strong>
                      {METHOD_NAMES[run.method]} {run.picked}장
                    </strong>
                    <span>처리 {seconds(run.processMs)}</span>
                    <span>
                      {megabytes(run.originalBytes)}에서 {megabytes(run.savedBytes)}로 줄임
                    </span>
                    {failed > 0 && <span className="bad">열지 못한 파일 {failed}개</span>}
                    {run.saveError && <span className="bad">기기 저장 실패</span>}
                  </li>
                );
              })}
            </ul>
            <p>페이지를 닫았다가 다시 열어 사진이 남아 있는지도 확인해 주세요. 그다음 결과를 복사해 대화창에 붙여 넣으면 돼요.</p>
            <textarea id="report" readOnly value={report} rows={10} aria-label="시험 결과" />
            <div className="actions">
              <button type="button" className="main" onClick={copyReport}>
                {copied ? "복사했어요" : "결과 복사"}
              </button>
              <button type="button" onClick={reset} disabled={busy}>
                사진과 기록 지우기
              </button>
            </div>
          </section>
        )}
      </main>

      <dialog ref={dialog} onClose={() => setOpened(null)} onClick={() => dialog.current?.close()} aria-label="사진 크게 보기">
        {opened && <Photo blob={opened.image} alt="고른 사진" />}
        <button type="button">닫기</button>
      </dialog>
      <Footer />
    </>
  );
}
