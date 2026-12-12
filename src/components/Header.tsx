import { useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { GuestButton, useMe } from '#/components/ui'
import { authClient } from '#/lib/auth-client'
import ThemeToggle from './ThemeToggle'

export default function Header() {
  const { user, pending, isAdmin } = useMe()
  const queryClient = useQueryClient()
  const item = (to: string, label: string) => (
    <Link to={to} className="nav" activeProps={{ className: 'nav nav-active' }}>
      {label}
    </Link>
  )

  return (
    <header className="sticky top-0 z-20 border-b border-[var(--edge)] bg-[var(--panel)]">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
        <Link to="/" className="text-lg font-extrabold no-underline">
          е<span className="text-[var(--brand)]">Учење</span>
        </Link>
        <nav className="order-3 flex w-full gap-1 overflow-x-auto md:order-none md:w-auto">
          {item('/courses', 'Курсеви')}
          {item('/lists', 'Листи')}
          {item('/create', 'Направи курс')}
          {user && item('/me', 'Мое учење')}
          {isAdmin && item('/documents', 'Документи')}
          {isAdmin && item('/catalog', 'Каталог')}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <ThemeToggle />
          {user?.isGuest && (
            <Link to="/login" className="btn btn-sm">
              Најави се
            </Link>
          )}
          {user ? (
            <>
              <span
                className="muted hidden max-w-40 truncate text-sm sm:block"
                title={user.email}
              >
                {user.name}
              </span>
              <button
                type="button"
                className="btn btn-sm"
                onClick={async () => {
                  await authClient.signOut()
                  await queryClient.resetQueries()
                }}
              >
                Одјави се
              </button>
            </>
          ) : (
            !pending && (
              <>
                <GuestButton className="btn btn-primary btn-sm" />
                <Link to="/login" className="btn btn-sm">
                  Најави се
                </Link>
              </>
            )
          )}
        </div>
      </div>
    </header>
  )
}
