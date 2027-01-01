import type { DateSource } from "../lib/photoDate";

export type Method = "gallery" | "files";

export const METHOD_NAMES: Record<Method, string> = {
  gallery: "갤러리 창",
  files: "파일 창",
};

export const SOURCE_NAMES: Record<DateSource, string> = {
  exif: "촬영 정보",
  filename: "파일 이름",
  modified: "수정 시각",
  none: "모름",
};

export const QUESTIONS = [
  { id: "seen", text: "구글포토 사진이 보였나요?" },
  { id: "search", text: "사람 이름이나 얼굴로 찾을 수 있었나요?" },
  { id: "easy", text: "한 달 치를 고르기 편했나요?" },
] as const;

export type Answer = "yes" | "no";
export type Answers = Partial<Record<`${Method}-${(typeof QUESTIONS)[number]["id"]}`, Answer>>;

export interface Run {
  method: Method;
  picked: number;
  /** 선택 창이 닫힌 뒤 앱이 사진을 받기까지 걸린 시간 */
  waitMs: number | null;
  processMs: number;
  originalBytes: number;
  savedBytes: number;
  sources: Partial<Record<DateSource, number>>;
  failures: Record<string, number>;
  duplicates: number;
  saveError: string | null;
}

export const countBy = <T,>(items: T[], key: (item: T) => string) =>
  items.reduce<Record<string, number>>((counts, item) => {
    const name = key(item);
    counts[name] = (counts[name] ?? 0) + 1;
    return counts;
  }, {});

export const seconds = (ms: number) => `${(ms / 1000).toFixed(1)}초`;
export const megabytes = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)}MB`;
const list = (counts: Record<string, number>) =>
  Object.entries(counts).map(([name, count]) => `${name} ${count}`).join(", ") || "없음";

export interface ReportInput {
  runs: Run[];
  answers: Answers;
  month: string;
  monthCounts: Record<string, number>;
  restored: number;
  persisted: boolean | null;
  device: string;
}

/** 대화창에 붙여 넣을 결과. 사진이나 파일 이름은 넣지 않는다. */
export function buildReport(input: ReportInput): string {
  const lines = ["[사진 고르기 시험 결과]"];
  input.runs.forEach((run, index) => {
    const sources = Object.fromEntries(
      Object.entries(run.sources).map(([source, count]) => [SOURCE_NAMES[source as DateSource], count]),
    );
    lines.push(
      "",
      `${index + 1}회: ${METHOD_NAMES[run.method]}, ${run.picked}장`,
      `- 받기까지: ${run.waitMs === null ? "측정 못함" : seconds(run.waitMs)}, 처리: ${seconds(run.processMs)}`,
      `- 용량: 원본 ${megabytes(run.originalBytes)}, 사본 ${megabytes(run.savedBytes)}`,
      `- 날짜 출처: ${list(sources)}`,
      `- 실패: ${list(run.failures)}, 중복: ${run.duplicates}, 저장 오류: ${run.saveError ?? "없음"}`,
    );
  });
  for (const method of ["gallery", "files"] as const) {
    const answered = QUESTIONS.filter(({ id }) => input.answers[`${method}-${id}`]);
    if (answered.length === 0) continue;
    lines.push("", `${METHOD_NAMES[method]} 사용 소감`);
    for (const { id, text } of answered) {
      lines.push(`- ${text} ${input.answers[`${method}-${id}`] === "yes" ? "네" : "아니요"}`);
    }
  }
  lines.push(
    "",
    `고른 달: ${input.month}`,
    `달별 사진: ${list(input.monthCounts)}`,
    `다시 열었을 때 남은 사진: ${input.restored}장`,
    `저장 유지 허용: ${input.persisted === null ? "확인 못함" : input.persisted ? "됨" : "안 됨"}`,
    `기기: ${input.device}`,
  );
  return lines.join("\n");
}
