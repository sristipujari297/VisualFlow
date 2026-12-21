import type { Command, CommandModule } from '../../../shared/types/command.types'

type CommandHandler = (command: Command) => void | string | Promise<void | string>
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
      if (this.handlers.get(module) !== handler) return
      this.handlers.delete(module)
      if (this.activeModule === module) this.activeModule = null
      if (this.lastHandled?.command.module === module) this.lastHandled = null
    }
  }


  async dispatch(command: Command, feedback?: (message: string) => void): Promise<DispatchResult> {
    if (command.module !== this.activeModule) return 'inactive'
    if (this.isProcessing) return 'busy'

    const handler = this.handlers.get(command.module)
    if (!handler) return 'unavailable'

    const startedAt = performance.now()
    const previous = this.lastHandled

    if (
      previous?.command.module === command.module &&
      previous.command.action === command.action &&
      (!('seconds' in command || 'seconds' in previous.command) ||
        ('seconds' in command && 'seconds' in previous.command && command.seconds === previous.command.seconds)) &&
      (!('target' in command || 'target' in previous.command) ||
        ('target' in command && 'target' in previous.command && command.target === previous.command.target)) &&
      startedAt - previous.startedAt < DUPLICATE_WINDOW_MS
    ) {
      return 'duplicate'
    }

    this.isProcessing = true

    try {
      const message = await handler(command)
      if (this.handlers.get(command.module) !== handler || this.activeModule !== command.module) return 'inactive'
      if (message) feedback?.(message)
      this.lastHandled = { command, startedAt }
      return 'handled'
    } finally {
      this.isProcessing = false
    }
  }
}

export const interactionEngine = new InteractionEngine()