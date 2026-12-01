/**
 * NotFound (404) page
 */
import { Link } from 'react-router-dom'
import Button from '@/components/ui/Button'

export default function NotFound() {
  return (
    <main className="min-h-screen bg-cream flex flex-col items-center justify-center px-6 text-center">
      <p className="text-brand font-semibold text-sm uppercase tracking-widest mb-3">404</p>
      <h1 className="font-serif text-4xl text-ink mb-4">Page not found</h1>
      <p className="text-muted mb-8 max-w-sm">
        The page you&rsquo;re looking for doesn&rsquo;t exist or has been moved.
      </p>
      <Button variant="primary" href="/">
        Back to home
      </Button>
    </main>
  )
}
