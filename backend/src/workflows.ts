import {
  ActivityCancellationType,
  ApplicationFailure,
  CancellationScope,
  isCancellation,
  proxyActivities,
} from '@temporalio/workflow'
import type * as activities from './activities'
import { cheapestRate, suppliers, type Search } from './rates'

const { fetchHotels } = proxyActivities<typeof activities>({
  startToCloseTimeout: '6 seconds',
  heartbeatTimeout: '1 second',
  cancellationType: ActivityCancellationType.TRY_CANCEL,
  retry: { maximumAttempts: 3, initialInterval: '250 milliseconds' },
})

export async function searchHotels(search: Search) {
  const results = await Promise.all(suppliers.map(async (supplier) => {
    try {
      const hotels = await CancellationScope.withTimeout('5 seconds', () => fetchHotels(supplier, search))
      return hotels.map((hotel) => ({ ...hotel, supplier }))
    } catch (error) {
      // A supplier's own deadline is recoverable. A cancelled search is not.
      if (isCancellation(error) && CancellationScope.current().consideredCancelled) throw error
      return null
    }
  }))

  const available = results.flatMap((rates) => rates ?? [])
  const best = cheapestRate(available)
  if (best) return best

  if (results.every((rates) => rates === null)) {
    throw ApplicationFailure.nonRetryable('Both suppliers are unavailable.', 'SuppliersUnavailable')
  }
  throw ApplicationFailure.nonRetryable('No hotels found.', 'NoHotels')
}

