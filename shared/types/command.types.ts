/** Actions shared by voice, gesture, and manual controls. */
const viewerActions = ['go_to', 'first', 'last', 'position', 'count', 'zoom_in', 'zoom_out',
  'scroll_up', 'scroll_down', 'enter_fullscreen', 'exit_fullscreen'] as const

export const COMMAND_ACTIONS = {
  pdf: ['next_page', 'previous_page', ...viewerActions],
  ppt: ['next_slide', 'previous_slide', ...viewerActions],
  web: ['scroll_up', 'scroll_down', 'scroll_left', 'scroll_right', 'scroll_top', 'scroll_bottom',
    'go_back', 'go_forward', 'reload', 'new_tab', 'next_tab', 'previous_tab', 'switch_tab', 'select_tab',
    'first_tab', 'last_tab', 'close_tab', 'confirm_close', 'cancel_close', 'reopen_tab',
    'play', 'pause', 'mute', 'unmute', 'volume_up', 'volume_down', 'seek_forward', 'seek_backward',
    'speed_up', 'speed_down', 'normal_speed'],
  media: ['seek_forward', 'seek_backward', 'play', 'pause', 'mute', 'unmute',
    'volume_up', 'volume_down', 'speed_up', 'speed_down', 'normal_speed',
    'enter_fullscreen', 'exit_fullscreen', 'restart', 'stop'],
} as const

export type CommandModule = keyof typeof COMMAND_ACTIONS
export type CommandSource = 'voice' | 'head' | 'hand' | 'manual'

/** Default seek distance for both media seek actions. */
export const MEDIA_SEEK_SECONDS = 5

/**
 * A command sent by an input to the interaction engine.
 * Each module can receive only the actions listed for that module.
 */
export type Command = {
  [Module in CommandModule]: {
    module: Module
    action: (typeof COMMAND_ACTIONS)[Module][number]
    source: CommandSource
  } & (Module extends 'media' ? { seconds?: number } :
    Module extends 'web' ? { target?: number; seconds?: number } :
    Module extends 'pdf' | 'ppt' ? { target?: number } : {})
}[CommandModule]

export type WebCommand = Extract<Command, { module: 'web' }>
export type DocumentCommand = Extract<Command, { module: 'pdf' | 'ppt' }>
export type MediaCommand = Extract<Command, { module: 'media' }>
