import { Context } from '@temporalio/activity'
import type { Hotel, Search, Supplier } from './rates'

export async function fetchHotels(supplier: Supplier, search: Search): Promise<Hotel[]> {
  const activity = Context.current()
  const hostPort = process.env.SUPPLIER_HOSTPORT ?? `127.0.0.1:${process.env.PORT ?? 3000}`
  const baseUrl = process.env.SUPPLIER_BASE_URL ?? `http://${hostPort}`
  const url = new URL(`/supplier${supplier}/hotels`, baseUrl)
  url.search = new URLSearchParams({
    ...search,
    attempt: String(activity.info.attempt),
  }).toString()

  // Temporal delivers cancellation when the activity heartbeats.
  activity.heartbeat()
  const heartbeat = setInterval(() => activity.heartbeat(), 250)
  try {
    const response = await fetch(url, { signal: activity.cancellationSignal })
    if (!response.ok) {
      await response.body?.cancel()
      throw new Error(`Supplier ${supplier} returned HTTP ${response.status}`)
    }
    return await response.json() as Hotel[]
  } catch (error) {
    // Preserve Temporal's cancellation error when fetch is aborted.
    if (activity.cancellationSignal.aborted) await activity.cancelled
    throw error
  } finally {
    clearInterval(heartbeat)
  }
}

