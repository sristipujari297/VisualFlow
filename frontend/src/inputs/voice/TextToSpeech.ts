export function stopSpeaking(): void {
  window.speechSynthesis?.cancel()
}

export function speakText(text: string): boolean {
  if (!window.speechSynthesis || typeof SpeechSynthesisUtterance === 'undefined') {
    return false
  }

  const utterance = new SpeechSynthesisUtterance(text)
  utterance.lang = 'en-IN'

  stopSpeaking()
  window.speechSynthesis.speak(utterance)
  return true
}