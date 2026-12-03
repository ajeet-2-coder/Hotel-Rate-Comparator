export const taskQueue = 'hotel-rates'
export const temporalNamespace = process.env.TEMPORAL_NAMESPACE ?? 'default'

const apiKey = process.env.TEMPORAL_API_KEY
export const temporalConnection = {
  address: process.env.TEMPORAL_ADDRESS ?? `${process.env.TEMPORAL_HOST ?? '127.0.0.1'}:7233`,
  ...(apiKey && {
    apiKey,
    tls: true,
    metadata: { 'temporal-namespace': temporalNamespace },
  }),
}

