import type { Command, CommandModule } from '../../../shared/types/command.types'

type CommandHandler = (command: Command) => void | Promise<void>
type DispatchResult = 'handled' | 'inactive' | 'unavailable' | 'busy' | 'duplicate'

const DUPLICATE_WINDOW_MS = 350

export class InteractionEngine {
  private activeModule: CommandModule | null = null
  private handlers = new Map<CommandModule, CommandHandler>()
  private isProcessing = false
  private lastHandled: { command: Command; startedAt: number } | null = null

  setActiveModule(module: CommandModule | null): void {
    this.activeModule = module
  }

  registerHandler(module: CommandModule, handler: CommandHandler): () => void {
  this.handlers.set(module, handler)

  return () => {
    if (this.handlers.get(module) === handler) {
      this.handlers.delete(module)
    }
  }
}


  async dispatch(command: Command): Promise<DispatchResult> {
    if (command.module !== this.activeModule) return 'inactive'
    if (this.isProcessing) return 'busy'

    const handler = this.handlers.get(command.module)
    if (!handler) return 'unavailable'

    const startedAt = performance.now()
    const previous = this.lastHandled

    if (
      previous?.command.module === command.module &&
      previous.command.action === command.action &&
      (command.module !== 'media' || previous.command.module !== 'media' ||
        previous.command.seconds === command.seconds) &&
      startedAt - previous.startedAt < DUPLICATE_WINDOW_MS
    ) {
      return 'duplicate'
    }

    this.isProcessing = true

    try {
      await handler(command)
      this.lastHandled = { command, startedAt }
      return 'handled'
    } finally {
      this.isProcessing = false
    }
  }
}

export const interactionEngine = new InteractionEngine()