import { App, Plugin, PluginSettingTab, Setting } from 'obsidian'
import { templaterStatus, hostSupport, pickLocale } from '../provider/hostSupport'
import { agentSkillNames } from '../provider/agentSkills'
import { getLanguage } from 'obsidian'

type Text = { ko: string; en: string }
const T = {
  host: { ko: 'Verbex 지원', en: 'Verbex support' } as Text,
  hostYes: { ko: '예: Verbex가 host-capabilities-v1을 알립니다.', en: 'Yes: Verbex advertises host-capabilities-v1.' } as Text,
  hostNo: {
    ko: '아니요: Verbex가 없거나 업데이트가 필요합니다. 이 상태에서는 Skill이 제공되지 않습니다.',
    en: 'No: Verbex is missing or needs an update. No Skills are offered in this state.',
  } as Text,
  templater: { ko: 'Templater', en: 'Templater' } as Text,
  tpOff: {
    ko: '꺼짐: Verbex는 Templater가 켜져 있을 때만 이 안내를 사용합니다. 이 플러그인은 어느 쪽이든 템플릿을 실행하지 않습니다.',
    en: 'Not enabled: Verbex uses the guide only while Templater is enabled. This plugin never runs templates either way.',
  } as Text,
  tpOn: { ko: '켜짐', en: 'Enabled' } as Text,
  skills: { ko: 'Verbex에 제공하는 Skill', en: 'Skills offered to Verbex' } as Text,
  guideOnly: {
    ko: '이 플러그인은 Verbex에 Templater 사용 안내(Skill)만 제공합니다. 도구가 없고, 템플릿·tp.* 구문·사용자 스크립트를 실행하지 않으며 Templater 설정도 읽지 않습니다.',
    en: 'This plugin only gives Verbex a guide (a Skill) to Templater. It has no tools, never runs templates, tp.* syntax or user scripts, and does not read Templater settings.',
  } as Text,
}

export class BridgeSettingTab extends PluginSettingTab {
  constructor(app: App, plugin: Plugin) {
    super(app, plugin)
  }

  override display(): void {
    const { containerEl } = this
    containerEl.empty()
    let locale: 'ko' | 'en' = 'en'
    try {
      locale = pickLocale(getLanguage())
    } catch {
      /* default */
    }
    const t = (text: Text) => text[locale]
    containerEl.createEl('p', { text: t(T.guideOnly) })
    new Setting(containerEl).setName(t(T.host)).setDesc(hostSupport(this.app) === 'supported' ? t(T.hostYes) : t(T.hostNo))
    const status = templaterStatus(this.app)
    new Setting(containerEl)
      .setName(t(T.templater))
      .setDesc(status.state === 'missing' ? t(T.tpOff) : `${t(T.tpOn)}${status.version ? ` ${status.version}` : ''}`)
    new Setting(containerEl).setName(t(T.skills)).setDesc(agentSkillNames(locale).join(', ') || '-')
  }
}
