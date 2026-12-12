import { defineConfig } from 'vite'
import { devtools } from '@tanstack/devtools-vite'

import { tanstackStart } from '@tanstack/react-start/plugin/vite'

import viteReact, { reactCompilerPreset } from '@vitejs/plugin-react'
import babel from '@rolldown/plugin-babel'
import tailwindcss from '@tailwindcss/vite'
import { nitro } from 'nitro/vite'

const config = defineConfig({
  resolve: { tsconfigPaths: true },
  // native module used for OCR on the server: Vite must not try to bundle it
  optimizeDeps: { exclude: ['@napi-rs/canvas'] },
  plugins: [
    devtools(),
    // PDF processing continues after the response, so allow long functions
    nitro({ vercel: { functions: { maxDuration: 300 } } }),
    tailwindcss(),
    tanstackStart(),
    viteReact(),
    babel({ presets: [reactCompilerPreset()] }),
  ],
})

export default config
