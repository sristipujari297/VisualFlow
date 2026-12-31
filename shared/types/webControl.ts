import { COMMAND_ACTIONS, type WebCommand } from './command.types'

export interface WebRequest {
  action: WebCommand['action']
  target?: number
  seconds?: number
  selected?: number
  confirmation?: string
}

export interface WebResult {
  success: boolean
  feedback: string
  selected?: number
  confirmation?: string
}

export function validWebRequest(input: unknown): input is WebRequest {
  if (!input || typeof input !== 'object') return false
  const item = input as WebRequest
  const numbered = item.action === 'switch_tab' || item.action === 'select_tab'
  return Object.keys(item).every(k => ['action','target','seconds','selected','confirmation'].includes(k)) &&
    COMMAND_ACTIONS.web.includes(item.action) &&
    (numbered ? Number.isSafeInteger(item.target) && item.target! > 0 : item.target === undefined) &&
    (item.selected === undefined || (Number.isSafeInteger(item.selected) && item.selected > 0)) &&
    (item.seconds === undefined || (item.seconds === 10 && ['seek_forward','seek_backward'].includes(item.action))) &&
    (item.action === 'confirm_close'
      ? typeof item.confirmation === 'string' && /^[\da-f-]{36}$/i.test(item.confirmation)
      : item.confirmation === undefined)
}

export function controllerOrigin(origin: string) {
  return (
    origin === 'https://visualflow.cv' ||
    origin === 'https://visualflow-two.vercel.app' ||
    /^http:\/\/(localhost|127\.0\.0\.1):(5173|5174|3000)$/.test(origin)
  )
}
