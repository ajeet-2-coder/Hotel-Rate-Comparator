import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cheapestRate, parseSearch, type Rate } from '../src/rates'

const hotel = { hotelId: 'central', name: 'Central Hotel' }
const a: Rate = { ...hotel, supplier: 'A', price: 100 }
const b: Rate = { ...hotel, supplier: 'B', price: 90 }

test('selects the lowest price across all offers', () => {
  assert.equal(cheapestRate([a, b, { ...a, price: 110 }]), b)
  assert.equal(cheapestRate([{ ...b, price: 120 }, a]), a)
})

test('gives Supplier A a tie regardless of input order', () => {
  assert.equal(cheapestRate([{ ...b, price: 100 }, a]), a)
  assert.equal(cheapestRate([a, { ...b, price: 100 }]), a)
})

test('handles empty offers', () => {
  assert.equal(cheapestRate([]), undefined)
})

test('validates and normalizes search input', () => {
  const search = { city: ' Mumbai ', checkIn: '2028-02-29', checkOut: '2028-03-01' }
  assert.deepEqual(parseSearch(search), { ...search, city: 'Mumbai' })
  assert.equal(parseSearch({ ...search, city: ' ' }), undefined)
  assert.equal(parseSearch({ ...search, checkIn: '2027-02-29' }), undefined)
  assert.equal(parseSearch({ ...search, checkOut: search.checkIn }), undefined)
  assert.equal(parseSearch(null), undefined)
})

