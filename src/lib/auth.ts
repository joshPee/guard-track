import { NextAuthOptions } from 'next-auth'
import CredentialsProvider from 'next-auth/providers/credentials'
import bcrypt from 'bcryptjs'
import { prisma } from './prisma'

// ---------------------------------------------------------------------------
// Login brute-force throttle (in-memory, per server instance).
// After MAX_ATTEMPTS failed logins within WINDOW_MS the account key is locked
// for LOCK_MS. Covers both the admin /login and patrol /patrol-login flows.
// ---------------------------------------------------------------------------
const loginAttempts = new Map<string, { count: number; firstFail: number; lockedUntil: number }>()
const LOGIN_MAX_ATTEMPTS = 5
const LOGIN_WINDOW_MS = 15 * 60 * 1000
const LOGIN_LOCK_MS = 15 * 60 * 1000

function throttleKey(email: string) {
  return email.trim().toLowerCase()
}

function isLoginThrottled(email: string): boolean {
  const rec = loginAttempts.get(throttleKey(email))
  if (!rec) return false
  const now = Date.now()
  if (rec.lockedUntil > now) return true
  if (now - rec.firstFail > LOGIN_WINDOW_MS) {
    loginAttempts.delete(throttleKey(email))
    return false
  }
  return false
}

function recordLoginFailure(email: string) {
  const key = throttleKey(email)
  const now = Date.now()
  const rec = loginAttempts.get(key)
  if (!rec || now - rec.firstFail > LOGIN_WINDOW_MS) {
    loginAttempts.set(key, { count: 1, firstFail: now, lockedUntil: 0 })
    return
  }
  rec.count += 1
  if (rec.count >= LOGIN_MAX_ATTEMPTS) {
    rec.lockedUntil = now + LOGIN_LOCK_MS
  }
}

function clearLoginFailures(email: string) {
  loginAttempts.delete(throttleKey(email))
}

// Prevent unbounded growth on long-lived instances.
setInterval(() => {
  const now = Date.now()
  loginAttempts.forEach((v, k) => {
    if (v.lockedUntil < now && now - v.firstFail > LOGIN_WINDOW_MS) loginAttempts.delete(k)
  })
}, 10 * 60 * 1000).unref?.()

export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      name: 'Credentials',
      credentials: {
        email: { label: 'Email', type: 'email' },
        password: { label: 'Password', type: 'password' },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) {
          return null
        }

        if (isLoginThrottled(credentials.email)) {
          return null
        }

        const user = await prisma.user.findUnique({
          where: { email: credentials.email },
        })

        if (!user || !user.isActive) {
          recordLoginFailure(credentials.email)
          return null
        }

        const isPasswordValid = await bcrypt.compare(
          credentials.password,
          user.passwordHash
        )

        if (!isPasswordValid) {
          recordLoginFailure(credentials.email)
          return null
        }

        clearLoginFailures(credentials.email)

        // Track last successful login (fire-and-forget)
        prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } }).catch(() => {})

        return {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          photoUrl: user.photoUrl,
          shiftScope: user.shiftScope,
        }
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user, trigger, session }) {
      if (user) {
        token.role = user.role
        token.id = user.id
        token.photoUrl = user.photoUrl ?? null
        token.shiftScope = user.shiftScope ?? null
      }
      // Persist token updates
      if (trigger === 'update' && session) {
        token = { ...token, ...session }
      }
      return token
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.role = token.role as string
        session.user.id = token.id as string
        session.user.photoUrl = (token.photoUrl as string | null) ?? null
        session.user.shiftScope = (token.shiftScope as string | null) ?? null
      }
      return session
    },
    async redirect({ url, baseUrl }) {
      // Allows relative callback URLs
      if (url.startsWith('/')) return url
      // Allows callback URLs on the same origin
      try {
        const parsedUrl = new URL(url)
        const parsedBase = new URL(baseUrl)
        if (parsedUrl.host === parsedBase.host) return url
      } catch {}
      return baseUrl
    },
  },
  pages: {
    signIn: '/login',
  },
  session: {
    strategy: 'jwt',
    maxAge: 7 * 24 * 60 * 60, // 7 days
  },
  jwt: {
    maxAge: 7 * 24 * 60 * 60, // 7 days
  },
  secret: process.env.NEXTAUTH_SECRET,
  debug: process.env.NODE_ENV === 'development',
}
