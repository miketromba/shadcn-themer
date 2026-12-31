// Macbook Pro 14 dimensions
export const SCREENSHOT_DEVICE_WIDTH = 1440
export const SCREENSHOT_DEVICE_HEIGHT = 900
export const SCREENSHOT_ASPECT_RATIO =
	SCREENSHOT_DEVICE_WIDTH / SCREENSHOT_DEVICE_HEIGHT

/**
 * Generates a preview URL for a project
 * @param options - Configuration for the preview URL
 * @returns The generated preview URL
 */
export function generatePreviewUrl(options: {
	themeId: string
	demo?: string
	mode?: 'light' | 'dark'
}): string {
	const { themeId, demo, mode } = options
	const params = new URLSearchParams()
	if (demo) params.set('demo', demo)
	if (mode) params.set('mode', mode)
	const query = params.toString()
	return `/preview/${themeId}${query ? `?${query}` : ''}`
}

// The screenshot service sleeps when idle. The first request wakes it, but
// connections fail until it is listening again, a few seconds later.
const WAKE_TIMEOUT_MS = 30_000
const WAKE_RETRY_INTERVAL_MS = 1_000

// Only failures to connect: a connection dropped later may be a capture that
// crashed the service, which must not be sent again.
const CONNECT_ERROR_CODES = new Set([
	'ECONNREFUSED',
	'EHOSTUNREACH',
	'ENETUNREACH',
	'ENOTFOUND',
	'EAI_AGAIN',
	'ETIMEDOUT',
	'UND_ERR_CONNECT_TIMEOUT'
])

function isConnectError(error: unknown): boolean {
	const cause = (error as { cause?: { code?: string } } | null)?.cause
	return !!cause?.code && CONNECT_ERROR_CODES.has(cause.code)
}

/**
 * Fetches from the screenshot service, retrying while it can't be reached.
 * The service never answers 502 or 503 itself, so those mean it isn't up yet;
 * any other answer, an error included, is its own and is returned as is.
 */
async function fetchWhenAwake(
	url: string,
	init: RequestInit
): Promise<Response> {
	const deadline = Date.now() + WAKE_TIMEOUT_MS

	while (true) {
		try {
			const response = await fetch(url, init)
			const isWaking = response.status === 502 || response.status === 503
			if (!isWaking || Date.now() >= deadline) return response
			await response.body?.cancel()
		} catch (error) {
			if (!isConnectError(error) || Date.now() >= deadline) throw error
		}
		await new Promise(resolve => setTimeout(resolve, WAKE_RETRY_INTERVAL_MS))
	}
}

/**
 * Generate a screenshot
 */
export async function generateScreenshot(
	themeId: string,
	demo?: string,
	mode?: 'light' | 'dark'
): Promise<Buffer> {
	const webAppUrl = process.env.WEB_APP_URL || ''

	const previewUrl = `${webAppUrl}${generatePreviewUrl({
		themeId,
		demo,
		mode
	})}`
	console.log('previewUrl', previewUrl)

	// Build screenshot service URL with robust loading options
	const screenshotParams = new URLSearchParams({
		url: previewUrl,
		type: 'webp',
		quality: '80',
		width: SCREENSHOT_DEVICE_WIDTH.toString(),
		height: SCREENSHOT_DEVICE_HEIGHT.toString(),
		// Wait for network to be mostly idle (max 2 connections)
		waitUntil: 'networkidle2',
		// Wait for theme to be applied (our custom marker)
		waitForSelector: '[data-theme-ready="true"]',
		// Small delay for any CSS transitions/animations
		delay: '500'
	})

	const screenshotResponse = await fetchWhenAwake(
		`${process.env.SCREENSHOT_SERVICE_URL}/screenshot?${screenshotParams}`,
		{
			headers: {
				Authorization: `Bearer ${process.env.SCREENSHOT_AUTH_TOKEN}`
			}
		}
	)

	if (!screenshotResponse.ok) {
		const error = await screenshotResponse.text()
		throw new Error(`Screenshot service error: ${error}`)
	}

	return Buffer.from(await screenshotResponse.arrayBuffer())
}
