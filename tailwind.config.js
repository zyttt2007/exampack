/** @type {import('tailwindcss').Config} */
// 视觉规范（规格定死）：主色深绿 #2F6B4F / 背景 #FAF9F6 / 正文 15px 行高 1.7
// 卡片圆角 12 / 间距 8 的倍数 / 线性图标 lucide-react
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        primary: { DEFAULT: '#2F6B4F', dark: '#254F3B', soft: '#EAF1ED', hover: '#3A7A5C' },
        bg: '#FAF9F6',
        ink: '#2B2B28',
        sub: '#6B6B66',
        line: '#E8E5DF',
        danger: '#B3402A',
        warn: '#B07D2B',
      },
      fontSize: {
        base: ['15px', { lineHeight: '1.7' }],
        sm: ['13px', { lineHeight: '1.6' }],
      },
      borderRadius: { card: '12px' },
    },
  },
  plugins: [],
}
