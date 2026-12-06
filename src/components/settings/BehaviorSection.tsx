import { dbCall, useData, useSettings, useUi } from '../../store';
import { useT } from '../../i18nReact';
import { Icon } from '../Icons';
import { Switch } from '../Ui';
import { ToolCategoryPicker } from '../ToolCategoryPicker';
import {
  defaultToolCategories, parseChatToolCategories, toolCategorySummary,
  type ToolCategoryId, type ToolDesk
} from '../../lib/toolCategories';

/**
 * Settings → Chat Behavior.
 *
 * Grouped by the decision a writer actually makes: how the voice sounds, how
 * much room the model gets to think, how the composer behaves, and which
 * search provider can reach the web. Advanced sampling stays behind the mode
 * switch, so Simple remains calm without hiding a daily control.
 */
export function BehaviorSection({ mode }: { mode?: 'simple' | 'advanced' }) {
  const t = useT();
  const ui = useUi();
  const settings = useSettings();
  const mcpOn = useData((s) => s.mcpServers.filter((m) => Number(m.enabled) === 1).length);
  const activeChat = useData((s) => s.chats.find((c) => c.id === s.activeChatId) || null);
  const activeDesk: ToolDesk = activeChat?.workspace === 'agent' ? 'agent' : 'chat';
  const activeOverride = activeChat
    ? parseChatToolCategories((activeChat as any).tool_categories, activeDesk)
    : null;
  const activeSummary = activeOverride ? toolCategorySummary(activeDesk, activeOverride) : null;
  const advanced = (mode ?? settings.settingsMode) === 'advanced';
  const chatSummary = toolCategorySummary('chat', settings.chatToolCategories);
  const agentSummary = toolCategorySummary('agent', settings.agentToolCategories);
  const toggleCategory = (key: 'chatToolCategories' | 'agentToolCategories', id: ToolCategoryId) => {
    const current = settings[key];
    settings.set(key, current.includes(id) ? current.filter((x) => x !== id) : [...current, id]);
  };
  const resetCategories = (key: 'chatToolCategories' | 'agentToolCategories') => {
    const desk = key === 'chatToolCategories' ? 'chat' : 'agent';
    settings.set(key, defaultToolCategories(desk));
    ui.toast(t(desk === 'chat' ? 'behavior.chatCategoriesReset' : 'behavior.agentCategoriesReset'), 'ok');
  };
  const resetActiveChatCategories = () => {
    if (!activeChat) return;
    useData.setState((s) => ({
      chats: s.chats.map((c) => c.id === activeChat.id ? { ...c, tool_categories: null } : c)
    }));
    void dbCall('updateChat', { id: activeChat.id, tool_categories: null });
    ui.toast(t('behavior.activeChatCategoriesReset'), 'ok');
  };

  return (
    <div className="behavior-settings">
      <h1 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Icon name="brain" size={18} /> {t('settings.behavior')}
      </h1>
      <div className="subtitle">{t('behavior.sub')}</div>

      <div className="card behavior-card" id="set-author-name">
        <div className="settings-card-head">
          <div>
            <h3>{t('behavior.section.voice')}</h3>
            <div className="hint">{t('behavior.section.voiceHint')}</div>
          </div>
          <span className="settings-card-icon"><Icon name="quill" size={15} /></span>
        </div>

        <div className="field">
          <label>{t('behavior.authorName')}</label>
          <input
            value={settings.authorName}
            onChange={(e) => settings.set('authorName', e.target.value)}
            placeholder={t('behavior.authorPh')}
          />
          <div className="hint">{t('behavior.authorHint')}</div>
        </div>

        <div className="field" id="set-temperature">
          <div className="setting-label-row">
            <label>{t('behavior.temperature')}</label>
            <span className="setting-value">{settings.temperature.toFixed(2)}</span>
          </div>
          <input
            type="range" min={0} max={2} step={0.05}
            value={settings.temperature}
            onChange={(e) => settings.set('temperature', Number(e.target.value))}
          />
          <div className="range-scale"><span>0 · {t('behavior.temperatureExact')}</span><span>{t('behavior.temperatureWild')} · 2</span></div>
        </div>

        <div className="grid-2">
          <div className="field" id="set-max-tokens">
            <label>{t('behavior.maxTokens')}</label>
            <input
              type="number" min={0} max={200000}
              value={settings.maxTokens}
              onChange={(e) => settings.set('maxTokens', Math.max(0, Number(e.target.value) || 0))}
            />
            <div className="hint">{t('behavior.maxTokensHint')}</div>
          </div>
          {advanced && (
            <div className="field" id="set-top-p">
              <div className="setting-label-row">
                <label>{t('behavior.topP')}</label>
                <span className="setting-value">{settings.topP.toFixed(2)}</span>
              </div>
              <input
                type="number" step={0.05} min={0} max={1}
                value={settings.topP}
                onChange={(e) => settings.set('topP', Math.min(1, Math.max(0, Number(e.target.value) || 1)))}
              />
              <div className="hint">{t('behavior.topPHint')}</div>
            </div>
          )}
        </div>

        <div className="field" id="set-default-system">
          <label>{t('behavior.system')}</label>
          <textarea
            rows={4}
            value={settings.defaultSystem}
            onChange={(e) => settings.set('defaultSystem', e.target.value)}
            placeholder={t('behavior.systemPh')}
          />
        </div>
      </div>

      <div className="card behavior-card">
        <div className="settings-card-head">
          <div>
            <h3>{t('behavior.section.reasoning')}</h3>
            <div className="hint">{t('behavior.section.reasoningHint')}</div>
          </div>
          <span className="settings-card-icon"><Icon name="brain" size={15} /></span>
        </div>

        <div className="setting-toggle-row" id="set-thinking-enabled">
          <div className="st-copy">
            <b>{t('behavior.thinking')}</b>
            <span>{t('behavior.thinkingHint')}</span>
          </div>
          <Switch
            checked={settings.thinkingEnabled}
            onChange={(v) => settings.set('thinkingEnabled', v)}
            label={t('behavior.thinking')}
          />
        </div>

        {advanced && (
          <div className="field" id="set-thinking-budget">
            <label>{t('behavior.thinkingBudget')}</label>
            <input
              type="number" min={1024} max={100000} step={256}
              value={settings.thinkingBudget}
              onChange={(e) => settings.set('thinkingBudget', Math.min(100000, Math.max(1024, Number(e.target.value) || 4096)))}
            />
            <div className="hint">{t('behavior.thinkingBudgetHint')}</div>
          </div>
        )}

        <div className="grid-2">
          <div className="field" id="set-thinking-display">
            <label>{t('think.displayLabel')}</label>
            <select
              value={settings.thinkingDisplay}
              onChange={(e) => settings.set('thinkingDisplay', e.target.value as any)}
            >
              <option value="auto">{t('think.display.auto')}</option>
              <option value="expanded">{t('think.display.expanded')}</option>
              <option value="collapsed">{t('think.display.collapsed')}</option>
            </select>
          </div>
          <div className="field" id="set-thinking-ui">
            <label>{t('think.uiLabel')}</label>
            <select
              value={settings.thinkingUi}
              onChange={(e) => settings.set('thinkingUi', e.target.value as any)}
            >
              <option value="auto">{t('think.ui.auto')}</option>
              <option value="always">{t('think.ui.always')}</option>
            </select>
            <div className="hint">{t('think.uiHint')}</div>
          </div>
        </div>

        <div className="setting-toggle-row">
          <div className="st-copy">
            <b>{t('behavior.memory')}</b>
            <span>{t('behavior.memoryHint')}</span>
          </div>
          <Switch
            checked={settings.memoryEnabled}
            onChange={(v) => settings.set('memoryEnabled', v)}
            label={t('behavior.memory')}
          />
        </div>
      </div>

      <div className="card behavior-card" id="set-tool-calling">
        <div className="settings-card-head">
          <div>
            <h3>{t('behavior.section.tools')}</h3>
            <div className="hint">{t('behavior.section.toolsHint')}</div>
          </div>
          <span className="settings-card-icon"><Icon name="tools" size={15} /></span>
        </div>
        <div className="setting-toggle-row" id="set-chat-tool-calling">
          <div className="st-copy">
            <b>{t('behavior.chatTools')}</b>
            <span>{t('behavior.chatToolsHint')}</span>
          </div>
          <Switch
            checked={settings.chatToolsEnabled}
            onChange={(v) => settings.set('chatToolsEnabled', v)}
            label={t('behavior.chatTools')}
          />
        </div>
        <div className="setting-toggle-row" id="set-agent-tool-calling">
          <div className="st-copy">
            <b>{t('behavior.agentTools')}</b>
            <span>{t('behavior.agentToolsHint')}</span>
          </div>
          <Switch
            checked={settings.agentToolsEnabled}
            onChange={(v) => settings.set('agentToolsEnabled', v)}
            label={t('behavior.agentTools')}
          />
        </div>
        <div className="field" id="set-chat-tool-categories">
          <div className="settings-cat-head">
            <label>{t('behavior.chatCategories')}</label>
            <div className="settings-cat-meta">
              <span className="settings-cat-count">
                {t('behavior.categoriesSummary')
                  .replace('{on}', String(chatSummary.on))
                  .replace('{total}', String(chatSummary.total))}
              </span>
              <button type="button" className="small ghost settings-cat-reset"
                onClick={() => resetCategories('chatToolCategories')}>
                <Icon name="refresh" size={12} /> {t('toolMenu.resetDefaults')}
              </button>
            </div>
          </div>
          <div className="hint" style={{ marginBottom: 7 }}>{t('behavior.chatCategoriesHint')}</div>
          <ToolCategoryPicker
            desk="chat"
            selected={settings.chatToolCategories}
            onToggle={(id) => toggleCategory('chatToolCategories', id)}
            mcpCount={mcpOn}
            className="settings-tool-cats"
            ariaLabel={t('behavior.chatCategories')}
          />
        </div>
        <div className="field" id="set-agent-tool-categories">
          <div className="settings-cat-head">
            <label>{t('behavior.agentCategories')}</label>
            <div className="settings-cat-meta">
              <span className="settings-cat-count">
                {t('behavior.categoriesSummary')
                  .replace('{on}', String(agentSummary.on))
                  .replace('{total}', String(agentSummary.total))}
              </span>
              <button type="button" className="small ghost settings-cat-reset"
                onClick={() => resetCategories('agentToolCategories')}>
                <Icon name="refresh" size={12} /> {t('toolMenu.resetDefaults')}
              </button>
            </div>
          </div>
          <div className="hint" style={{ marginBottom: 7 }}>{t('behavior.agentCategoriesHint')}</div>
          <ToolCategoryPicker
            desk="agent"
            selected={settings.agentToolCategories}
            onToggle={(id) => toggleCategory('agentToolCategories', id)}
            mcpCount={mcpOn}
            className="settings-tool-cats"
            ariaLabel={t('behavior.agentCategories')}
          />
        </div>
        <div className="hint" style={{ marginTop: 10 }}>{t('behavior.toolsCategoriesHint')}</div>
        {activeChat && (
          <div className="settings-active-cat" id="set-active-chat-categories">
            <div className="settings-active-copy">
              <b>{t('behavior.activeChatCategories').replace('{title}', activeChat.title)}</b>
              <span>
                {activeOverride && activeSummary
                  ? t('behavior.activeChatOverride')
                    .replace('{on}', String(activeSummary.on))
                    .replace('{total}', String(activeSummary.total))
                  : t('behavior.activeChatInherits')}
              </span>
            </div>
            {activeOverride && (
              <button type="button" className="small ghost settings-active-reset"
                onClick={resetActiveChatCategories}>
                <Icon name="refresh" size={12} /> {t('behavior.activeChatReset')}
              </button>
            )}
          </div>
        )}
      </div>

      <div className="card behavior-card">
        <div className="settings-card-head">
          <div>
            <h3>{t('behavior.section.composer')}</h3>
            <div className="hint">{t('behavior.section.composerHint')}</div>
          </div>
          <span className="settings-card-icon"><Icon name="chat" size={15} /></span>
        </div>
        <div className="setting-toggle-row" id="set-send-on-enter">
          <div className="st-copy">
            <b>{t('behavior.sendOnEnter')}</b>
            <span>{t('behavior.sendOnEnterHint')}</span>
          </div>
          <Switch
            checked={settings.sendOnEnter}
            onChange={(v) => settings.set('sendOnEnter', v)}
            label={t('behavior.sendOnEnter')}
          />
        </div>
        <div className="setting-toggle-row" id="set-show-token-chips">
          <div className="st-copy">
            <b>{t('behavior.showTokenChips')}</b>
            <span>{t('behavior.showTokenChipsHint')}</span>
          </div>
          <Switch
            checked={settings.showTokenChips}
            onChange={(v) => settings.set('showTokenChips', v)}
            label={t('behavior.showTokenChips')}
          />
        </div>
      </div>

      {/* Web tools: the agent can read a page without any key; search needs one. */}
      <div className="card behavior-card" id="set-web-research">
        <div className="settings-card-head">
          <div>
            <h3>{t('behavior.section.web')}</h3>
            <div className="hint">{t('behavior.section.webHint')}</div>
          </div>
          <span className="settings-card-icon"><Icon name="globe" size={15} /></span>
        </div>
        <div className="grid-2">
          <div className="field" id="set-web-search-provider">
            <label>{t('web.provider')}</label>
            <select
              value={settings.webSearchProvider}
              onChange={(e) => settings.set('webSearchProvider', e.target.value as any)}
            >
              <option value="exa">Exa</option>
              <option value="serper">Serper (Google)</option>
              <option value="brave">Brave Search</option>
            </select>
          </div>
          <div className="field" id="set-web-search-results">
            <label>{t('web.results')}</label>
            <input
              type="number" min={1} max={10}
              value={settings.webSearchResults}
              onChange={(e) => settings.set('webSearchResults', Math.min(10, Math.max(1, Number(e.target.value) || 5)))}
            />
          </div>
        </div>
        <div className="field" id="set-web-search-key">
          <label>{t('web.key')}</label>
          <input
            type="password"
            value={settings.webSearchApiKey}
            placeholder={t('web.keyPh')}
            onChange={(e) => settings.set('webSearchApiKey', e.target.value)}
          />
          {settings.webSearchHasKey && !settings.webSearchApiKey && (
            <div className="hint">{t('web.keyStored')}</div>
          )}
          <div className="hint">{t('web.hint')}</div>
        </div>
      </div>
    </div>
  );
}
