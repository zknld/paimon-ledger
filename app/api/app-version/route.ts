import { NextResponse } from 'next/server'
import { readAppVersion } from '@/lib/app-version'

export const runtime = 'nodejs'

export async function GET() {
  return NextResponse.json({ version: await readAppVersion() })
}