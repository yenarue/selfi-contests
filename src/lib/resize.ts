export interface ResizedPhoto {
  /** 월드컵에서 크게 볼 사본 */
  image: Blob;
  /** 목록에 깔 작은 사본. 수백 장을 한 화면에 띄워도 폰이 버티게 한다. */
  thumb: Blob;
}

const IMAGE_MAX = 1600;
const THUMB_MAX = 320;

export function fitWithin(width: number, height: number, max: number) {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

function draw(source: CanvasImageSource, width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("캔버스를 만들 수 없음");
  context.drawImage(source, 0, 0, width, height);
  return canvas;
}

function toJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("사본을 만들 수 없음"))), "image/jpeg", quality),
  );
}

/** 폰은 캔버스 메모리를 늦게 돌려주므로 크기를 0으로 줄여 바로 비운다. */
function release(canvas: HTMLCanvasElement) {
  canvas.width = 0;
  canvas.height = 0;
}

export async function resizePhoto(file: Blob): Promise<ResizedPhoto> {
  const bitmap = await createImageBitmap(file);
  let large: HTMLCanvasElement | undefined;
  let small: HTMLCanvasElement | undefined;
  try {
    const size = fitWithin(bitmap.width, bitmap.height, IMAGE_MAX);
    large = draw(bitmap, size.width, size.height);
    const thumbSize = fitWithin(size.width, size.height, THUMB_MAX);
    small = draw(large, thumbSize.width, thumbSize.height);
    return { image: await toJpeg(large, 0.85), thumb: await toJpeg(small, 0.75) };
  } finally {
    bitmap.close();
    if (large) release(large);
    if (small) release(small);
  }
}
