import { useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useRouterState } from '@tanstack/react-router'
import {
  BookOpen,
  FileText,
  FolderCog,
  LogIn,
  LogOut,
  PenLine,
  UserRound,
} from 'lucide-react'
import { GuestButton, Menu, useMe } from '#/components/ui'
import { authClient } from '#/lib/auth-client'
import ThemeToggle from './ThemeToggle'

export default function Header() {
  const { user, pending, isAdmin, isGuest } = useMe()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  // the login page has its own sign-in and guest actions
  const onLogin = useRouterState({
    select: (s) => s.location.pathname === '/login',
  })
  const signOut = async () => {
    await authClient.signOut()
    await queryClient.resetQueries()
    await navigate({ to: '/' })
  }
  const item = (to: string, label: string) => (
    <Link to={to} className="nav" activeProps={{ className: 'nav nav-active' }}>
      {label}
    </Link>
  )

  return (
    <header className="sticky top-0 z-20 border-b border-[var(--edge)] bg-[var(--bg)]/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-2 px-4 sm:px-6">
        <Link
          to="/"
          className="mr-3 flex min-h-14 items-center gap-2 font-book text-xl font-bold text-[var(--text)] no-underline"
        >
          <BookOpen size={22} className="text-[var(--brand)]" aria-hidden />
          еУчење
        </Link>
        <nav
          aria-label="Главно мени"
          className="order-3 -mx-2 flex w-full overflow-x-auto sm:order-none sm:mx-0 sm:w-auto"
        >
          {item('/courses', 'Предмети')}
          {user && item('/me', 'Мое учење')}
          {item('/lists', 'Листи')}
        </nav>
        <div className="ml-auto flex items-center gap-1.5">
          <Menu label="Повеќе">
            {() => (
              <>
                <Link to="/create" className="menu-item">
                  <PenLine size={18} aria-hidden /> Направи свој курс
                </Link>
                {isAdmin && (
                  <>
                    <Link to="/documents" className="menu-item">
                      <FileText size={18} aria-hidden /> Документи
                    </Link>
                    <Link to="/catalog" className="menu-item">
                      <FolderCog size={18} aria-hidden /> Каталог
                    </Link>
                  </>
                )}
                <ThemeToggle />
              </>
            )}
          </Menu>
          {user ? (
            <Menu
              icon={<UserRound size={18} aria-hidden />}
              label={
                <span className="max-w-32 truncate">
                  {isGuest ? 'Гостин' : user.name}
                </span>
              }
            >
              {() => (
                <>
                  {isGuest ? (
                    <p className="muted px-3 py-2 text-sm">
                      Учиш како гостин. Со сметка напредокот останува и на друг
                      уред.
                    </p>
                  ) : (
                    <p className="muted truncate px-3 py-2 text-sm">
                      {user.email}
                    </p>
                  )}
                  {isGuest && (
                    <Link to="/login" className="menu-item">
                      <LogIn size={18} aria-hidden /> Најави се
                    </Link>
                  )}
                  <button
                    type="button"
                    className="menu-item"
                    onClick={() => void signOut()}
                  >
                    <LogOut size={18} aria-hidden />
                    {isGuest ? 'Излези од гостинскиот режим' : 'Одјави се'}
                  </button>
                </>
              )}
            </Menu>
          ) : (
            !pending &&
            !onLogin && (
              <>
                <Link to="/login" className="btn btn-ghost btn-sm">
                  Најави се
                </Link>
                <span className="hidden sm:inline">
                  <GuestButton className="btn btn-primary btn-sm" />
                </span>
              </>
            )
          )}
        </div>
      </div>
    </header>
  )
}
