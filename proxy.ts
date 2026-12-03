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
  // Everything except static files, the app manifest/icons, the service worker, sign-in and the digest job.
  matcher: ['/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|icon|apple-icon|sw.js|api/auth|api/digest).*)'],
}
