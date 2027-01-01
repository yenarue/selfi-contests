import exifr from "exifr";

/** 촬영 날짜를 어디서 알아냈는지. 뒤로 갈수록 믿기 어렵다. */
export type DateSource = "exif" | "filename" | "modified" | "none";

export interface PhotoDate {
  /** "2026-12". 시간대 때문에 달이 바뀌지 않도록 문자열로만 다룬다. */
  month: string | null;
  source: DateSource;
}

function toMonth(year: string, month: string, day: string): string | null {
  const y = Number(year);
  const m = Number(month);
  const d = Number(day);
  if (y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  return `${year}-${month}`;
}

/** EXIF의 "2026:12:24 18:03:11" 형식. 값이 비면 "0000:00:00"이 들어 있기도 하다. */
export function monthFromExif(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const match = /^(\d{4})[:\-/](\d{2})[:\-/](\d{2})/.exec(value.trim());
  return match ? toMonth(match[1], match[2], match[3]) : null;
}

/** IMG_20261224_180311.jpg, KakaoTalk_20261224_..., Screenshot_2026-12-24-... */
export function monthFromFilename(name: string): string | null {
  const match = /(?<!\d)(\d{4})([-_.]?)(\d{2})\2(\d{2})(?=\D|$|\d{6}(?!\d)|\d{9}(?!\d))/.exec(name);
  return match ? toMonth(match[1], match[3], match[4]) : null;
}

/** 선택 창이 사본을 만들면 수정 시각이 "방금"이 된다. 그런 값은 버린다. */
export function monthFromModified(lastModified: number, now: number): string | null {
  const tenMinutes = 10 * 60 * 1000;
  if (!lastModified || now - lastModified < tenMinutes) return null;
  const date = new Date(lastModified);
  return toMonth(
    String(date.getFullYear()),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  );
}

export async function readPhotoDate(file: File, now = Date.now()): Promise<PhotoDate> {
  try {
    const exif = await exifr.parse(file, {
      pick: ["DateTimeOriginal", "CreateDate"],
      reviveValues: false,
    });
    const month = monthFromExif(exif?.DateTimeOriginal) ?? monthFromExif(exif?.CreateDate);
    if (month) return { month, source: "exif" };
  } catch {
    // EXIF가 없거나 읽을 수 없는 형식이면 다음 방법으로 넘어간다.
  }
  const fromName = monthFromFilename(file.name);
  if (fromName) return { month: fromName, source: "filename" };
  const fromModified = monthFromModified(file.lastModified, now);
  if (fromModified) return { month: fromModified, source: "modified" };
  return { month: null, source: "none" };
}
