import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  build: {
    chunkSizeWarningLimit: 750,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) return undefined;
          if (id.includes("node_modules/three/")) return "three";
          if (id.includes("@react-three/fiber")) return "r3f";
          if (id.includes("@react-three/drei")) return "drei";
          return undefined;
        },
      },
    },
  },
});
