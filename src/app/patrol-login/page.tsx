'use client'

import { useState } from 'react'
import { signIn } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Lock, Eye, EyeOff, Loader2, ShieldCheck, ArrowLeft } from 'lucide-react'
import { toast } from '@/components/ui/toast'

export default function PatrolLoginPage() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)

    try {
      const result = await signIn('credentials', {
        email,
        password,
        redirect: false,
      })

      if (result?.error) {
        setError('Invalid email or password')
        toast.error('Authentication failed: Please check your credentials.', 'Sign In Error')
      } else {
        toast.success('Signed in. Loading patrol portal…', 'Welcome')
        router.push('/patrol-assessment')
        router.refresh()
      }
    } catch {
      setError('An unexpected error occurred. Please try again.')
      toast.error('Connection error. Please try again.', 'Sign In Error')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#f5f7fb] dark:bg-slate-950 px-4 py-8">
      <div className="w-full max-w-[400px]">
        {/* Back link */}
        <Link
          href="/directory"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 mb-4"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to public pages
        </Link>

        <div className="bg-white dark:bg-slate-900 rounded-[24px] shadow-[0_20px_50px_rgba(15,23,42,0.08)] dark:shadow-[0_20px_50px_rgba(0,0,0,0.5)] border border-slate-100 dark:border-slate-800 overflow-hidden animate-scale-in">
          {/* Tricolor banner */}
          <div className="w-full h-1.5 flex">
            <div className="flex-1 bg-[#0b2d64]" />
            <div className="flex-1 bg-[#e5a823]" />
            <div className="flex-1 bg-[#cc1f2e]" />
          </div>

          <div className="p-7">
            <div className="flex justify-center mb-4">
              <div className="w-[72px] h-[72px] rounded-2xl border border-slate-100 dark:border-slate-800 bg-white shadow-sm flex items-center justify-center p-3">
                <img src="/pcc.png" alt="PCC Logo" className="w-full h-full object-contain" />
              </div>
            </div>

            <div className="text-center mb-6">
              <h1 className="text-xl font-bold text-[#0c2b58] dark:text-white tracking-tight flex items-center justify-center gap-2">
                <ShieldCheck className="h-5 w-5 text-emerald-600" />
                Patrol Assessment
              </h1>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-medium">
                PCC SecOps · Sign in to assess guards on patrol
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                  Email / Officer ID
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  autoComplete="email"
                  placeholder="officer@pcc.edu.gh"
                  className="w-full h-12 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 px-4 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent transition"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    autoComplete="current-password"
                    placeholder="••••••••"
                    className="w-full h-12 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 px-4 pr-12 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {error && (
                <p className="text-xs font-semibold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 rounded-lg px-3 py-2">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full h-12 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors"
              >
                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Lock className="h-4 w-4" />}
                {loading ? 'Signing in…' : 'Sign In to Assess'}
              </button>
            </form>

            <p className="text-[10px] text-slate-400 text-center mt-5 leading-relaxed">
              Access requires a PCC SecOps account with patrol assessment
              permission. Contact your supervisor for an account.
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
