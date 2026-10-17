const pendingRequests = new Map<string, Promise<unknown>>()

export function fetchJson<T>(url: string, errorMessage = 'Could not load data.') {
  const existingRequest = pendingRequests.get(url)
  if (existingRequest) return existingRequest as Promise<T>

  let request: Promise<T>
  request = fetch(url, { cache: 'no-store' })
    .then(async (response) => {
      if (!response.ok) throw new Error(errorMessage)
      return await response.json() as T
    })
    .finally(() => {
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
