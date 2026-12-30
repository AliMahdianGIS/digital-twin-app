import { Outlet } from 'react-router'

/** Shared frame around every page; a navigation bar would go above main. */
const Layout = () => (
  <main className="relative h-full">
    <Outlet />
  </main>
)

export default Layout
