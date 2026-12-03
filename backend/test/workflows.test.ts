import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { Context } from '@temporalio/activity'
import { ApplicationFailure, CancelledFailure, WorkflowFailedError } from '@temporalio/client'
import { TestWorkflowEnvironment } from '@temporalio/testing'
import { bundleWorkflowCode, Worker } from '@temporalio/worker'
import type { Hotel, Supplier } from '../src/rates'
import { searchHotels } from '../src/workflows'

const search = { city: 'Mumbai', checkIn: '2028-03-01', checkOut: '2028-03-03' }
const hotel = (price: number): Hotel => ({ hotelId: 'central', name: 'Central Hotel', price })
type Offer = number | 'empty' | 'error' | 'slow' | 'flaky'

test('hotel search workflow', { timeout: 180_000 }, async (t) => {
  const downloadDir = resolve('../.temporal-bin')
  mkdirSync(downloadDir, { recursive: true })
  const env = await TestWorkflowEnvironment.createLocal({
    server: {
      executable: process.env.TEMPORAL_CLI_PATH
        ? { type: 'existing-path', path: process.env.TEMPORAL_CLI_PATH }
        : { type: 'cached-download', downloadDir, ttl: '30 days' },
    },
  })

  try {
    const workflowBundle = await bundleWorkflowCode({ workflowsPath: require.resolve('../src/workflows') })
    const taskQueue = 'hotel-rates-test'
    let offers: Record<Supplier, Offer>
    let attempts: Record<Supplier, number>
    let cancelled: Set<Supplier>

    const worker = await Worker.create({
      connection: env.nativeConnection,
      taskQueue,
      workflowBundle,
      activities: {
        async fetchHotels(supplier: Supplier): Promise<Hotel[]> {
          const activity = Context.current()
          attempts[supplier] = activity.info.attempt
          const offer = offers[supplier]
          if (offer === 'error' || (offer === 'flaky' && activity.info.attempt < 3)) {
            throw new Error('Temporary supplier error')
          }
          if (offer === 'empty') return []
          if (offer === 'slow') {
            activity.heartbeat()
            const heartbeat = setInterval(() => activity.heartbeat(), 100)
            try {
              await delay(12_000, undefined, { signal: activity.cancellationSignal })
              return [hotel(1)]
            } catch (error) {
              if (activity.cancellationSignal.aborted) {
                cancelled.add(supplier)
                await activity.cancelled
              }
              throw error
            } finally {
              clearInterval(heartbeat)
            }
          }
          return [hotel(offer === 'flaky' ? 80 : offer)]
        },
      },
    })

    async function start(a: Offer, b: Offer) {
      offers = { A: a, B: b }
      attempts = { A: 0, B: 0 }
      cancelled = new Set()
      return env.client.workflow.start(searchHotels, {
        taskQueue,
        workflowId: randomUUID(),
        args: [search],
        workflowExecutionTimeout: '15 seconds',
      })
    }

    async function expectCancellation(count: number) {
      for (let i = 0; i < 40 && cancelled.size < count; i++) await delay(50)
      assert.equal(cancelled.size, count)
    }

    await worker.runUntil(async () => {
      const winners = [
        ['Supplier A is cheaper', 100, 110, 'A', 100],
        ['Supplier B is cheaper', 110, 90, 'B', 90],
        ['Equal rates choose Supplier A', 100, 100, 'A', 100],
        ['Supplier A fails and Supplier B succeeds', 'error', 90, 'B', 90],
        ['One supplier is empty', 100, 'empty', 'A', 100],
      ] as const

      for (const [title, a, b, supplier, price] of winners) {
        await t.test(title, async () => {
          const handle = await start(a, b)
          assert.deepEqual(await handle.result(), { ...hotel(price), supplier })
        })
      }

      const failures = [
        ['Both suppliers fail', 'error', 'SuppliersUnavailable', 'Both suppliers are unavailable.'],
        ['Both suppliers are empty', 'empty', 'NoHotels', 'No hotels found.'],
      ] as const

      for (const [title, offer, type, message] of failures) {
        await t.test(title, async () => {
          const handle = await start(offer, offer)
          await assert.rejects(handle.result(), (error) =>
            error instanceof WorkflowFailedError && error.cause instanceof ApplicationFailure &&
            error.cause.type === type && error.cause.message === message)
        })
      }

      await t.test('Cancels a slow supplier and keeps the other rate', async () => {
        const handle = await start('slow', 90)
        assert.deepEqual(await handle.result(), { ...hotel(90), supplier: 'B' })
        await expectCancellation(1)
        assert.ok(cancelled.has('A'))
        assert.equal(attempts.A, 1)
      })

      await t.test('Retries Supplier A twice before it succeeds', async () => {
        const handle = await start('flaky', 90)
        assert.deepEqual(await handle.result(), { ...hotel(80), supplier: 'A' })
        assert.equal(attempts.A, 3)
      })

      await t.test('Cancels both running activities when the search is cancelled', async () => {
        const handle = await start('slow', 'slow')
        for (let i = 0; i < 40 && (!attempts.A || !attempts.B); i++) await delay(50)
        assert.deepEqual(attempts, { A: 1, B: 1 })
        await handle.cancel()
        await assert.rejects(handle.result(), (error) =>
          error instanceof WorkflowFailedError && error.cause instanceof CancelledFailure)
        await expectCancellation(2)
      })
    })
  } finally {
    await env.teardown()
  }
})
