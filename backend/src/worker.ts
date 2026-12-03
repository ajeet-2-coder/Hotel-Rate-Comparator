import { NativeConnection, Worker } from '@temporalio/worker'
import * as activities from './activities'
import { taskQueue, temporalConnection, temporalNamespace } from './temporal'

async function main() {
  const connection = await NativeConnection.connect(temporalConnection)
  const bundlePath = process.env.WORKFLOW_BUNDLE_PATH
  try {
    const worker = await Worker.create({
      connection,
      namespace: temporalNamespace,
      taskQueue,
      ...(bundlePath
        ? {
            workflowBundle: { codePath: bundlePath },
            reuseV8Context: true,
            workflowThreadPoolSize: 1,
            maxCachedWorkflows: 8,
            maxConcurrentWorkflowTaskExecutions: 2,
            maxConcurrentActivityTaskExecutions: 4,
          }
        : { workflowsPath: require.resolve('./workflows') }),
      activities,
    })
    await worker.run()
  } finally {
    await connection.close()
  }
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})

