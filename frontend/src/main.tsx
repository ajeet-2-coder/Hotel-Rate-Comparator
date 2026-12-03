import { useEffect, useRef, useState, type FormEvent } from 'react'
import { createRoot } from 'react-dom/client'
import './style.css'

type Rate = {
  name: string
  price: number
  supplier: 'A' | 'B'
}

const formatPrice = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
const apiUrl = (import.meta.env.VITE_API_URL ?? '').trim().replace(/\/$/, '')

function App() {
  const [rate, setRate] = useState<Rate>()
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [loading, setLoading] = useState(false)
  const [checkIn, setCheckIn] = useState('')
  const activeRequest = useRef<AbortController | null>(null)

  useEffect(() => () => activeRequest.current?.abort(), [])

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (activeRequest.current) return

    const form = new FormData(event.currentTarget)
    const city = String(form.get('city')).trim()
    const checkOut = String(form.get('checkOut'))
    setError('')
    setStatus('')
    setRate(undefined)

    if (!city || checkOut <= checkIn) {
      setError('Enter a city and choose a check-out date after check-in.')
      return
    }

    const controller = new AbortController()
    activeRequest.current = controller
    setLoading(true)
    setStatus('Comparing supplier rates...')

    try {
      const response = await fetch(`${apiUrl}/api/search-hotels`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ city, checkIn, checkOut }),
        signal: controller.signal,
      })
      const result = await response.json().catch(() => null)
      controller.signal.throwIfAborted()
      if (!response.ok || !result) {
        setError(result?.error ?? 'Hotel search is unavailable. Please try again.')
        return
      }
      setRate(result)
    } catch {
      if (controller.signal.aborted) {
        setStatus('Search cancelled.')
      } else {
        setError('Could not reach the hotel search service. Please try again.')
      }
    } finally {
      if (!controller.signal.aborted) setStatus('')
      activeRequest.current = null
      setLoading(false)
    }
  }

  return (
    <>
      <header className="topbar">
        <div className="frame brand">Hotel Rate Comparator</div>
      </header>

      <main className="frame">
        <section className="intro" aria-labelledby="page-title">
          <h1 id="page-title">Find the best hotel rate</h1>
          <p>Compare rates from two suppliers for your city and stay dates.</p>
        </section>

        <form className="search-card" onSubmit={search}>
          <div className="fields">
            <label>
              City
              <input name="city" placeholder="e.g. Mumbai" maxLength={100} required disabled={loading} />
            </label>
            <label>
              Check-in
              <input name="checkIn" type="date" required disabled={loading} value={checkIn}
                onChange={(event) => setCheckIn(event.target.value)} />
            </label>
            <label>
              Check-out
              <input name="checkOut" type="date" min={checkIn || undefined} required disabled={loading} />
            </label>
          </div>
          <div className="actions">
            <button type="submit" disabled={loading}>Compare rates</button>
            {loading && <button type="button" className="cancel"
              onClick={() => activeRequest.current?.abort()}>Cancel search</button>}
          </div>
        </form>

        <div role="status" aria-live="polite">
          {status && <p className="notice">{status}</p>}
          {rate && <section className="result" aria-labelledby="result-title">
            <div>
              <h2 id="result-title">{rate.name}</h2>
              <p>Supplier {rate.supplier}</p>
            </div>
            <div className="price">
              <strong>{formatPrice.format(rate.price)}</strong>
              <span>per night</span>
            </div>
          </section>}
        </div>
        {error && <p role="alert" className="notice error">{error}</p>}
        <footer>Demo rates from mock suppliers. Prices are shown in USD.</footer>
      </main>
    </>
  )
}

createRoot(document.getElementById('root')!).render(<App />)

