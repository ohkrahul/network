import { NextResponse, type NextRequest } from 'next/server'
import { getSessionCookie } from 'better-auth/cookies'

// Sends signed-out people to /login, remembering where they were going (so shared links land
// on the right item after sign-in). Only the cookie is checked here; pages verify the session.
export function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname
  if (!getSessionCookie(request) && path !== '/login') {
    const to = request.nextUrl.clone()
    to.pathname = '/login'
    to.search = path === '/' ? '' : `?next=${encodeURIComponent(path + request.nextUrl.search)}`
    return NextResponse.redirect(to)
  }
  return NextResponse.next()
}

export const config = {
  // Pages only: not Next's assets, sign-in, the digest job, or any file (a path with a dot: icons, media, sw.js).
  matcher: ['/((?!_next/static|_next/image|api/auth|api/digest|api/queues|.*\\..*).*)'],
}
