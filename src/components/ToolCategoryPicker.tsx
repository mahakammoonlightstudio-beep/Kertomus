import { Icon } from './Icons';
import { useT } from '../i18nReact';
import {
  toolCategoriesForDesk, type ToolCategoryId, type ToolDesk
} from '../lib/toolCategories';

/**
 * Shared category control for Settings defaults and the per-chat composer
 * menu. One component keeps labels, MCP counts and pressed states identical.
 */
export function ToolCategoryPicker({
  desk, selected, onToggle, mcpCount = 0, className = '', ariaLabel
}: {
  desk: ToolDesk;
  selected: ToolCategoryId[];
  onToggle: (id: ToolCategoryId) => void;
  mcpCount?: number;
  className?: string;
  ariaLabel?: string;
}) {
  const t = useT();
  const cats = toolCategoriesForDesk(desk);
  return (
    <div className={`tool-cat-grid ${className}`.trim()} role="group" aria-label={ariaLabel || t('toolMenu.categories')}>
      {cats.map((c) => {
        const on = selected.includes(c.id);
        const label = c.id === 'mcp'
          ? t('toolMenu.mcp').replace('{n}', String(mcpCount))
          : t(c.labelKey);
        return (
          <button
            key={c.id}
            type="button"
            data-cat={c.id}
            className={`tool-cat ${on ? 'on' : ''}`}
            aria-pressed={on}
            onClick={() => onToggle(c.id)}
            title={label}
          >
            <Icon name={c.icon} size={12} />
            <span className="tc-label">{label}</span>
            {c.id === 'mcp' && mcpCount > 0 && <span className="tc-count">{mcpCount}</span>}
            <span className="tc-mark"><Icon name={on ? 'check' : 'plus'} size={11} /></span>
          </button>
        );
      })}
    </div>
  );
}
