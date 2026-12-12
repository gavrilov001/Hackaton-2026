import { Moon, Sun, SunMoon } from 'lucide-react'
import { useEffect, useState } from 'react'

type ThemeMode = 'light' | 'dark' | 'auto'

// first visit: light; a saved choice is kept
function getInitialMode(): ThemeMode {
  if (typeof window === 'undefined') return 'light'
  const stored = window.localStorage.getItem('theme')
  return stored === 'light' || stored === 'dark' || stored === 'auto'
    ? stored
    : 'light'
}

function applyThemeMode(mode: ThemeMode) {
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches
  const resolved = mode === 'auto' ? (prefersDark ? 'dark' : 'light') : mode
  document.documentElement.classList.remove('light', 'dark')
  document.documentElement.classList.add(resolved)
  document.documentElement.setAttribute('data-theme', mode)
  document.documentElement.style.colorScheme = resolved
}

const names = {
  light: 'Светла тема',
  dark: 'Темна тема',
  auto: 'Тема како уредот',
}
const icons = { light: Sun, dark: Moon, auto: SunMoon }

export default function ThemeToggle() {
  const [mode, setMode] = useState<ThemeMode>('light')

  useEffect(() => {
    const initial = getInitialMode()
    setMode(initial)
    applyThemeMode(initial)
  }, [])

  useEffect(() => {
    if (mode !== 'auto') return
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => applyThemeMode('auto')
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [mode])

  const next: ThemeMode =
    mode === 'light' ? 'dark' : mode === 'dark' ? 'auto' : 'light'
  const Icon = icons[mode]
  return (
    <button
      type="button"
      className="menu-item"
      aria-label={`${names[mode]}. Кликни за: ${names[next]}.`}
      onClick={() => {
        setMode(next)
        applyThemeMode(next)
        window.localStorage.setItem('theme', next)
      }}
    >
      <Icon size={18} aria-hidden /> {names[mode]}
    </button>
  )
}
