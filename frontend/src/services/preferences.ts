import { useSyncExternalStore } from 'react'
import { MEDIA_SEEK_SECONDS } from '../../../shared/types/command.types'
import { services, type Service } from '../inputs/voice/IntentProcessor'

export const languages = ['en-IN', 'en-US', 'en-GB'] as const
export const defaults = {
  language: 'en-IN' as typeof languages[number], continuous: false, spoken: false,
  voice: '', rate: 1, pitch: 1, volume: 1,
  reduced: false, contrast: false, size: 100, transcript: true, feedback: true,
  seek: MEDIA_SEEK_SECONDS as number, step: 10, speed: 1, service: 'Google' as Service, history: false,
}
export type Settings = typeof defaults
export type Recent = { service: Service; text: string }
const key = 'visualflow.preferences.v1'
let persistent = true
let recent: Recent[] = []
let settings = { ...defaults }
const valid: { [K in keyof Settings]?: (v: Settings[K]) => boolean } = {
  language: v => languages.includes(v), service: v => services.includes(v),
  seek: v => [5,10,15,30].includes(v), step: v => [5,10,15].includes(v),
  speed: v => v >= .25 && v <= 3 && Number.isInteger(v * 4),
  rate: v => v >= .5 && v <= 2, pitch: v => v >= 0 && v <= 2,
  volume: v => v >= 0 && v <= 1, size: v => [100,112,125].includes(v),
  voice: v => v.length < 500,
}

function restore<K extends keyof Settings>(name: K, value: unknown) {
  if (typeof value !== typeof defaults[name]) return
  const typed = value as Settings[K]
  if (valid[name]?.(typed) !== false) settings[name] = typed
}

try {
  const data = JSON.parse(localStorage.getItem(key) || '{}')
  for (const name of Object.keys(defaults) as (keyof Settings)[]) restore(name, data?.[name])
  if (settings.history && Array.isArray(data.recent)) {
    recent = data.recent.filter((r: Recent) => r && services.includes(r.service) &&
      typeof r.text === 'string' && r.text.length <= 500).slice(0, 8)
  }
} catch (error) {
  persistent = error instanceof SyntaxError
}

const listeners = new Set<() => void>()
function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
export const preferences = () => settings
export const useSettings = () => useSyncExternalStore(subscribe, preferences)
export const historyItems = () => recent
export const savesLocally = () => persistent

export function save(change: Partial<Settings>, items = recent) {
  settings = { ...settings, ...change }
  recent = settings.history ? items.slice(0, 8) : []
  try {
    localStorage.setItem(key, JSON.stringify({ ...settings, recent }))
    persistent = true
  } catch {
    persistent = false
  }
  listeners.forEach(listener => listener())
}
