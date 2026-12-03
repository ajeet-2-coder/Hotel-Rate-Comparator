export const suppliers = ['A', 'B'] as const
export type Supplier = typeof suppliers[number]

export interface Search {
  city: string
  checkIn: string
  checkOut: string
}

export interface Hotel {
  hotelId: string
  name: string
  price: number
}

export interface Rate extends Hotel {
  supplier: Supplier
}

export function cheapestRate(rates: Rate[]): Rate | undefined {
  // Supplier A wins ties. Within one supplier, keep the first offer.
  return rates.reduce<Rate | undefined>((best, rate) => {
    if (!best || rate.price < best.price) return rate
    if (rate.price === best.price && rate.supplier === 'A' && best.supplier === 'B') return rate
    return best
  }, undefined)
}

function isDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(value)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export function parseSearch(input: unknown): Search | undefined {
  if (!input || typeof input !== 'object') return
  const { city, checkIn, checkOut } = input as Record<string, unknown>

  if (typeof city !== 'string' || !city.trim() || city.trim().length > 100) return
  if (!isDate(checkIn) || !isDate(checkOut) || checkOut <= checkIn) return

  return { city: city.trim(), checkIn, checkOut }
}

