import { defineConfig } from 'vite'

export default defineConfig({
  // 使用 './' 极其稳妥，它会让所有资源都以相对路径加载
  base: './', 
  build: {
    outDir: 'dist',
  }
})