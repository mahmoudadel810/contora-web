import type { AuditEntry } from '../../core/models';

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value : null;
}

function number(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function strings(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

function fileName(value: unknown): string | null {
  return value && typeof value === 'object' ? text((value as { name?: unknown }).name) : null;
}

const REASONS: Record<string, string> = {
  credentials: 'Wrong email or password',
  inactive: 'Account not active',
};

function sessionsEnded(scope: string | null, count: number | null): string {
  const n = count ?? 0;
  const sessions = `${n} ${n === 1 ? 'session' : 'sessions'}`;
  switch (scope) {
    case 'one':
      return 'One session';
    case 'others':
      return count === null ? 'Other sessions' : `Other sessions (${n})`;
    case 'all':
      return count === null ? 'All sessions' : `All sessions (${n})`;
    default:
      return count === null ? '' : sessions;
  }
}

const LEVELS: Record<string, string> = { view: 'View', edit: 'Edit' };

function level(value: unknown): string | null {
  const name = text(value);
  return name !== null && Object.hasOwn(LEVELS, name) ? LEVELS[name] : null;
}

function join(parts: (string | null)[]): string {
  return parts.filter((part): part is string => !!part).join(' · ');
}

export function auditSummary(entry: AuditEntry): string {
  const c = entry.context ?? {};
  switch (entry.action) {
    case 'RECORD_CREATED':
      return join([text(c['contentType']), fileName(c['file'])]);
    case 'RECORD_UPDATED': {
      const previous = text(c['previousName']);
      return previous ? `Renamed from "${previous}"` : '';
    }
    case 'RECORD_TAGS_CHANGED':
      return join([
        ...strings(c['added']).map((tag) => `+${tag}`),
        ...strings(c['removed']).map((tag) => `−${tag}`),
      ]);
    case 'VERSION_CREATED': {
      const version = number(c['version']);
      return join([
        version === null ? null : `v${version}`,
        fileName(c['newFile']),
        text(c['comment']),
      ]);
    }
    case 'VERSION_RESTORED': {
      const from = number(c['restoredFrom']);
      const to = number(c['newVersion']);
      return from === null ? '' : `v${from} restored${to === null ? '' : ` as v${to}`}`;
    }
    case 'RECORD_CHECKED_IN':
    case 'RECORD_FORCE_RELEASED': {
      const holder = text(c['heldBy']);
      return holder ? `Held by ${holder}` : '';
    }
    case 'COMMENT_ADDED': {
      const excerpt = text(c['excerpt']);
      return excerpt ? `"${excerpt}"` : '';
    }
    case 'RELATION_ADDED':
    case 'RELATION_REMOVED':
      return join([text(c['label']), text(c['otherName'])]);
    case 'SIGN_IN_FAILED': {
      const reason = String(c['reason']);
      return Object.hasOwn(REASONS, reason) ? REASONS[reason] : '';
    }
    case 'ACCESS_DENIED': {
      const needed = level(c['attemptedAccess']);
      if (needed) {
        const had = level(c['level']);
        return join([`Needs ${needed}`, had ? `Has ${had}` : 'No access']);
      }
      const attempted = text(c['attemptedAction']);
      return attempted ? `Tried ${attempted}` : '';
    }
    case 'ACCESS_GRANTED': {
      const now = level(c['level']);
      if (!now) return '';
      const before = level(c['previousLevel']);
      return join([text(c['userEmail']), before && before !== now ? `${before} → ${now}` : now]);
    }
    case 'ACCESS_REVOKED': {
      const was = level(c['level']);
      const held = number(c['heldCheckouts']) ?? 0;
      return join([
        text(c['userEmail']),
        was ? `Was ${was}` : null,
        held > 0 ? `${held} ${held === 1 ? 'check-out' : 'check-outs'} still held` : null,
      ]);
    }
    case 'MEMBER_ROLE_CHANGED': {
      const from = text(c['from']);
      const to = text(c['to']);
      return from && to ? `${from} → ${to}` : '';
    }
    case 'MEMBER_SUSPENDED':
    case 'MEMBER_REACTIVATED': {
      const role = text(c['role']);
      return role ? `As ${role}` : '';
    }
    case 'INVITATION_ACCEPTED': {
      const role = text(c['role']);
      return join([role ? `As ${role}` : null, c['rejoined'] === true ? 'Rejoined' : null]);
    }
    case 'SESSION_REVOKED':
      return sessionsEnded(text(c['scope']), number(c['count']));
    default:
      return '';
  }
}
