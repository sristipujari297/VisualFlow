import { supabase } from './supabase';
import type { HandCalibrationSession } from '../inputs/hand/HandCalibration';
import { GESTURE_CALIBRATION_SPECS } from '../inputs/head/HeadCalibration';
import type { HeadCalibrationSession } from '../inputs/head/HeadCalibration';

export type CalibrationInteractionType = 'head' | 'hand' | 'voice';
export type CalibrationRecordStatus = 'in_progress' | 'completed';

export const HEAD_CALIBRATION_SCHEMA_VERSION = 1;
export const HAND_CALIBRATION_SCHEMA_VERSION = 1;

export interface CalibrationRecord<T = Record<string, unknown>> {
  id: string;
  user_id: string;
  interaction_type: CalibrationInteractionType;
  status: CalibrationRecordStatus;
  calibration_data: T;
  schema_version: number;
  calibrated_at: string | null;
  created_at: string;
  updated_at: string;
}

export async function getCalibrationRecords(
  userId: string
): Promise<CalibrationRecord[]> {
  const { data, error } = await supabase
    .from('calibration_results')
    .select('*')
    .eq('user_id', userId);

  if (error) {
    throw error;
  }

  return (data ?? []) as CalibrationRecord[];
}

export async function getCalibrationRecord<T = Record<string, unknown>>(
  userId: string,
  interactionType: CalibrationInteractionType
): Promise<CalibrationRecord<T> | null> {
  const { data, error } = await supabase
    .from('calibration_results')
    .select('*')
    .eq('user_id', userId)
    .eq('interaction_type', interactionType)
    .maybeSingle();

  if (error) {
    throw error;
  }

  return (data as CalibrationRecord<T> | null) ?? null;
}

export interface UpsertCalibrationParams<T> {
  userId: string;
  interactionType: CalibrationInteractionType;
  status: CalibrationRecordStatus;
  calibrationData: T;
  schemaVersion?: number;
  calibratedAt?: string | null;
}

export async function upsertCalibrationRecord<T = Record<string, unknown>>({
  userId,
  interactionType,
  status,
  calibrationData,
  schemaVersion = HEAD_CALIBRATION_SCHEMA_VERSION,
  calibratedAt = null,
}: UpsertCalibrationParams<T>): Promise<CalibrationRecord<T>> {
  const { data, error } = await supabase
    .from('calibration_results')
    .upsert(
      {
        user_id: userId,
        interaction_type: interactionType,
        status,
        calibration_data: calibrationData,
        schema_version: schemaVersion,
        calibrated_at: calibratedAt,
      },
      { onConflict: 'user_id,interaction_type' }
    )
    .select('*')
    .single();

  if (error) {
    throw error;
  }

  return data as CalibrationRecord<T>;
}

export async function deleteCalibrationRecord(
  userId: string,
  interactionType: CalibrationInteractionType
): Promise<void> {
  const { error } = await supabase
    .from('calibration_results')
    .delete()
    .eq('user_id', userId)
    .eq('interaction_type', interactionType);

  if (error) {
    throw error;
  }
}

export function isHeadCalibrationComplete(
  session: HeadCalibrationSession
): boolean {
  if (!session.neutral) return false;

  const allHandled = GESTURE_CALIBRATION_SPECS.every((spec) =>
    Boolean(session.gestures[spec.id])
  );
  if (!allHandled) return false;

  const enabledGestures = GESTURE_CALIBRATION_SPECS.map(
    (spec) => session.gestures[spec.id]
  ).filter((rec) => rec && rec.status === 'completed' && rec.enabled);

  if (enabledGestures.length === 0) return false;

  return enabledGestures.every(
    (rec) =>
      rec !== undefined &&
      typeof rec.activationThreshold === 'number' &&
      Number.isFinite(rec.activationThreshold) &&
      rec.activationThreshold > 0
  );
}

export function validateHeadCalibrationRecord(
  record: CalibrationRecord<HeadCalibrationSession>
): { ok: true; session: HeadCalibrationSession } | { ok: false; reason: string } {
  if (record.schema_version !== HEAD_CALIBRATION_SCHEMA_VERSION) {
    return {
      ok: false,
      reason: `Unsupported calibration schema version (${record.schema_version}).`,
    };
  }

  const data = record.calibration_data;
  if (!data || typeof data !== 'object' || typeof data.gestures !== 'object') {
    return {
      ok: false,
      reason: 'Saved calibration data is malformed.',
    };
  }

  return { ok: true, session: data };
}

export function validateHandCalibrationRecord(
  record: CalibrationRecord<HandCalibrationSession>
): { ok: true; session: HandCalibrationSession } | { ok: false; reason: string } {
  if (record.schema_version !== HAND_CALIBRATION_SCHEMA_VERSION) {
    return {
      ok: false,
      reason: `Unsupported hand calibration schema version (${record.schema_version}).`,
    };
  }

  const data = record.calibration_data;
  if (!data || typeof data !== 'object' || typeof data.gestures !== 'object') {
    return {
      ok: false,
      reason: 'Saved hand calibration data is malformed.',
    };
  }

  return { ok: true, session: data };
}
