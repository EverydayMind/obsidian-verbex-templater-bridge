import { Notice, Plugin, TFile, TFolder, getLanguage, moment } from 'obsidian'
import { createBridgeRuntime, type BridgeRuntime } from './provider/provider'
import { hostSupport, pickLocale, pluginEnabled, supportsContract, verbexNeedsUpdate } from './provider/hostSupport'
import type { MomentFactory } from './templater/values'
import { AGENT_CAPABILITY_PROVIDER, PROVIDERS_CHANGED_EVENT } from './provider/protocol'
import { BridgeSettingTab } from './settings/settingTab'

const NEEDS_NEWER_VERBEX = {
  en: 'Verbex Templater Bridge needs a newer Verbex.',
  ko: 'Verbex Templater Bridge가 동작하려면 Verbex를 업데이트해야 합니다.',
}

export function obsidianLocale(): 'ko' | 'en' {
  try {
    return pickLocale(getLanguage())
  } catch {
    return 'en'
  }
}

export default class VerbexTemplaterBridge extends Plugin {
  private runtime?: BridgeRuntime
  private lastSupported = false
  private noticeShown = false
  private noticeTimer?: number

  override async onload(): Promise<void> {
    const app = this.app
    this.runtime = createBridgeRuntime({
      hostSupported: () => hostSupport(app) === 'supported',
      savedNoteHintSupported: () => supportsContract(app, 'saved-note-hint-v1'),
      templaterEnabled: () => pluginEnabled(app, 'templater-obsidian'),
      locale: obsidianLocale,
      tools: {
        app,
        files: () => app.vault.getAllLoadedFiles().filter(f => f instanceof TFile || f instanceof TFolder).map(f => ({ path: f.path, folder: f instanceof TFolder })),
        read: async path => {
          const file = app.vault.getAbstractFileByPath(path)
          if (!(file instanceof TFile)) throw new Error('File disappeared')
          return app.vault.cachedRead(file)
        },
        // Templates run as functions of this window, so a name they may use without declaring it is one the window has.
        isGlobal: (name) => name in window,
        resolve: (link, path) => !!app.metadataCache.getFirstLinkpathDest(link, path),
        moment: moment as unknown as MomentFactory,
      },
    }, this.manifest.version)
    // A plain data property on the plugin instance: the host reads it without running plugin code.
    Object.defineProperty(this, AGENT_CAPABILITY_PROVIDER, {
      value: this.runtime.provider,
      configurable: true,
      enumerable: false,
      writable: false,
    })
    this.addSettingTab(new BridgeSettingTab(app, this))
    this.lastSupported = this.runtime.syncHostMembers()
    // Verbex may load after this plugin and announce itself later: stay in step with its scans.
    this.registerEvent(
      (app.workspace as unknown as { on(name: string, callback: () => void): ReturnType<typeof app.workspace.on> }).on(
        PROVIDERS_CHANGED_EVENT,
        () => this.syncHost(false),
      ),
    )
    app.workspace.onLayoutReady(() => {
      this.syncHost(true)
      // Wait a moment so a Verbex that is still starting is not mistaken for an old one.
      this.noticeTimer = window.setTimeout(() => this.maybeNotice(), 3000)
    })
  }

  private syncHost(forceEvent: boolean): void {
    const supported = this.runtime?.syncHostMembers() ?? false
    if (supported !== this.lastSupported || forceEvent) {
      this.lastSupported = supported
      this.app.workspace.trigger(PROVIDERS_CHANGED_EVENT)
    }
  }

  private maybeNotice(): void {
    this.noticeTimer = undefined
    if (this.noticeShown || !verbexNeedsUpdate(this.app)) return
    this.noticeShown = true
    new Notice(NEEDS_NEWER_VERBEX[obsidianLocale()])
  }

  override onunload(): void {
    if (this.noticeTimer !== undefined) window.clearTimeout(this.noticeTimer)
    this.runtime?.dispose()
    this.runtime = undefined
    Reflect.deleteProperty(this, AGENT_CAPABILITY_PROVIDER)
    this.app.workspace.trigger(PROVIDERS_CHANGED_EVENT)
  }
}
