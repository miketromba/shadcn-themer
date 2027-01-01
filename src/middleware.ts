import { addressBlock } from '@/lib/addressBlock'
import { updateSession } from '@/lib/supabase/middleware'
import { NextResponse, type NextRequest } from 'next/server'

export async function middleware(request: NextRequest) {
	const pathname = request.nextUrl.pathname

	// The auth server limits requests by X-Real-IP (GOTRUE_RATE_LIMIT_HEADER).
	// Railway's edge sets it to the visitor's address, over anything the caller
	// sent; here it only widens to the block that visitor holds. This server's
	// own auth calls carry none, and are not limited.
	if (pathname.startsWith('/auth/v1/')) {
		const headers = new Headers(request.headers)
		const address = headers.get('x-real-ip')
		if (address) headers.set('x-real-ip', addressBlock(address))
		return NextResponse.next({ request: { headers } })
	}

	// Skip auth middleware for API routes, preview/screenshot routes, registry routes,
	// email templates, and public assets (sitemap, robots.txt, etc.)
	// API routes handle their own auth, preview and registry routes are public
	if (
		pathname.startsWith('/api/') ||
		pathname.startsWith('/email-templates/') ||
		pathname.startsWith('/preview/') ||
		pathname.startsWith('/r/') ||
		pathname === '/sitemap.xml' ||
		pathname === '/robots.txt' ||
		pathname === '/site.webmanifest'
	) {
		return NextResponse.next({ request })
	}
	// For all other routes, handle authentication and session updates
	return await updateSession(request)
}

export const config = {
	matcher: [
		/*
		 * Match all request paths except:
		 * - _next/static (static files)
		 * - _next/image (image optimization files)
		 * - favicon.ico (favicon file)
		 * - images - .svg, .png, .jpg, .jpeg, .gif, .webp
		 * Feel free to modify this pattern to include more paths.
		 */
		'/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'
	]
}
