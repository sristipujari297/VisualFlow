import { preferences } from '../../services/preferences'
export function stopSpeaking(): void {
  window.speechSynthesis?.cancel()
}

export function speakText(text: string): boolean {
  if (!window.speechSynthesis || typeof SpeechSynthesisUtterance === 'undefined') {
    return false
  }

  const utterance = new SpeechSynthesisUtterance(text)
  const prefs = preferences()
  utterance.lang = prefs.language
  utterance.voice = window.speechSynthesis.getVoices().find(v => v.voiceURI === prefs.voice) ?? null
  utterance.rate = prefs.rate
  utterance.pitch = prefs.pitch
  utterance.volume = prefs.volume

  stopSpeaking()
  window.speechSynthesis.speak(utterance)
  return true
}