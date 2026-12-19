/** @type {import('tailwindcss').Config} */
// 视觉规范：主色深绿 / 背景 #FAF9F6 / 正文 15px 行高 1.7 / 圆角 12 / 8 的倍数间距 / lucide 线性图标
// 颜色全部走 CSS 变量（rgb 元组），浅色/深色两套主题在 index.css 切换，alpha 修饰符仍可用
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: 'rgb(var(--c-primary) / <alpha-value>)',
          dark: 'rgb(var(--c-primary-dark) / <alpha-value>)',
          soft: 'rgb(var(--c-primary-soft) / <alpha-value>)',
          hover: 'rgb(var(--c-primary-hover) / <alpha-value>)',
        },
        bg: 'rgb(var(--c-bg) / <alpha-value>)',
        surface: 'rgb(var(--c-surface) / <alpha-value>)',
        ink: 'rgb(var(--c-ink) / <alpha-value>)',
        sub: 'rgb(var(--c-sub) / <alpha-value>)',
        line: 'rgb(var(--c-line) / <alpha-value>)',
        danger: 'rgb(var(--c-danger) / <alpha-value>)',
        warn: 'rgb(var(--c-warn) / <alpha-value>)',
      },
      fontSize: {
        base: ['15px', { lineHeight: '1.7' }],
        sm: ['13px', { lineHeight: '1.6' }],
      },
      borderRadius: { card: '12px' },
      boxShadow: {
        soft: '0 1px 2px rgb(0 0 0 / 0.04), 0 4px 16px rgb(0 0 0 / 0.06)',
        pop: '0 8px 32px rgb(0 0 0 / 0.16)',
      },
      keyframes: {
        'fade-in': { from: { opacity: '0' }, to: { opacity: '1' } },
        'slide-up': { from: { opacity: '0', transform: 'translateY(8px)' }, to: { opacity: '1', transform: 'translateY(0)' } },
      },
      animation: {
        'fade-in': 'fade-in .25s ease-out both',
        'slide-up': 'slide-up .3s ease-out both',
      },
    },
  },
  plugins: [],
}
