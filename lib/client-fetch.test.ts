import assert from 'node:assert/strict'
import test from 'node:test'
import { fetchJson, invalidatePendingJsonRequests } from './client-fetch.ts'

test('deduplicates concurrent requests to the same URL', async () => {
  const originalFetch = globalThis.fetch
  let requestCount = 0
  let resolveResponse: (response: Response) => void = () => undefined
  globalThis.fetch = (() => {
    requestCount += 1
    return new Promise<Response>((resolve) => {
      resolveResponse = resolve
    })
  }) as typeof fetch

  try {
    const firstRequest = fetchJson<{ value: number }>('/api/test')
    const secondRequest = fetchJson<{ value: number }>('/api/test')
    assert.equal(requestCount, 1)
    resolveResponse(Response.json({ value: 7 }))
    assert.deepEqual(await Promise.all([firstRequest, secondRequest]), [{ value: 7 }, { value: 7 }])
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('invalidates matching in-flight query URLs after data changes', async () => {
  const originalFetch = globalThis.fetch
  const responseResolvers: Array<(response: Response) => void> = []
  let requestCount = 0
  globalThis.fetch = (() => {
    requestCount += 1
    return new Promise<Response>((resolve) => responseResolvers.push(resolve))
  }) as typeof fetch

  try {
    const oldRequest = fetchJson<{ value: string }>('/api/logs?goalId=1')
    invalidatePendingJsonRequests(['/api/logs'])
    const refreshedRequest = fetchJson<{ value: string }>('/api/logs?goalId=1')
    assert.equal(requestCount, 2)

    responseResolvers[0](Response.json({ value: 'old' }))
    responseResolvers[1](Response.json({ value: 'fresh' }))
    assert.deepEqual(await Promise.all([oldRequest, refreshedRequest]), [{ value: 'old' }, { value: 'fresh' }])

    const nextRequest = fetchJson<{ value: string }>('/api/logs?goalId=1')
    assert.equal(requestCount, 3)
    responseResolvers[2](Response.json({ value: 'next' }))
    assert.deepEqual(await nextRequest, { value: 'next' })
  } finally {
    globalThis.fetch = originalFetch
  }
})
