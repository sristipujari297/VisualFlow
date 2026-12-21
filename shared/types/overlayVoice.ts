export const voiceStates = ['Microphone off', 'Connecting', 'Listening', 'Processing', 'Speaking',
  'Permission denied', 'Recognition unavailable', 'Controller disconnected', 'Controls paused'] as const

export type VoiceSnapshot = {
  status: typeof voiceStates[number]
  enabled: boolean
  continuous: boolean
  label: string
  feedback: string
}

export type VoiceAction = 'get' | 'start' | 'stop' | 'handsOn' | 'handsOff'
export type VoicePacket = { type: VoiceAction } | { type: 'state'; state: VoiceSnapshot }
export const disconnected: VoiceSnapshot = {
  status: 'Controller disconnected', enabled: false, continuous: false, label: '',
  feedback: 'Keep one signed-in Web Navigator tab open in this window.'
}

export function voicePacket(value: unknown): VoicePacket | undefined {
  const item = value as VoicePacket
  if (item?.type === 'state') {
    const s = item.state
    if (!s || !voiceStates.includes(s.status) || typeof s.enabled !== 'boolean' ||
        typeof s.continuous !== 'boolean' || typeof s.label !== 'string' || s.label.length > 80 ||
        typeof s.feedback !== 'string' || s.feedback.length > 300 ||
        (s.status === 'Listening' && !s.enabled)) return
    return { type: 'state', state: { status: s.status, enabled: s.enabled, continuous: s.continuous,
      label: s.label, feedback: s.feedback } }
  }
  if (['get','start','stop','handsOn','handsOff'].includes(item?.type)) return { type: item.type }
}
