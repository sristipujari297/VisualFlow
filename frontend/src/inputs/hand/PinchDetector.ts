import { GestureMatch, HandLandmarkPoint, HandSide } from './HandTypes';

/**
 * Pinch gesture recognition has been removed.
 * Stub kept for file-structure compatibility.
 */
export function detectPinch(_landmarks: HandLandmarkPoint[]): GestureMatch | null {
  return null;
}

export class PinchDetector {
  public detect(
    _hand: HandSide,
    _landmarks: HandLandmarkPoint[]
  ): GestureMatch | null {
    return null;
  }

  public clearHand(_hand: HandSide): void {}

  public resetAll(): void {}
}

export default PinchDetector;
