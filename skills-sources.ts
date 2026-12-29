import { defineConfig } from './scripts/skills/config'

export default defineConfig({
  skills: {
    reframe: {
      source: 'cursor/plugins',
      path: 'pstack/skills/reframe',
      ref: 'main',
      category: 'productivity',
    },
    sharpen: {
      source: 'cursor/plugins',
      path: 'pstack/skills/sharpen',
      ref: 'main',
      category: 'productivity',
    },
  },
})
