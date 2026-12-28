import { Outlet, useLocation } from 'react-router-dom'
import { motion, useReducedMotion } from 'framer-motion'
import { cn } from '../../lib/cn'
import { BottomNav } from './BottomNav'
import { Brand } from './Brand'
import { Breadcrumb } from './Breadcrumb'
import { Sidebar } from './Sidebar'

/**
 * Cadre de l'application : sidebar (tablette/desktop), barre du bas (mobile),
 * fil d'Ariane toujours visible, et un fondu court au changement de page.
 */
export function AppShell() {
  const { pathname } = useLocation()
  const reduceMotion = useReducedMotion()
  // Les pages de plan (dessin à l'échelle) gardent toute la largeur disponible ; les autres pages restent en colonne de lecture.
  const wide = /\/plan\/?$/.test(pathname)

  return (
    <div className="flex min-h-dvh">
      <a
        href="#contenu"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:bg-encre focus:px-4 focus:py-2 focus:text-blanc"
      >
        Aller au contenu
      </a>

      <Sidebar />

      <div className="flex min-w-0 flex-1 flex-col">
        <header
          className="sticky top-0 z-20 border-b border-trait bg-blanc print:!hidden"
          style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
        >
          <div className="flex h-14 items-center px-4 md:px-8">
            <Brand compact />
            <Breadcrumb />
          </div>
        </header>

        <main id="contenu" tabIndex={-1} className="flex-1 px-4 py-6 pb-24 focus:outline-none md:px-8 md:py-10 md:pb-10">
          <motion.div
            key={pathname}
            initial={reduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.15 }}
            className={cn('mx-auto', wide ? 'max-w-[1680px]' : 'max-w-5xl')}
          >
            <Outlet />
          </motion.div>
        </main>
      </div>

      <BottomNav />
    </div>
  )
}