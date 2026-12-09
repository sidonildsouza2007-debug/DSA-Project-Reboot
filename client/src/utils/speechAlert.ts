import { ZoneAlert } from '../types';

const COOLDOWN_MS = 15000;
const lastSpokenMap = new Map<string, number>();

export function speakTopAlert(alerts: ZoneAlert[], muted: boolean): ZoneAlert | null {
  if (alerts.length === 0) return null;

  const now = Date.now();
  // Alerts are already ordered by Min-Heap priority from the backend
  for (const alert of alerts) {
    const lastSpoken = lastSpokenMap.get(alert.id) ?? 0;
    if (now - lastSpoken >= COOLDOWN_MS) {
      lastSpokenMap.set(alert.id, now);
      if (!muted && typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(alert.message);
        utterance.rate = 1.05;
        utterance.pitch = alert.priority === 1 ? 1.15 : 1.0;
        window.speechSynthesis.speak(utterance);
      }
      return alert;
    }
  }
  return null;
}

export function clearSpeechCooldowns() {
  lastSpokenMap.clear();
}
