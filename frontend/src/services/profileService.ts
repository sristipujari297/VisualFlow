import { supabase } from './supabase';

export interface UserProfile {
    id: string;
    full_name: string | null;
    email: string | null;
    avatar_url: string | null;
    head_tracking_enabled: boolean;
    hand_tracking_enabled: boolean;
    voice_control_enabled: boolean;
    calibration_completed: boolean;
    created_at: string;
    updated_at: string;
}

export async function getUserProfile(
    userId: string
): Promise<UserProfile> {

    const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .single();

    if (error) {
        throw error;
    }

    return data;
}

export interface UserPreferences {
    head_tracking_enabled: boolean;
    hand_tracking_enabled: boolean;
    voice_control_enabled: boolean;
}

export async function updateUserPreferences(
    userId: string,
    preferences: UserPreferences,
    calibrationCompleted?: boolean
): Promise<UserProfile> {
    const payload: Partial<UserProfile> = {
        head_tracking_enabled: preferences.head_tracking_enabled,
        hand_tracking_enabled: preferences.hand_tracking_enabled,
        voice_control_enabled: preferences.voice_control_enabled,
        updated_at: new Date().toISOString(),
    };

    if (typeof calibrationCompleted === 'boolean') {
        payload.calibration_completed = calibrationCompleted;
    }

    const { data, error } = await supabase
        .from('profiles')
        .update(payload)
        .eq('id', userId)
        .select('*')
        .single();

    if (error) {
        throw error;
    }

    return data;
}

export async function markCalibrationCompleted(
    userId: string,
    completed = true
): Promise<UserProfile> {
    const { data, error } = await supabase
        .from('profiles')
        .update({
            calibration_completed: completed,
            updated_at: new Date().toISOString(),
        })
        .eq('id', userId)
        .select('*')
        .single();

    if (error) {
        throw error;
    }

    return data;
}