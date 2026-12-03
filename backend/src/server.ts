import { randomUUID } from 'node:crypto'
import { ApplicationFailure, Client, Connection, WorkflowFailedError } from '@temporalio/client'
import express from 'express'
import { parseSearch } from './rates'
import { registerSuppliers } from './suppliers'
import { taskQueue, temporalConnection, temporalNamespace } from './temporal'
import type { searchHotels } from './workflows'

async function main() {
  const connection = await Connection.connect(temporalConnection)
  const client = new Client({ connection, namespace: temporalNamespace })
  const app = express()

  app.get('/health', (_request, response) => response.json({ status: 'ok' }))
  const frontendOrigin = process.env.FRONTEND_ORIGIN?.trim().replace(/\/$/, '')
  app.use('/api/search-hotels', (request, response, next) => {
    response.vary('Origin')
    if (frontendOrigin && request.get('Origin') === frontendOrigin) {
      response.set('Access-Control-Allow-Origin', frontendOrigin)
      response.set('Access-Control-Allow-Methods', 'POST, OPTIONS')
      response.set('Access-Control-Allow-Headers', 'Content-Type')
    }
    if (request.method === 'OPTIONS') {
      response.sendStatus(204)
      return
    }
    next()
  })
  app.use(express.json({ limit: '8kb' }))
  registerSuppliers(app)

  app.post('/api/search-hotels', async (request, response) => {
    const search = parseSearch(request.body)
    if (!search) {
      response.status(400).json({ error: 'Enter a city and choose a check-out date after check-in.' })
      return
    }

    try {
      const handle = await client.workflow.start<typeof searchHotels>('searchHotels', {
        workflowId: `hotel-search-${randomUUID()}`,
        taskQueue,
        args: [search],
        workflowExecutionTimeout: '20 seconds',
      })

      const cancelOnDisconnect = () => {
        if (!response.writableEnded) {
          void handle.cancel().catch((error) => console.error('Workflow cancellation failed:', error))
        }
      }
      response.once('close', cancelOnDisconnect)
      try {
        // The connection may have closed while Temporal was starting the workflow.
        if (response.destroyed) {
          cancelOnDisconnect()
          return
        }
        response.json(await handle.result())
      } finally {
        response.off('close', cancelOnDisconnect)
      }
    } catch (error) {
      if (response.destroyed) return
      const cause = error instanceof WorkflowFailedError ? error.cause : undefined
      if (cause instanceof ApplicationFailure) {
        if (cause.type === 'NoHotels') {
          response.status(404).json({ error: cause.message })
          return
        }
        if (cause.type === 'SuppliersUnavailable') {
          response.status(502).json({ error: cause.message })
          return
        }
      }
      console.error(error)
      response.status(503).json({ error: 'Hotel search is temporarily unavailable. Please try again.' })
    }
  })

  const host = process.env.HOST ?? '127.0.0.1'
  const port = Number(process.env.PORT ?? 3000)
  app.listen(port, host, () => console.log(`Hotel API listening on http://${host}:${port}`))
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})

