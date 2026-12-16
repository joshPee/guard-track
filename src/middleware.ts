import { withAuth } from 'next-auth/middleware'

export default withAuth({
  pages: {
    signIn: '/login',
  },
})

export const config = {
  // Protect every page route except public portals, the kiosk, auth pages,
  // Next.js internals and static files (paths containing a dot).
  matcher: ['/((?!api|_next|.*\\..*|login|patrol-login|patrol-assessment|check-in|directory|assignments|account).*)'],
}
