/** Actions shared by voice, gesture, and manual controls. */
export const COMMAND_ACTIONS = {
  pdf: ['next_page', 'previous_page'],
  ppt: ['next_slide', 'previous_slide'],
  web: ['scroll_up', 'scroll_down', 'go_back', 'go_forward'],
  media: ['seek_forward', 'seek_backward', 'play', 'pause', 'mute', 'unmute'],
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
  }
}[CommandModule]
