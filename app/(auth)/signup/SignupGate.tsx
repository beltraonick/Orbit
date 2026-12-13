'use client'

import Link from 'next/link'
import { useSalesChannel } from '@/lib/use-native-app'
import { SignupForm } from './SignupForm'

// Company sign-up: website and iOS builds with Apple In-App Purchase. The
// iOS 1.0 build (no IAP, App Store guideline 3.1.1) shows how to sign in or
// join a company instead of the form.
export function SignupGate() {
  const channel = useSalesChannel()

  if (channel === null) return null

  // Company sign-up shows in the app too: every new company starts on the
  // free plan. (Kept below, switched off, in case it has to be hidden again.)
  if (channel === 'none' && process.env.NEXT_PUBLIC_IOS_HIDE_SIGNUP === 'on') {
    return (
      <div className="flex flex-col gap-4 text-center">
        <p className="text-sm text-secondary">
          New company accounts can&apos;t be created in the app. Sign in with your account, or join your company with the invite code from your employer.
        </p>
        <Link
          href="/login"
          className="inline-flex items-center justify-center font-medium rounded-button bg-brand hover:bg-brand-hover text-white h-12 px-6 text-base w-full"
        >
          Sign in
        </Link>
        <Link href="/register" className="text-sm text-brand hover:text-brand-hover font-medium">
          Join with an invite code
        </Link>
      </div>
    )
  }

  return <SignupForm />
}
