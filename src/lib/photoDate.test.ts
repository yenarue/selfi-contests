import { describe, expect, it } from "vitest";
import { monthFromExif, monthFromFilename, monthFromModified } from "./photoDate";

describe("monthFromExif", () => {
  it("촬영 시각에서 달을 읽는다", () => {
    expect(monthFromExif("2026:12:31 23:59:59")).toBe("2026-12");
  });
  it("비어 있거나 잘못된 값은 버린다", () => {
    expect(monthFromExif("0000:00:00 00:00:00")).toBeNull();
    expect(monthFromExif("2026:13:01 00:00:00")).toBeNull();
    expect(monthFromExif(undefined)).toBeNull();
  });
});

describe("monthFromFilename", () => {
  it.each([
    ["IMG_20261224_180311.jpg", "2026-12"],
    ["20260103_101500.jpg", "2026-01"],
    ["PXL_20260715_093012345.jpg", "2026-07"],
    ["KakaoTalk_20260509_123456789_01.jpg", "2026-05"],
    ["Screenshot_2026-08-02-11-20-30.png", "2026-08"],
    ["20260304101112.jpg", "2026-03"],
  ])("%s", (name, month) => expect(monthFromFilename(name)).toBe(month));

  it.each(["1000012345.jpg", "image.jpg", "1735689600000.jpg", "20261399.jpg", "IMG_0123.HEIC"])(
    "날짜가 아닌 %s",
    (name) => expect(monthFromFilename(name)).toBeNull(),
  );
});

describe("monthFromModified", () => {
  const now = new Date(2027, 0, 1, 12).getTime();
  it("방금 만든 사본의 시각은 믿지 않는다", () => {
    expect(monthFromModified(now - 1000, now)).toBeNull();
  });
  it("오래된 수정 시각은 쓴다", () => {
    expect(monthFromModified(new Date(2026, 10, 3).getTime(), now)).toBe("2026-11");
  });
});
