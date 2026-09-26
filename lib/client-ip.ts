import { isIP } from 'node:net'

export function getClientRateLimitKey(request: Request, trustedHeader = process.env.APP_TRUSTED_CLIENT_IP_HEADER) {
  const headerName = trustedHeader?.trim()
  if (!headerName) return 'unknown'

  try {
    const address = request.headers.get(headerName)?.trim()
    return address && isIP(address) ? address : 'unknown'
  } catch {
    return 'unknown'
  }
}
