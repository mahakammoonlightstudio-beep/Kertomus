import { Icon, IconName } from './Icons';

export interface EmptyAction {
  label: string;
  onClick: () => void;
  icon?: IconName;
  /** `primary` for the one next step; `ghost` for an alternate route. */
  variant?: 'primary' | 'ghost';
}

/**
 * One shared empty-state shape for pages that can be empty for different
 * reasons. The title says where you are, the description says why it is empty,
 * and at most two actions say what to do next — no dead ends.
 */
export function EmptyState({
  icon = 'book',
  title,
  description,
  actions = [],
  compact = false,
  className = ''
}: {
  icon?: IconName;
  title: string;
  description?: string;
  actions?: EmptyAction[];
  compact?: boolean;
  className?: string;
}) {
  return (
    <div className={`empty-panel ${compact ? 'is-compact' : ''} ${className}`.trim()}>
      <span className="empty-panel-icon" aria-hidden="true">
        <Icon name={icon} size={compact ? 18 : 23} />
      </span>
      <div className="empty-panel-title">{title}</div>
      {description && <p className="empty-panel-desc">{description}</p>}
      {actions.length > 0 && (
        <div className="empty-panel-actions">
          {actions.map((action) => (
            <button
              key={action.label}
              type="button"
              className={`${action.variant || 'primary'} ${compact ? 'small' : ''}`.trim()}
              onClick={action.onClick}
            >
              {action.icon && <Icon name={action.icon} size={compact ? 12 : 14} />}
              {action.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
