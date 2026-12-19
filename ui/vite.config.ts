import { defineConfig } from "vite"
import vue from "@vitejs/plugin-vue"

export default defineConfig({
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  plugins: [vue()],
  build: {
    target: "es2022",
    lib: { entry: "src/app/workbench.ts", name: "ArkUI", formats: ["iife"], fileName: () => "shell.js", cssFileName: "shell" },
    reportCompressedSize: false,
  },
})
