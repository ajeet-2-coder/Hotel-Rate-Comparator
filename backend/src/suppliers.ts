import type { Express } from 'express'
import { parseSearch, suppliers } from './rates'

export function registerSuppliers(app: Express) {
  for (const supplier of suppliers) {
    app.get(`/supplier${supplier}/hotels`, (request, response) => {
      const search = parseSearch(request.query)
      if (!search) {
        response.status(400).json({ error: 'Provide a city and valid stay dates.' })
        return
      }

      const mode = process.env[`SUPPLIER_${supplier}_MODE`] ?? 'normal'
      const attempt = Number(request.query.attempt ?? 1)
      const delay = mode === 'timeout' ? 10_000 : mode === 'delay' ? 2_000 : supplier === 'A' ? 300 : 500

      const timer = setTimeout(() => {
        if (mode === 'error' || (mode === 'flaky' && attempt <= 2)) {
          response.status(503).json({ error: 'Supplier temporarily unavailable.' })
          return
        }
        if (mode === 'empty') {
          response.json([])
          return
        }

        const price = supplier === 'A' ? 120 : 105
        response.json([
          { hotelId: 'central', name: `${search.city} Central Hotel`, price },
          { hotelId: 'park', name: `${search.city} Park Lodge`, price: price + 35 },
        ])
      }, delay)
      response.once('close', () => clearTimeout(timer))
    })
  }
}

