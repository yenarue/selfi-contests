import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

// 시험판은 HTML 파일 하나로 묶어서 폰에서 바로 열어본다.
export default defineConfig({
  base: "./",
  plugins: [react(), viteSingleFile()],
});
