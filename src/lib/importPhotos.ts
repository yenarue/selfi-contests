import { readPhotoDate } from "./photoDate";
import { savePhoto, type StoredPhoto } from "./photoStore";
import { resizePhoto } from "./resize";

export interface ImportFailure {
  type: string;
  reason: string;
}

export interface ImportProgress {
  done: number;
  total: number;
  photos: StoredPhoto[];
  failures: ImportFailure[];
  duplicates: number;
  /** 저장에 실패해도 화면에서는 계속 볼 수 있다. */
  saveError: string | null;
}

/** 같은 파일을 다시 골라도 한 번만 들어가게 한다. */
export const photoId = (file: File) => `${file.name}|${file.size}|${file.type}`;

const describe = (error: unknown) => (error instanceof Error || error instanceof DOMException ? error.name : String(error));

/** 메모리를 아끼려고 한 장씩 처리한다. */
export async function importPhotos(
  files: File[],
  known: ReadonlySet<string>,
  onProgress: (progress: ImportProgress) => void,
): Promise<ImportProgress> {
  const seen = new Set(known);
  const progress: ImportProgress = { done: 0, total: files.length, photos: [], failures: [], duplicates: 0, saveError: null };

  for (const file of files) {
    const id = photoId(file);
    if (seen.has(id)) {
      progress.duplicates += 1;
    } else {
      try {
        const date = await readPhotoDate(file);
        const resized = await resizePhoto(file);
        const photo: StoredPhoto = { id, month: date.month, dateSource: date.source, ...resized };
        seen.add(id);
        progress.photos.push(photo);
        if (!progress.saveError) {
          try {
            await savePhoto(photo);
          } catch (error) {
            progress.saveError = describe(error);
          }
        }
      } catch (error) {
        progress.failures.push({ type: file.type || "알 수 없음", reason: describe(error) });
      }
    }
    progress.done += 1;
    onProgress({ ...progress });
  }
  return progress;
}
