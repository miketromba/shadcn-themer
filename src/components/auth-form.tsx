'use client'

import { cn } from '@/lib/utils'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle
} from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import {
	InputOTP,
	InputOTPGroup,
	InputOTPSlot
} from '@/components/ui/input-otp'
import { Label } from '@/components/ui/label'
import { Turnstile, type TurnstileInstance } from '@marsidev/react-turnstile'
import { useTheme } from 'next-themes'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useRef, useState } from 'react'

type AuthMode = 'login' | 'signup'

// The auth server sets how long a code is (GOTRUE_MAILER_OTP_LENGTH, 10 at
// most), so the box takes any length up to that and never submits by itself.
const MAX_CODE_LENGTH = 10
const CODE_SLOTS = [
	[0, 1, 2, 3, 4],
	[5, 6, 7, 8, 9]
]

// Cloudflare's bot check on asking for a code. Without a key there is none.
const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY
const BOT_CHECK_WAIT_MS = 10_000

interface AuthFormProps extends React.ComponentPropsWithoutRef<'div'> {
	mode: AuthMode
	isModal?: boolean
	onSuccess?: () => void
}

export function AuthForm({
	mode,
	isModal = false,
	onSuccess,
	className,
	...props
}: AuthFormProps) {
	const [email, setEmail] = useState('')
	const [otp, setOtp] = useState('')
	const [stage, setStage] = useState<'request' | 'verify'>('request')
	const [error, setError] = useState<string | null>(null)
	const [isLoading, setIsLoading] = useState(false)
	const botCheck = useRef<TurnstileInstance>(null)
	const { resolvedTheme } = useTheme()
	const router = useRouter()

	const handleSubmit = async (e: React.FormEvent) => {
		e.preventDefault()
		const supabase = createClient()
		setIsLoading(true)
		setError(null)

		try {
			if (stage === 'request') {
				// Without a token we still ask: the auth server decides whether
				// one is needed (GOTRUE_SECURITY_CAPTCHA_ENABLED).
				const captchaToken = await botCheck.current
					?.getResponsePromise(BOT_CHECK_WAIT_MS)
					.catch(() => undefined)
				const { error } = await supabase.auth.signInWithOtp({
					email,
					options: { shouldCreateUser: true, captchaToken }
				})
				if (error) {
					// A token works once: the next try needs a new one
					botCheck.current?.reset()
					throw /captcha/i.test(error.message)
						? new Error(
								"We couldn't check that you're not a robot. Tick the box below if there is one, or reload the page, then try again."
						  )
						: error
				}
				setOtp('')
				setStage('verify')
				return
			}

			if (stage === 'verify') {
				const { error } = await supabase.auth.verifyOtp({
					type: 'email',
					email,
					token: otp
				})
				if (error) throw error

				// Call success callback if modal, otherwise redirect
				if (isModal && onSuccess) {
					onSuccess()
				} else {
					router.push('/')
				}
				return
			}
		} catch (error: unknown) {
			setError(
				error instanceof Error ? error.message : 'An error occurred'
			)
		} finally {
			setIsLoading(false)
		}
	}

	const title = mode === 'login' ? 'Welcome' : 'Create your account'
	const footerText =
		mode === 'login' ? "Don't have an account?" : 'Already have an account?'
	const footerHref = mode === 'login' ? '/auth/sign-up' : '/auth/login'
	const footerCta = mode === 'login' ? 'Sign up' : 'Login'

	return (
		<div className={cn('flex flex-col gap-6', className)} {...props}>
			<Card
				className={cn(isModal && 'border-0 shadow-none bg-transparent')}
			>
				<CardHeader className={cn(isModal && 'px-0 pt-0')}>
					<CardTitle className="text-2xl">{title}</CardTitle>
					<CardDescription>
						{stage === 'request'
							? mode === 'login'
								? 'Sign in or create an account with your email'
								: 'Enter your email to receive a one-time code'
							: 'Enter the code sent to your email'}
					</CardDescription>
				</CardHeader>
				<CardContent className={cn(isModal && 'px-0 pb-0')}>
					<form onSubmit={handleSubmit}>
						<div className="flex flex-col gap-6">
							{stage === 'request' ? (
								<div className="grid gap-2">
									<Label htmlFor="email">Email</Label>
									<Input
										id="email"
										type="email"
										placeholder="you@example.com"
										required
										value={email}
										onChange={e => setEmail(e.target.value)}
									/>
								</div>
							) : (
								<div className="grid gap-2">
									<Label htmlFor="otp">One-time code</Label>
									<InputOTP
										id="otp"
										maxLength={MAX_CODE_LENGTH}
										value={otp}
										onChange={value => setOtp(value)}
										pasteTransformer={pasted =>
											pasted.replace(/\D/g, '')
										}
									>
										{CODE_SLOTS.map(slots => (
											<InputOTPGroup
												key={slots[0]}
												className="flex-1"
											>
												{slots.map(slot => (
													<InputOTPSlot
														key={slot}
														index={slot}
														className="w-auto min-w-0 flex-1"
													/>
												))}
											</InputOTPGroup>
										))}
									</InputOTP>
									<p className="text-xs text-muted-foreground">
										Code sent to {email}
									</p>
									<button
										type="button"
										className="text-xs underline underline-offset-4 justify-self-start text-left"
										onClick={() => setStage('request')}
									>
										Use a different email
									</button>
								</div>
							)}
							{error && (
								<p className="text-sm text-red-500">{error}</p>
							)}
							<Button
								type="submit"
								className="w-full"
								disabled={isLoading}
							>
								{stage === 'request'
									? isLoading
										? 'Sending code...'
										: 'Send code'
									: isLoading
									? 'Verifying...'
									: 'Verify code'}
							</Button>
						</div>
						{!isModal && (
							<div className="mt-4 text-center text-sm">
								{footerText}{' '}
								<Link
									href={footerHref}
									className="underline underline-offset-4"
								>
									{footerCta}
								</Link>
							</div>
						)}
					</form>
					{/* Takes no room unless Cloudflare wants a tick. Centered, as
					    its box can be wider than the card on a phone. */}
					{TURNSTILE_SITE_KEY && stage === 'request' && (
						<Turnstile
							ref={botCheck}
							siteKey={TURNSTILE_SITE_KEY}
							options={{
								appearance: 'interaction-only',
								size: 'flexible',
								theme: resolvedTheme === 'light' ? 'light' : 'dark'
							}}
							className="relative left-1/2 -mb-4 -translate-x-1/2 pt-4"
						/>
					)}
				</CardContent>
			</Card>
		</div>
	)
}
