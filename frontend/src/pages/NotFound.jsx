/**
 * NotFound (404) page
 */
import Button from '@/components/ui/Button'

export default function NotFound() {
  return (
    <main className="min-h-screen bg-cream flex flex-col items-center justify-center px-6 text-center">
      <h1 className="font-serif text-4xl text-ink mb-6">Page not found</h1>
      <Button variant="primary" href="/">
        Back to home
      </Button>
    </main>
  )
}
