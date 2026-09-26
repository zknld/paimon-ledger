import { NextResponse } from 'next/server'
import db from '@/lib/db'
import { normalizeUserStatsConfig, type UserProfileSettings, type UserProfileSource, type UserStatsConfig } from '@/lib/user-profile'

export const runtime = 'nodejs'

function parseStats(value: string | undefined) {
  if (!value) return {} as UserStatsConfig
  try {
    return JSON.parse(value) as UserStatsConfig
  } catch {
    return {} as UserStatsConfig
  }
}

export async function GET() {
  const row = db.prepare(`
    SELECT profile_source AS profileSource,
      character_stats AS characterStats,
      weapon_stats AS weaponStats,
      lifetime_stats AS lifetime
    FROM user_settings
    WHERE id = 1
  `).get() as { profileSource: UserProfileSource; characterStats: string; weaponStats: string; lifetime: string } | undefined

  const settings: UserProfileSettings = {
    profileSource: row?.profileSource ?? 'average',
    characterStats: normalizeUserStatsConfig(parseStats(row?.characterStats)),
    weaponStats: normalizeUserStatsConfig(parseStats(row?.weaponStats)),
    lifetime: parseStats(row?.lifetime) as UserProfileSettings['lifetime'],
  }
  return NextResponse.json(settings)
}
