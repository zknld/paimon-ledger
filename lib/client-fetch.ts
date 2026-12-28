const pendingRequests = new Map<string, Promise<unknown>>()
const REQUEST_TIMEOUT_MS = 15_000

export function fetchJson<T>(url: string, errorMessage = 'Could not load data.') {
  const existingRequest = pendingRequests.get(url)
  if (existingRequest) return existingRequest as Promise<T>

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)

  let request: Promise<T>
  request = fetch(url, { cache: 'no-store', signal: controller.signal })
    .then(async (response) => {
      if (!response.ok) throw new Error(errorMessage)
      const contentType = response.headers.get('content-type')
      if (contentType && !contentType.toLowerCase().includes('application/json')) {
        throw new Error(errorMessage)
      }
      return await response.json() as T
    })
    .finally(() => {
      clearTimeout(timeout)
      if (pendingRequests.get(url) === request) pendingRequests.delete(url)
    })

  pendingRequests.set(url, request)
  return request
}

export function invalidatePendingJsonRequests(urls: string[]) {
  for (const url of pendingRequests.keys()) {
    if (urls.some((prefix) => url === prefix || url.startsWith(`${prefix}?`))) pendingRequests.delete(url)
  }
}
