'use strict';

const OPEN_TAG = '<thalaivar_actions>';
const CLOSE_TAG = '</thalaivar_actions>';
const MAX_ACTIONS_PER_TURN = 8;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_24_RE = /^([01]?\d|2[0-3]):([0-5]\d)$/;

function clipStr(value, maxLen) {
  if (value === null || value === undefined) return '';
  return String(value).replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function clipBody(value, maxLen) {
  if (value === null || value === undefined) return '';
  return String(value).replace(/\r\n/g, '\n').trim().slice(0, maxLen);
}

function toFiniteNumber(value) {
  if (value === null || value === undefined || value === '' || typeof value === 'boolean') return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

function toIntInRange(value, min, max) {
  const num = toFiniteNumber(value);
  if (num === null) return null;
  const rounded = Math.round(num);
  if (rounded < min || rounded > max) return null;
  return rounded;
}

function toBool(value) {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const low = value.trim().toLowerCase();
    if (low === 'true' || low === '1' || low === 'yes') return true;
    if (low === 'false' || low === '0' || low === 'no') return false;
  }
  return undefined;
}

const MONTHS_MAP = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

function formatLocalIsoDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function normDate(value) {
  if (value === null) return null;
  const s = clipStr(value, 40).toLowerCase();
  if (!s) return undefined;
  if (s === 'today' || s === 'tomorrow') return s;
  if (s === 'yesterday') {
    const dt = new Date();
    dt.setDate(dt.getDate() - 1);
    return formatLocalIsoDate(dt);
  }
  if (ISO_DATE_RE.test(s)) return s;

  const relMatch = /^(?:in\s+)?\+?(\d{1,4})\s*(?:d|day|days)(?:\s+from\s+now)?$/.exec(s);
  if (relMatch) {
    const dt = new Date();
    dt.setDate(dt.getDate() + Number(relMatch[1]));
    return formatLocalIsoDate(dt);
  }

  const mdyMatch = /^([a-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s*(\d{4}))?$/.exec(s);
  const dmyMatch = /^(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]+)(?:,?\s*(\d{4}))?$/.exec(s);
  const picked = mdyMatch
    ? { mon: MONTHS_MAP[mdyMatch[1]], day: Number(mdyMatch[2]), year: mdyMatch[3] ? Number(mdyMatch[3]) : null }
    : dmyMatch
      ? { mon: MONTHS_MAP[dmyMatch[2]], day: Number(dmyMatch[1]), year: dmyMatch[3] ? Number(dmyMatch[3]) : null }
      : null;
  if (picked && picked.mon && picked.day >= 1 && picked.day <= 31) {
    const now = new Date();
    let yr = picked.year || now.getFullYear();
    let dt = new Date(yr, picked.mon - 1, picked.day);
    if (!picked.year) {
      const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      if (dt < todayMidnight) dt = new Date(yr + 1, picked.mon - 1, picked.day);
    }
    if (dt.getMonth() === picked.mon - 1 && dt.getDate() === picked.day) {
      return formatLocalIsoDate(dt);
    }
  }
  return undefined;
}

function normTime(value) {
  if (value === null) return null;
  const s = clipStr(value, 24).toLowerCase().replace(/\./g, '');
  if (!s) return undefined;
  const m24 = TIME_24_RE.exec(s);
  if (m24) return `${String(Number(m24[1])).padStart(2, '0')}:${m24[2]}`;
  const m12 = /^(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*(am|pm)$/.exec(s);
  if (!m12) return undefined;
  let hh = Number(m12[1]);
  const mm = m12[2] || '00';
  if (m12[3] === 'pm' && hh < 12) hh += 12;
  if (m12[3] === 'am' && hh === 12) hh = 0;
  return `${String(hh).padStart(2, '0')}:${mm}`;
}

function normPomMode(value) {
  const s = clipStr(value, 24).toLowerCase().replace(/[\s-]+/g, '_');
  if (!s) return undefined;
  if (s === 'focus' || s === 'work' || s === 'study') return 'focus';
  if (s === 'break' || s === 'short_break' || s === 'short') return 'break';
  if (s === 'long_break' || s === 'longbreak' || s === 'long') return 'long_break';
  return undefined;
}

function normDomain(value) {
  let raw = clipStr(value, 160).toLowerCase();
  if (!raw) return '';
  raw = raw.replace(/^https?:\/\//, '').replace(/^www\./, '').split(/[/?#]/)[0];
  if (!raw || raw.length > 120 || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(raw)) return '';
  return raw;
}

function normListItems(rawItems, maxItems = 30) {
  if (!Array.isArray(rawItems)) return [];
  const out = [];
  for (const item of rawItems.slice(0, maxItems)) {
    if (typeof item === 'string') {
      const text = clipStr(item, 160);
      if (text) out.push({ text, indent: 0, done: false });
    } else if (item && typeof item === 'object') {
      const text = clipStr(item.text ?? item.title ?? item.label, 160);
      if (!text) continue;
      out.push({
        text,
        indent: Number(item.indent) > 0 ? 1 : 0,
        done: Boolean(item.done),
      });
    }
  }
  return out;
}

const VALID_TABS = new Set([
  'dash', 'tasks', 'habits', 'pomo', 'notes', 'block', 'money',
  'upsc', 'ai', 'road', 'sched', 'body', 'draw', 'period', 'wall',
]);

const TAB_ALIASES = {
  home: 'dash',
  dashboard: 'dash',
  pomodoro: 'pomo',
  focus: 'pomo',
  timer: 'pomo',
  savings: 'money',
  finance: 'money',
  budget: 'money',
  courses: 'ai',
  books: 'upsc',
  roadmap: 'road',
  timetable: 'sched',
  schedule: 'sched',
  calendar: 'habits',
  blocker: 'block',
  block_sites: 'block',
  drawing: 'draw',
  habit: 'habits',
  task: 'tasks',
};

const VALID_THEMES = new Set(['dark', 'light', 'pink', 'journal']);
const VALID_COURSE_STATUS = new Set(['pending', 'active', 'done']);
const VALID_PROJ_STATUS = {
  planned: 'Planned',
  in_progress: 'In Progress',
  'in progress': 'In Progress',
  active: 'In Progress',
  completed: 'Completed',
  done: 'Completed',
  on_hold: 'On Hold',
  'on hold': 'On Hold',
};
const VALID_PROJ_DIFF = {
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
};
const VALID_SCHED_DAYS = new Set(['mwf', 'tth', 'sat', 'sun']);
const VALID_SCHED_TAGS = new Set(['', 'ai', 'upsc', 'body', 'habit', 'college']);
const VALID_NOTE_STYLES = new Set(['none', 'check', 'bullet', 'number']);
const VALID_GOAL_SHAPES = new Set(['circle', 'bucket']);
const VALID_NAV_POS = new Set(['top', 'bottom', 'left', 'right']);
const VALID_JOURNAL_PAPERS = new Set(['plain', 'dots', 'grid', 'lines', 'quote1', 'quote2']);
const VALID_MODALS = new Set([
  'customize', 'colors', 'wallpaper', 'scorecard', 'streak',
  'recap', 'profile', 'account', 'plan', 'habits', 'hub', 'pomodoro_subjects',
]);

const ACTION_SPECS = {
  start_pomodoro: {
    requiresConfirmation: false,
    normalize(p) {
      const out = {};
      const minutes = toIntInRange(p.minutes ?? p.focusMinutes, 1, 180);
      if (minutes !== null) out.minutes = minutes;
      const mode = normPomMode(p.mode);
      if (mode) out.mode = mode;
      const subject = clipStr(p.subject ?? p.sub, 40);
      if (subject) out.subject = subject;
      const totalSessions = toIntInRange(p.totalSessions ?? p.sessions, 1, 12);
      if (totalSessions !== null) out.totalSessions = totalSessions;
      const resumeExisting = toBool(p.resumeExisting);
      if (resumeExisting !== undefined) out.resumeExisting = resumeExisting;
      return out;
    },
    describe(p) {
      const modeLabel = p.mode === 'long_break' ? 'long break' : (p.mode || 'focus');
      return `Start ${p.minutes ? `${p.minutes}m ` : ''}${modeLabel} Pomodoro${p.subject ? ` (${p.subject})` : ''}`;
    },
  },

  pause_pomodoro: {
    requiresConfirmation: false,
    normalize: () => ({}),
    describe: () => 'Pause Pomodoro timer',
  },

  resume_pomodoro: {
    requiresConfirmation: false,
    normalize: () => ({}),
    describe: () => 'Resume Pomodoro timer',
  },

  stop_pomodoro: {
    requiresConfirmation: false,
    normalize: () => ({}),
    describe: () => 'Reset Pomodoro timer',
  },

  edit_pomodoro: {
    requiresConfirmation: false,
    normalize(p) {
      const out = {};
      const focusMinutes = toIntInRange(p.focusMinutes ?? p.focus ?? p.minutes, 1, 180);
      if (focusMinutes !== null) out.focusMinutes = focusMinutes;
      const breakMinutes = toIntInRange(p.breakMinutes ?? p.break, 1, 60);
      if (breakMinutes !== null) out.breakMinutes = breakMinutes;
      const longBreakMinutes = toIntInRange(p.longBreakMinutes ?? p.longBreak, 1, 90);
      if (longBreakMinutes !== null) out.longBreakMinutes = longBreakMinutes;
      const remainingMinutes = toIntInRange(p.remainingMinutes, 1, 180);
      if (remainingMinutes !== null) out.remainingMinutes = remainingMinutes;
      const mode = normPomMode(p.mode);
      if (mode) out.mode = mode;
      const subject = clipStr(p.subject ?? p.sub, 40);
      if (subject) out.subject = subject;
      const totalSessions = toIntInRange(p.totalSessions ?? p.sessions, 1, 12);
      if (totalSessions !== null) out.totalSessions = totalSessions;
      const sound = toBool(p.sound);
      if (sound !== undefined) out.sound = sound;
      return Object.keys(out).length ? out : null;
    },
    describe(p) {
      const bits = [];
      if (p.focusMinutes) bits.push(`${p.focusMinutes}m focus`);
      if (p.breakMinutes) bits.push(`${p.breakMinutes}m break`);
      if (p.longBreakMinutes) bits.push(`${p.longBreakMinutes}m long break`);
      if (p.subject) bits.push(`subject ${p.subject}`);
      if (p.totalSessions) bits.push(`${p.totalSessions} sessions`);
      if (p.remainingMinutes) bits.push(`${p.remainingMinutes}m remaining`);
      return bits.length ? `Update Pomodoro (${bits.join(', ')})` : 'Update Pomodoro settings';
    },
  },

  add_pomodoro_subject: {
    requiresConfirmation: false,
    normalize(p) {
      const name = clipStr(p.name ?? p.subject, 40);
      return name ? { name } : null;
    },
    describe: (p) => `Add Pomodoro subject "${p.name}"`,
  },

  delete_pomodoro_subject: {
    requiresConfirmation: true,
    normalize(p) {
      const id = clipStr(p.id, 60);
      const name = clipStr(p.name ?? p.subject, 40);
      if (!id && !name) return null;
      return { ...(id ? { id } : {}), ...(name ? { name } : {}) };
    },
    describe: (p) => `Delete Pomodoro subject "${p.name || p.id}"`,
  },

  control_nsdr: {
    requiresConfirmation: false,
    normalize(p) {
      const raw = clipStr(p.action ?? p.state, 16).toLowerCase();
      const action = raw === 'stop' ? 'pause' : (['play', 'pause', 'toggle', 'restart'].includes(raw) ? raw : 'toggle');
      return { action };
    },
    describe: (p) => `${p.action === 'pause' ? 'Pause' : p.action === 'restart' ? 'Restart' : p.action === 'play' ? 'Play' : 'Toggle'} Susurrus NSDR audio`,
  },

  start_countdown_timer: {
    requiresConfirmation: false,
    normalize(p) {
      const seconds = toIntInRange(p.seconds, 5, 43200);
      const minutes = toFiniteNumber(p.minutes ?? p.duration);
      const open = toBool(p.open);
      const out = {};
      if (seconds !== null) out.seconds = seconds;
      else if (minutes !== null && minutes > 0 && minutes <= 720) {
        out.minutes = Math.round(minutes * 100) / 100;
      } else {
        out.minutes = 25;
      }
      if (open !== undefined) out.open = open;
      return out;
    },
    describe: (p) => p.seconds ? `Start ${p.seconds}s countdown timer` : `Start ${p.minutes}m countdown timer`,
  },

  control_countdown_timer: {
    requiresConfirmation: false,
    normalize(p) {
      const raw = clipStr(p.action ?? p.state, 16).toLowerCase();
      const action = raw === 'stop' ? 'reset' : (['start', 'pause', 'resume', 'reset'].includes(raw) ? raw : 'pause');
      const out = { action };
      const minutes = toFiniteNumber(p.minutes);
      const seconds = toIntInRange(p.seconds, 5, 43200);
      if (seconds !== null) out.seconds = seconds;
      else if (minutes !== null && minutes > 0 && minutes <= 720) out.minutes = Math.round(minutes * 100) / 100;
      return out;
    },
    describe: (p) => `${p.action.charAt(0).toUpperCase() + p.action.slice(1)} countdown timer`,
  },

  control_stopwatch: {
    requiresConfirmation: false,
    normalize(p) {
      const raw = clipStr(p.action ?? p.state, 16).toLowerCase();
      const action = raw === 'stop' ? 'pause' : (['start', 'pause', 'resume', 'lap', 'reset'].includes(raw) ? raw : 'start');
      return { action };
    },
    describe: (p) => `${p.action.charAt(0).toUpperCase() + p.action.slice(1)} stopwatch`,
  },

  set_hub_notes: {
    requiresConfirmation: false,
    normalize(p) {
      const text = clipBody(p.text ?? p.note ?? p.content, 3000);
      if (!text) return null;
      const append = toBool(p.append);
      return { text, ...(append !== undefined ? { append } : {}) };
    },
    describe: () => 'Update Hub scratchpad notes',
  },

  create_savings_goal: {
    requiresConfirmation: false,
    normalize(p) {
      const name = clipStr(p.name ?? p.title, 60);
      const target = toFiniteNumber(p.target ?? p.goal ?? p.amount);
      if (!name || target === null || target <= 0 || target > 1e10) return null;
      const saved = toFiniteNumber(p.saved);
      const shape = clipStr(p.shape, 16).toLowerCase();
      const pin = toBool(p.pin);
      return {
        name,
        target: Math.round(target * 100) / 100,
        saved: saved !== null && saved >= 0 && saved <= 1e10 ? Math.round(saved * 100) / 100 : 0,
        pin: pin === undefined ? true : pin,
        shape: VALID_GOAL_SHAPES.has(shape) ? shape : undefined,
      };
    },
    describe: (p) => `Create savings goal "${p.name}" (target ${p.target})`,
  },

  update_savings_goal: {
    requiresConfirmation: false,
    normalize(p) {
      const out = {};
      const id = clipStr(p.id, 60);
      const name = clipStr(p.name ?? p.goalName, 60);
      const newName = clipStr(p.newName ?? p.title, 60);
      if (id) out.id = id;
      if (name) out.name = name;
      if (newName) out.newName = newName;

      const setSaved = toFiniteNumber(p.setSaved ?? (p.addAmount === undefined ? p.saved : undefined));
      if (setSaved !== null && setSaved >= 0 && setSaved <= 1e10) {
        out.setSaved = Math.round(setSaved * 100) / 100;
      }
      const addAmount = toFiniteNumber(p.addAmount ?? p.add ?? p.delta ?? p.amount);
      if (addAmount !== null && Math.abs(addAmount) <= 1e9 && out.setSaved === undefined) {
        out.addAmount = Math.round(addAmount * 100) / 100;
      }
      const target = toFiniteNumber(p.target ?? p.goal);
      if (target !== null && target > 0 && target <= 1e10) {
        out.target = Math.round(target * 100) / 100;
      }
      const pin = toBool(p.pin);
      if (pin !== undefined) out.pin = pin;
      const shape = clipStr(p.shape, 16).toLowerCase();
      if (VALID_GOAL_SHAPES.has(shape)) out.shape = shape;

      const hasMutation = out.addAmount !== undefined
        || out.setSaved !== undefined
        || out.target !== undefined
        || Boolean(out.newName)
        || out.pin !== undefined
        || Boolean(out.shape);
      return hasMutation ? out : null;
    },
    describe(p) {
      const targetName = p.name ? ` "${p.name}"` : '';
      if (p.addAmount !== undefined) return `${p.addAmount >= 0 ? 'Add' : 'Adjust'} ${p.addAmount} on savings goal${targetName}`;
      if (p.setSaved !== undefined) return `Set saved amount to ${p.setSaved} on savings goal${targetName}`;
      if (p.target !== undefined) return `Update target to ${p.target} on savings goal${targetName}`;
      return `Update savings goal${targetName}`;
    },
  },

  delete_savings_goal: {
    requiresConfirmation: true,
    normalize(p) {
      const id = clipStr(p.id, 60);
      const name = clipStr(p.name ?? p.title, 60);
      if (!id && !name) return null;
      return { ...(id ? { id } : {}), ...(name ? { name } : {}) };
    },
    describe: (p) => `Delete savings goal "${p.name || p.id}"`,
  },

  add_money_transaction: {
    requiresConfirmation: false,
    normalize(p) {
      const amount = toFiniteNumber(p.amount);
      if (amount === null || amount <= 0 || amount > 1e10) return null;
      const rawType = clipStr(p.type, 16).toLowerCase();
      const type = rawType === 'income' ? 'income' : 'expense';
      const category = clipStr(p.category, 40) || 'Other';
      const note = clipStr(p.note ?? p.desc, 120);
      const date = normDate(p.date);
      return {
        amount: Math.round(amount * 100) / 100,
        type,
        category,
        ...(note ? { note } : {}),
        ...(date ? { date } : {}),
      };
    },
    describe: (p) => `Log ${p.type} of ${p.amount} (${p.category})`,
  },

  set_budget: {
    requiresConfirmation: false,
    normalize(p) {
      const category = clipStr(p.category, 40);
      const amount = toFiniteNumber(p.amount ?? p.limit);
      if (!category || amount === null || amount < 0 || amount > 1e10) return null;
      return { category, amount: Math.round(amount * 100) / 100 };
    },
    describe: (p) => `Set ${p.category} monthly budget to ${p.amount}`,
  },

  delete_money_transaction: {
    requiresConfirmation: true,
    normalize(p) {
      const id = clipStr(p.id, 60);
      const note = clipStr(p.note ?? p.desc ?? p.text, 120);
      const category = clipStr(p.category, 40);
      const amount = toFiniteNumber(p.amount);
      const date = normDate(p.date);
      if (!id && !note && !category && amount === null) return null;
      return {
        ...(id ? { id } : {}),
        ...(note ? { note } : {}),
        ...(category ? { category } : {}),
        ...(amount !== null && amount > 0 ? { amount: Math.round(amount * 100) / 100 } : {}),
        ...(date ? { date } : {}),
      };
    },
    describe: (p) => `Delete transaction${p.note ? ` "${p.note}"` : p.amount ? ` (${p.amount})` : ''}`,
  },

  manage_recurring_transaction: {
    requiresConfirmation: (p) => p.action === 'delete',
    normalize(p) {
      const rawAct = clipStr(p.action, 16).toLowerCase();
      const action = rawAct === 'remove' || rawAct === 'delete' || rawAct === 'stop' ? 'delete' : 'add';
      if (action === 'delete') {
        const id = clipStr(p.id, 60);
        const note = clipStr(p.note ?? p.name ?? p.category, 80);
        if (!id && !note) return null;
        return { action, ...(id ? { id } : {}), ...(note ? { note } : {}) };
      }
      const amount = toFiniteNumber(p.amount);
      if (amount === null || amount <= 0 || amount > 1e10) return null;
      const rawType = clipStr(p.type, 16).toLowerCase();
      const type = rawType === 'income' ? 'income' : 'expense';
      const category = clipStr(p.category, 40) || 'Other';
      const note = clipStr(p.note ?? p.name, 80);
      const day = toIntInRange(p.day, 1, 31) || 1;
      return { action, amount: Math.round(amount * 100) / 100, type, category, ...(note ? { note } : {}), day };
    },
    describe: (p) => p.action === 'delete'
      ? `Stop recurring transaction "${p.note || p.id}"`
      : `Add recurring ${p.type} ${p.amount} (${p.note || p.category}) on day ${p.day}`,
  },

  set_money_settings: {
    requiresConfirmation: false,
    normalize(p) {
      const currency = clipStr(p.currency, 6);
      const goalShape = clipStr(p.goalShape ?? p.shape, 16).toLowerCase();
      const addCategory = clipStr(p.addCategory ?? p.category, 28);
      const out = {};
      if (currency) out.currency = currency;
      if (VALID_GOAL_SHAPES.has(goalShape)) out.goalShape = goalShape;
      if (addCategory) out.addCategory = addCategory;
      return Object.keys(out).length ? out : null;
    },
    describe: () => 'Update Money settings',
  },

  tick_habit: {
    requiresConfirmation: false,
    normalize(p) {
      const id = clipStr(p.id, 60);
      const label = clipStr(p.label ?? p.name ?? p.title, 80);
      if (!id && !label) return null;
      const done = toBool(p.done);
      const date = normDate(p.date);
      return {
        ...(id ? { id } : {}),
        ...(label ? { label } : {}),
        ...(done !== undefined ? { done } : {}),
        ...(date ? { date } : {}),
      };
    },
    describe: (p) => `${p.done === false ? 'Uncheck' : 'Tick'} habit "${p.label || p.id}"`,
  },

  add_habit: {
    requiresConfirmation: false,
    normalize(p) {
      const label = clipStr(p.label ?? p.name ?? p.title, 80);
      if (!label) return null;
      const rawDays = clipStr(p.days, 40).toLowerCase();
      const days = rawDays || 'daily';
      const time = normTime(p.time);
      return { label, days, ...(time ? { time } : {}) };
    },
    describe: (p) => `Add habit "${p.label}"`,
  },

  edit_habit: {
    requiresConfirmation: false,
    normalize(p) {
      const id = clipStr(p.id, 60);
      const label = clipStr(p.label ?? p.name, 80);
      const newLabel = clipStr(p.newLabel, 80);
      const days = clipStr(p.days, 40).toLowerCase();
      const time = p.time === null ? null : normTime(p.time);
      if ((!id && !label) || (!newLabel && !days && time === undefined)) return null;
      return {
        ...(id ? { id } : {}),
        ...(label ? { label } : {}),
        ...(newLabel ? { newLabel } : {}),
        ...(days ? { days } : {}),
        ...(time !== undefined ? { time } : {}),
      };
    },
    describe: (p) => `Update habit "${p.label || p.id}"`,
  },

  mark_all_habits_today: {
    requiresConfirmation: false,
    normalize: () => ({}),
    describe: () => 'Mark all scheduled habits done today',
  },

  delete_habit: {
    requiresConfirmation: true,
    normalize(p) {
      const id = clipStr(p.id, 60);
      const label = clipStr(p.label ?? p.name, 80);
      if (!id && !label) return null;
      return { ...(id ? { id } : {}), ...(label ? { label } : {}) };
    },
    describe: (p) => `Delete habit "${p.label || p.id}"`,
  },

  reset_today_habits: {
    requiresConfirmation: true,
    normalize: () => ({}),
    describe: () => "Reset today's habit checkmarks",
  },

  add_task: {
    requiresConfirmation: false,
    normalize(p) {
      const text = clipStr(p.text ?? p.title ?? p.name, 180);
      if (!text) return null;
      const date = normDate(p.date);
      const time = normTime(p.time);
      return {
        text,
        ...(date !== undefined ? { date } : {}),
        ...(time !== undefined ? { time } : {}),
      };
    },
    describe: (p) => `Add task "${p.text}"${p.date ? ` (${p.date}${p.time ? ' ' + p.time : ''})` : ''}`,
  },

  toggle_task: {
    requiresConfirmation: false,
    normalize(p) {
      const id = clipStr(p.id, 60);
      const text = clipStr(p.text ?? p.title ?? p.name, 180);
      if (!id && !text) return null;
      const done = toBool(p.done);
      return {
        ...(id ? { id } : {}),
        ...(text ? { text } : {}),
        ...(done !== undefined ? { done } : {}),
      };
    },
    describe: (p) => `${p.done === false ? 'Reopen' : 'Complete'} task "${p.text || p.id}"`,
  },

  edit_task: {
    requiresConfirmation: false,
    normalize(p) {
      const id = clipStr(p.id, 60);
      const text = clipStr(p.text ?? p.title, 180);
      const newText = clipStr(p.newText, 180);
      const date = p.date === null ? null : normDate(p.date);
      const time = p.time === null ? null : normTime(p.time);
      const done = toBool(p.done);
      if ((!id && !text) || (!newText && date === undefined && time === undefined && done === undefined)) {
        return null;
      }
      return {
        ...(id ? { id } : {}),
        ...(text ? { text } : {}),
        ...(newText ? { newText } : {}),
        ...(date !== undefined ? { date } : {}),
        ...(time !== undefined ? { time } : {}),
        ...(done !== undefined ? { done } : {}),
      };
    },
    describe: (p) => `Edit task "${p.text || p.id}"`,
  },

  delete_task: {
    requiresConfirmation: true,
    normalize(p) {
      const id = clipStr(p.id, 60);
      const text = clipStr(p.text ?? p.title, 180);
      if (!id && !text) return null;
      return { ...(id ? { id } : {}), ...(text ? { text } : {}) };
    },
    describe: (p) => `Delete task "${p.text || p.id}"`,
  },

  clear_done_tasks: {
    requiresConfirmation: true,
    normalize: () => ({}),
    describe: () => 'Clear completed tasks',
  },

  create_list: {
    requiresConfirmation: false,
    normalize(p) {
      const title = clipStr(p.title ?? p.name, 80);
      if (!title) return null;
      const items = normListItems(p.items, 30);
      return { title, items };
    },
    describe: (p) => `Create checklist "${p.title}"${p.items.length ? ` (${p.items.length} items)` : ''}`,
  },

  add_list_item: {
    requiresConfirmation: false,
    normalize(p) {
      const listId = clipStr(p.listId, 60);
      const listTitle = clipStr(p.listTitle ?? p.title ?? p.list, 80);
      const text = clipStr(p.text ?? p.item, 160);
      if (!text) return null;
      return {
        ...(listId ? { listId } : {}),
        ...(listTitle ? { listTitle } : {}),
        text,
        indent: Number(p.indent) > 0 ? 1 : 0,
      };
    },
    describe: (p) => `Add "${p.text}" to checklist${p.listTitle ? ` "${p.listTitle}"` : ''}`,
  },

  toggle_list_item: {
    requiresConfirmation: false,
    normalize(p) {
      const listId = clipStr(p.listId, 60);
      const listTitle = clipStr(p.listTitle ?? p.title ?? p.list, 80);
      const itemId = clipStr(p.itemId, 60);
      const itemText = clipStr(p.itemText ?? p.text ?? p.item, 160);
      if (!itemId && !itemText) return null;
      const done = toBool(p.done);
      return {
        ...(listId ? { listId } : {}),
        ...(listTitle ? { listTitle } : {}),
        ...(itemId ? { itemId } : {}),
        ...(itemText ? { itemText } : {}),
        ...(done !== undefined ? { done } : {}),
      };
    },
    describe: (p) => `Toggle checklist item "${p.itemText || p.itemId}"`,
  },

  edit_list_item: {
    requiresConfirmation: false,
    normalize(p) {
      const listId = clipStr(p.listId, 60);
      const listTitle = clipStr(p.listTitle ?? p.title ?? p.list, 80);
      const itemId = clipStr(p.itemId, 60);
      const itemText = clipStr(p.itemText ?? p.text, 160);
      const newText = clipStr(p.newText, 160);
      if ((!itemId && !itemText) || !newText) return null;
      return {
        ...(listId ? { listId } : {}),
        ...(listTitle ? { listTitle } : {}),
        ...(itemId ? { itemId } : {}),
        ...(itemText ? { itemText } : {}),
        newText,
      };
    },
    describe: (p) => `Update checklist item "${p.itemText || p.itemId}"`,
  },

  delete_list_item: {
    requiresConfirmation: true,
    normalize(p) {
      const listId = clipStr(p.listId, 60);
      const listTitle = clipStr(p.listTitle ?? p.title ?? p.list, 80);
      const itemId = clipStr(p.itemId, 60);
      const itemText = clipStr(p.itemText ?? p.text, 160);
      if (!itemId && !itemText) return null;
      return {
        ...(listId ? { listId } : {}),
        ...(listTitle ? { listTitle } : {}),
        ...(itemId ? { itemId } : {}),
        ...(itemText ? { itemText } : {}),
      };
    },
    describe: (p) => `Delete checklist item "${p.itemText || p.itemId}"`,
  },

  delete_list: {
    requiresConfirmation: true,
    normalize(p) {
      const listId = clipStr(p.listId, 60);
      const listTitle = clipStr(p.listTitle ?? p.title ?? p.name, 80);
      if (!listId && !listTitle) return null;
      return { ...(listId ? { listId } : {}), ...(listTitle ? { listTitle } : {}) };
    },
    describe: (p) => `Delete checklist "${p.listTitle || p.listId}"`,
  },

  create_countdown: {
    requiresConfirmation: false,
    normalize(p) {
      const title = clipStr(p.title ?? p.name, 80);
      const date = normDate(p.date);
      if (!title || !date) return null;
      const rawTab = clipStr(p.tab, 24).toLowerCase();
      const tab = VALID_TABS.has(rawTab) ? rawTab : TAB_ALIASES[rawTab];
      return { title, date, ...(tab ? { tab } : {}) };
    },
    describe: (p) => `Add countdown "${p.title}" (${p.date})`,
  },

  update_countdown: {
    requiresConfirmation: false,
    normalize(p) {
      const id = clipStr(p.id, 60);
      const title = clipStr(p.title ?? p.name, 80);
      const newTitle = clipStr(p.newTitle, 80);
      const date = normDate(p.date);
      if ((!id && !title) && !date && !newTitle) return null;
      if (!newTitle && !date) return null;
      return {
        ...(id ? { id } : {}),
        ...(title ? { title } : {}),
        ...(newTitle ? { newTitle } : {}),
        ...(date ? { date } : {}),
      };
    },
    describe: (p) => `Update countdown "${p.title || p.newTitle || p.id || ''}"`,
  },

  delete_countdown: {
    requiresConfirmation: true,
    normalize(p) {
      const id = clipStr(p.id, 60);
      const title = clipStr(p.title ?? p.name, 80);
      return { ...(id ? { id } : {}), ...(title ? { title } : {}) };
    },
    describe: (p) => `Delete countdown "${p.title || p.id || 'countdown'}"`,
  },

  save_dashboard_note: {
    requiresConfirmation: false,
    normalize(p) {
      const id = clipStr(p.id, 60);
      const title = clipStr(p.title ?? p.name, 80);
      const newTitle = clipStr(p.newTitle, 80);
      const note = p.note !== undefined ? clipBody(p.note, 3000) : (p.text !== undefined ? clipBody(p.text, 3000) : undefined);
      const append = toBool(p.append);
      const rawTab = clipStr(p.tab, 24).toLowerCase();
      const tab = VALID_TABS.has(rawTab) ? rawTab : TAB_ALIASES[rawTab];
      if (!id && !title && note === undefined) return null;
      return {
        ...(id ? { id } : {}),
        ...(title ? { title } : {}),
        ...(newTitle ? { newTitle } : {}),
        ...(note !== undefined ? { note } : {}),
        ...(append !== undefined ? { append } : {}),
        ...(tab ? { tab } : {}),
      };
    },
    describe: (p) => `Save dashboard note "${p.title || p.newTitle || 'Quick Note'}"`,
  },

  create_links_widget: {
    requiresConfirmation: false,
    normalize(p) {
      const title = clipStr(p.title ?? p.name, 80);
      if (!title || !Array.isArray(p.links)) return null;
      const links = [];
      for (const l of p.links.slice(0, 20)) {
        if (!l || typeof l !== 'object') continue;
        const label = clipStr(l.label ?? l.title ?? l.name, 60);
        if (!label) continue;
        const rawUrl = clipStr(l.url, 300);
        const url = /^https?:\/\//i.test(rawUrl) ? rawUrl : '';
        const rawTab = clipStr(l.tab, 24).toLowerCase();
        const tab = VALID_TABS.has(rawTab) ? rawTab : TAB_ALIASES[rawTab];
        if (!url && !tab) continue;
        const freq = l.freq === 'daily' || l.freq === 'weekly' ? l.freq : undefined;
        links.push({ label, ...(url ? { url } : { tab }), ...(freq ? { freq } : {}) });
      }
      if (!links.length) return null;
      const rawTab = clipStr(p.tab, 24).toLowerCase();
      const tab = VALID_TABS.has(rawTab) ? rawTab : TAB_ALIASES[rawTab];
      return { title, links, ...(tab ? { tab } : {}) };
    },
    describe: (p) => `Create links card "${p.title}" (${p.links.length} links)`,
  },

  delete_dashboard_widget: {
    requiresConfirmation: true,
    normalize(p) {
      const id = clipStr(p.id, 60);
      const title = clipStr(p.title ?? p.name, 80);
      if (!id && !title) return null;
      return { ...(id ? { id } : {}), ...(title ? { title } : {}) };
    },
    describe: (p) => `Delete dashboard widget "${p.title || p.id}"`,
  },

  set_today_plan: {
    requiresConfirmation: false,
    normalize(p) {
      const plan = p.plan !== undefined ? clipBody(p.plan, 800) : undefined;
      const highlight = p.highlight !== undefined ? clipBody(p.highlight, 800) : undefined;
      const appendPlan = toBool(p.appendPlan ?? p.append);
      if (plan === undefined && highlight === undefined) return null;
      return {
        ...(plan !== undefined ? { plan } : {}),
        ...(highlight !== undefined ? { highlight } : {}),
        ...(appendPlan !== undefined ? { appendPlan } : {}),
      };
    },
    describe: () => "Update today's plan",
  },

  toggle_dashboard_widget: {
    requiresConfirmation: false,
    normalize(p) {
      const widgetId = clipStr(p.widgetId ?? p.id, 60);
      if (!widgetId) return null;
      const visible = toBool(p.visible);
      return { widgetId, ...(visible !== undefined ? { visible } : {}) };
    },
    describe: (p) => `${p.visible === false ? 'Hide' : 'Show'} dashboard widget ${p.widgetId}`,
  },

  create_note: {
    requiresConfirmation: false,
    normalize(p) {
      const title = clipStr(p.title, 120);
      const body = clipBody(p.body ?? p.content ?? p.text, 3000);
      const rawStyle = clipStr(p.listStyle, 16).toLowerCase();
      const listStyle = VALID_NOTE_STYLES.has(rawStyle) ? rawStyle : undefined;
      const items = normListItems(p.items, 40).map((it) => ({ text: it.text, done: it.done }));
      if (!title && !body && !items.length) return null;
      const out = {
        ...(title ? { title } : {}),
        ...(body ? { body } : {}),
        ...(listStyle ? { listStyle } : {}),
        ...(items.length ? { items } : {}),
      };
      const folder = clipStr(p.folder, 60);
      if (folder) out.folder = folder;
      if (Array.isArray(p.labels)) {
        const labels = p.labels.map((l) => clipStr(l, 40)).filter(Boolean).slice(0, 10);
        if (labels.length) out.labels = labels;
      }
      const pinned = toBool(p.pinned);
      const starred = toBool(p.starred);
      if (pinned !== undefined) out.pinned = pinned;
      if (starred !== undefined) out.starred = starred;
      return out;
    },
    describe: (p) => `Create note "${p.title || 'Untitled note'}"`,
  },

  update_note: {
    requiresConfirmation: false,
    normalize(p) {
      const out = {};
      const id = clipStr(p.id, 60);
      const title = clipStr(p.title, 120);
      const newTitle = clipStr(p.newTitle, 120);
      if (id) out.id = id;
      if (title) out.title = title;
      if (newTitle) out.newTitle = newTitle;
      if (p.body !== undefined) out.body = clipBody(p.body, 3000);
      if (p.appendBody !== undefined) out.appendBody = clipBody(p.appendBody, 1500);
      if (Array.isArray(p.addItems)) {
        out.addItems = p.addItems.map((it) => clipStr(typeof it === 'string' ? it : it && it.text, 160)).filter(Boolean).slice(0, 30);
      }
      const toggleItemText = clipStr(p.toggleItemText, 160);
      if (toggleItemText) out.toggleItemText = toggleItemText;
      const itemDone = toBool(p.itemDone);
      if (itemDone !== undefined) out.itemDone = itemDone;
      const folder = clipStr(p.folder, 60);
      if (folder) out.folder = folder;
      if (Array.isArray(p.addLabels)) {
        const addLabels = p.addLabels.map((l) => clipStr(l, 40)).filter(Boolean).slice(0, 10);
        if (addLabels.length) out.addLabels = addLabels;
      }
      const pinned = toBool(p.pinned);
      const starred = toBool(p.starred);
      const archived = toBool(p.archived);
      const trashed = toBool(p.trashed);
      if (pinned !== undefined) out.pinned = pinned;
      if (starred !== undefined) out.starred = starred;
      if (archived !== undefined) out.archived = archived;
      if (trashed === false) out.trashed = false;

      const hasMutation = out.newTitle || out.body !== undefined || out.appendBody !== undefined
        || (out.addItems && out.addItems.length) || out.toggleItemText
        || out.folder || (out.addLabels && out.addLabels.length)
        || out.pinned !== undefined || out.starred !== undefined
        || out.archived !== undefined || out.trashed === false;
      return hasMutation ? out : null;
    },
    describe: (p) => `Update note "${p.title || p.newTitle || p.id || 'selected note'}"`,
  },

  delete_note: {
    requiresConfirmation: true,
    normalize(p) {
      const id = clipStr(p.id, 60);
      const title = clipStr(p.title, 120);
      if (!id && !title) return null;
      return { ...(id ? { id } : {}), ...(title ? { title } : {}) };
    },
    describe: (p) => `Move note "${p.title || p.id}" to trash`,
  },

  take_medicine: {
    requiresConfirmation: false,
    normalize(p) {
      const name = clipStr(p.name, 80);
      const date = normDate(p.date);
      const time = normTime(p.time);
      const taken = toBool(p.taken);
      return {
        ...(name ? { name } : {}),
        ...(date ? { date } : {}),
        ...(time ? { time } : {}),
        ...(taken !== undefined ? { taken } : { taken: true }),
      };
    },
    describe: (p) => `${p.taken === false ? 'Unmark' : 'Mark'} medicine${p.name ? ` "${p.name}"` : ''} taken`,
  },

  add_medicine: {
    requiresConfirmation: false,
    normalize(p) {
      const name = clipStr(p.name, 80);
      if (!name) return null;
      const dose = clipStr(p.dose ?? p.dosage, 40);
      const per = toIntInRange(p.per, 1, 6);
      const times = Array.isArray(p.times) ? p.times.map(normTime).filter(Boolean).slice(0, 6) : undefined;
      const days = Array.isArray(p.days)
        ? p.days.map((d) => toIntInRange(d, 0, 6)).filter((d) => d !== null).slice(0, 7)
        : undefined;
      const stock = toIntInRange(p.stock, 0, 10000);
      const until = normDate(p.until);
      const notes = clipStr(p.notes, 200);
      return {
        name,
        ...(dose ? { dose } : {}),
        ...(per !== null ? { per } : {}),
        ...(times && times.length ? { times } : {}),
        ...(days && days.length ? { days } : {}),
        ...(stock !== null ? { stock } : {}),
        ...(until ? { until } : {}),
        ...(notes ? { notes } : {}),
      };
    },
    describe: (p) => `Add medicine "${p.name}"`,
  },

  edit_medicine: {
    requiresConfirmation: false,
    normalize(p) {
      const id = clipStr(p.id, 60);
      const name = clipStr(p.name, 80);
      if (!id && !name) return null;
      const out = { ...(id ? { id } : {}), ...(name ? { name } : {}) };
      const newName = clipStr(p.newName, 80);
      if (newName) out.newName = newName;
      if (p.dose !== undefined) out.dose = clipStr(p.dose, 40);
      if (Array.isArray(p.times)) {
        const times = p.times.map(normTime).filter(Boolean).slice(0, 6);
        if (times.length) out.times = times;
      }
      if (p.days !== undefined) out.days = clipStr(p.days, 40);
      const stock = toIntInRange(p.stock, 0, 10000);
      if (stock !== null) out.stock = stock;
      if (p.until !== undefined) out.until = p.until === null ? '' : (normDate(p.until) || '');
      if (p.notes !== undefined) out.notes = clipStr(p.notes, 200);
      const hasMutation = out.newName || out.dose !== undefined || out.times || out.days !== undefined
        || out.stock !== undefined || out.until !== undefined || out.notes !== undefined;
      return hasMutation ? out : null;
    },
    describe: (p) => `Update medicine "${p.name || p.id}"`,
  },

  restock_medicine: {
    requiresConfirmation: false,
    normalize(p) {
      const name = clipStr(p.name, 80);
      const addStock = toIntInRange(p.addStock ?? p.amount ?? p.count, 1, 10000);
      if (!name || addStock === null) return null;
      return { name, addStock };
    },
    describe: (p) => `Restock "${p.name}" (+${p.addStock})`,
  },

  delete_medicine: {
    requiresConfirmation: true,
    normalize(p) {
      const name = clipStr(p.name, 80);
      return name ? { name } : null;
    },
    describe: (p) => `Remove medicine "${p.name}"`,
  },

  set_course_status: {
    requiresConfirmation: false,
    normalize(p) {
      const id = clipStr(p.id, 60);
      const title = clipStr(p.title ?? p.name, 100);
      const status = clipStr(p.status, 16).toLowerCase();
      const progress = toIntInRange(p.progress ?? p.pr, 0, 100);
      if ((!id && !title) || !VALID_COURSE_STATUS.has(status)) return null;
      return {
        ...(id ? { id } : {}),
        ...(title ? { title } : {}),
        status,
        ...(progress !== null ? { progress } : {}),
      };
    },
    describe: (p) => `Set course "${p.title || p.id}" to ${p.status}`,
  },

  add_course: {
    requiresConfirmation: false,
    normalize(p) {
      const title = clipStr(p.title ?? p.name, 120);
      if (!title) return null;
      const statusRaw = clipStr(p.status, 16).toLowerCase();
      const status = VALID_COURSE_STATUS.has(statusRaw) ? statusRaw : 'pending';
      const progress = toIntInRange(p.progress ?? p.pr, 0, 100);
      const when = clipStr(p.when ?? p.w, 60);
      const duration = clipStr(p.duration ?? p.c, 60);
      const rawLink = clipStr(p.link, 200);
      const link = /^https?:\/\//i.test(rawLink) ? rawLink : '';
      const notes = clipStr(p.notes ?? p.nt, 300);
      return {
        title,
        status,
        ...(progress !== null ? { progress } : {}),
        ...(when ? { when } : {}),
        ...(duration ? { duration } : {}),
        ...(link ? { link } : {}),
        ...(notes ? { notes } : {}),
      };
    },
    describe: (p) => `Add course "${p.title}"`,
  },

  edit_course: {
    requiresConfirmation: false,
    normalize(p) {
      const id = clipStr(p.id, 60);
      const title = clipStr(p.title ?? p.name, 120);
      const newTitle = clipStr(p.newTitle, 120);
      if (!id && !title) return null;
      const statusRaw = clipStr(p.status, 16).toLowerCase();
      const status = VALID_COURSE_STATUS.has(statusRaw) ? statusRaw : undefined;
      const progress = toIntInRange(p.progress ?? p.pr, 0, 100);
      const when = p.when !== undefined ? clipStr(p.when, 60) : undefined;
      const duration = p.duration !== undefined ? clipStr(p.duration, 60) : undefined;
      const rawLink = clipStr(p.link, 200);
      const link = p.link !== undefined ? (/^https?:\/\//i.test(rawLink) ? rawLink : '') : undefined;
      const notes = p.notes !== undefined ? clipStr(p.notes, 300) : undefined;
      if (!newTitle && !status && progress === null && when === undefined && duration === undefined && link === undefined && notes === undefined) {
        return null;
      }
      return {
        ...(id ? { id } : {}),
        ...(title ? { title } : {}),
        ...(newTitle ? { newTitle } : {}),
        ...(status ? { status } : {}),
        ...(progress !== null ? { progress } : {}),
        ...(when !== undefined ? { when } : {}),
        ...(duration !== undefined ? { duration } : {}),
        ...(link !== undefined ? { link } : {}),
        ...(notes !== undefined ? { notes } : {}),
      };
    },
    describe: (p) => `Update course "${p.title || p.newTitle || p.id}"`,
  },

  delete_course: {
    requiresConfirmation: true,
    normalize(p) {
      const id = clipStr(p.id, 60);
      const title = clipStr(p.title ?? p.name, 120);
      if (!id && !title) return null;
      return { ...(id ? { id } : {}), ...(title ? { title } : {}) };
    },
    describe: (p) => `Delete course "${p.title || p.id}"`,
  },

  toggle_book_chapter: {
    requiresConfirmation: false,
    normalize(p) {
      const bookId = clipStr(p.bookId, 60);
      const bookTitle = clipStr(p.bookTitle ?? p.book ?? p.title, 100);
      if (!bookId && !bookTitle) return null;
      const chNum = toIntInRange(p.chapter, 1, 200);
      const chStr = chNum === null ? clipStr(p.chapter, 80) : chNum;
      const done = toBool(p.done);
      const statusRaw = clipStr(p.status, 16).toLowerCase();
      const status = ['pending', 'reading', 'done'].includes(statusRaw) ? statusRaw : undefined;
      const nextRevision = toBool(p.nextRevision ?? p.nextRev);
      return {
        ...(bookId ? { bookId } : {}),
        ...(bookTitle ? { bookTitle } : {}),
        ...(chStr ? { chapter: chStr } : {}),
        ...(done !== undefined ? { done } : {}),
        ...(status ? { status } : {}),
        ...(nextRevision !== undefined ? { nextRevision } : {}),
      };
    },
    describe: (p) => `Update book${p.bookTitle ? ` "${p.bookTitle}"` : ''}`,
  },

  add_book: {
    requiresConfirmation: false,
    normalize(p) {
      const title = clipStr(p.title ?? p.bookTitle ?? p.name, 120);
      if (!title) return null;
      const author = clipStr(p.author, 80);
      const subject = clipStr(p.subject, 60);
      const notes = clipStr(p.notes, 300);
      const chapters = Array.isArray(p.chapters)
        ? p.chapters.map((c) => clipStr(c, 120)).filter(Boolean).slice(0, 60)
        : undefined;
      return {
        title,
        ...(author ? { author } : {}),
        ...(subject ? { subject } : {}),
        ...(notes ? { notes } : {}),
        ...(chapters && chapters.length ? { chapters } : {}),
      };
    },
    describe: (p) => `Add book "${p.title}"`,
  },

  delete_book: {
    requiresConfirmation: true,
    normalize(p) {
      const bookId = clipStr(p.bookId ?? p.id, 60);
      const bookTitle = clipStr(p.bookTitle ?? p.title ?? p.name, 120);
      if (!bookId && !bookTitle) return null;
      return { ...(bookId ? { bookId } : {}), ...(bookTitle ? { bookTitle } : {}) };
    },
    describe: (p) => `Remove book "${p.bookTitle || p.bookId}"`,
  },

  edit_upsc_title: {
    requiresConfirmation: false,
    normalize(p) {
      const title = clipStr(p.title, 80);
      return title ? { title } : null;
    },
    describe: (p) => `Rename book tracker to "${p.title}"`,
  },

  update_project: {
    requiresConfirmation: false,
    normalize(p) {
      const name = clipStr(p.name ?? p.title, 80);
      if (!name) return null;
      const statusRaw = clipStr(p.status, 24).toLowerCase();
      const diffRaw = clipStr(p.diff ?? p.difficulty, 16).toLowerCase();
      const out = { name };
      if (VALID_PROJ_STATUS[statusRaw]) out.status = VALID_PROJ_STATUS[statusRaw];
      if (VALID_PROJ_DIFF[diffRaw]) out.diff = VALID_PROJ_DIFF[diffRaw];
      const desc = clipStr(p.desc, 200);
      const tech = clipStr(p.tech, 80);
      const target = normDate(p.target);
      const log = clipStr(p.log, 300);
      const createIfMissing = toBool(p.createIfMissing);
      if (desc) out.desc = desc;
      if (tech) out.tech = tech;
      if (target) out.target = target;
      if (log) out.log = log;
      if (createIfMissing !== undefined) out.createIfMissing = createIfMissing;
      return out;
    },
    describe: (p) => `Update project "${p.name}"`,
  },

  delete_project: {
    requiresConfirmation: true,
    normalize(p) {
      const id = clipStr(p.id, 60);
      const name = clipStr(p.name ?? p.title, 80);
      if (!id && !name) return null;
      return { ...(id ? { id } : {}), ...(name ? { name } : {}) };
    },
    describe: (p) => `Delete project "${p.name || p.id}"`,
  },

  add_roadmap_phase: {
    requiresConfirmation: false,
    normalize(p) {
      const title = clipStr(p.title ?? p.name, 80);
      if (!title) return null;
      const dates = clipStr(p.dates ?? p.d, 60);
      const color = clipStr(p.color ?? p.c, 32);
      const items = Array.isArray(p.items) ? p.items.map((x) => clipStr(x, 120)).filter(Boolean).slice(0, 25) : undefined;
      return {
        title,
        ...(dates ? { dates } : {}),
        ...(color ? { color } : {}),
        ...(items && items.length ? { items } : {}),
      };
    },
    describe: (p) => `Add roadmap phase "${p.title}"`,
  },

  update_roadmap_phase: {
    requiresConfirmation: false,
    normalize(p) {
      const title = clipStr(p.title ?? p.name, 80);
      if (!title) return null;
      const newTitle = clipStr(p.newTitle, 80);
      const dates = p.dates !== undefined ? clipStr(p.dates, 60) : undefined;
      const color = p.color ? clipStr(p.color, 32) : undefined;
      const items = Array.isArray(p.items) ? p.items.map((x) => clipStr(x, 120)).filter(Boolean).slice(0, 25) : undefined;
      const addItems = Array.isArray(p.addItems) ? p.addItems.map((x) => clipStr(x, 120)).filter(Boolean).slice(0, 20) : undefined;
      if (!newTitle && dates === undefined && !color && !items && !addItems) return null;
      return {
        title,
        ...(newTitle ? { newTitle } : {}),
        ...(dates !== undefined ? { dates } : {}),
        ...(color ? { color } : {}),
        ...(items ? { items } : {}),
        ...(addItems ? { addItems } : {}),
      };
    },
    describe: (p) => `Update roadmap phase "${p.title}"`,
  },

  delete_roadmap_phase: {
    requiresConfirmation: true,
    normalize(p) {
      const title = clipStr(p.title ?? p.name, 80);
      return title ? { title } : null;
    },
    describe: (p) => `Delete roadmap phase "${p.title}"`,
  },

  add_schedule_row: {
    requiresConfirmation: false,
    normalize(p) {
      const day = clipStr(p.day, 16).toLowerCase();
      const time = clipStr(p.time, 40);
      const subject = clipStr(p.subject ?? p.activity, 100);
      const rawTag = clipStr(p.tag, 24).toLowerCase();
      if (!VALID_SCHED_DAYS.has(day) || !time || !subject) return null;
      return {
        day,
        time,
        subject,
        tag: VALID_SCHED_TAGS.has(rawTag) ? rawTag : '',
      };
    },
    describe: (p) => `Add ${p.day.toUpperCase()} timetable slot (${p.time}: ${p.subject})`,
  },

  edit_schedule_row: {
    requiresConfirmation: false,
    normalize(p) {
      const day = clipStr(p.day, 16).toLowerCase();
      const matchSubject = clipStr(p.matchSubject ?? p.oldSubject, 100);
      const matchTime = clipStr(p.matchTime ?? p.oldTime, 40);
      const time = clipStr(p.time, 40);
      const subject = clipStr(p.subject ?? p.activity, 100);
      const rawTag = p.tag !== undefined ? clipStr(p.tag, 24).toLowerCase() : undefined;
      if (!VALID_SCHED_DAYS.has(day) || (!matchSubject && !matchTime) || (!time && !subject && rawTag === undefined)) return null;
      return {
        day,
        ...(matchSubject ? { matchSubject } : {}),
        ...(matchTime ? { matchTime } : {}),
        ...(time ? { time } : {}),
        ...(subject ? { subject } : {}),
        ...(rawTag !== undefined ? { tag: VALID_SCHED_TAGS.has(rawTag) ? rawTag : '' } : {}),
      };
    },
    describe: (p) => `Update ${p.day.toUpperCase()} timetable slot`,
  },

  delete_schedule_row: {
    requiresConfirmation: true,
    normalize(p) {
      const day = clipStr(p.day, 16).toLowerCase();
      const subject = clipStr(p.subject ?? p.activity, 100);
      const time = clipStr(p.time, 40);
      if (!VALID_SCHED_DAYS.has(day) || (!subject && !time)) return null;
      return { day, ...(subject ? { subject } : {}), ...(time ? { time } : {}) };
    },
    describe: (p) => `Remove ${p.day.toUpperCase()} timetable slot "${p.subject || p.time}"`,
  },

  log_body_fat: {
    requiresConfirmation: false,
    normalize(p) {
      const value = toFiniteNumber(p.value ?? p.bf ?? p.percent);
      if (value === null || value < 2 || value > 70) return null;
      const date = normDate(p.date);
      return { value: Math.round(value * 10) / 10, ...(date ? { date } : {}) };
    },
    describe: (p) => `Log body fat ${p.value}%`,
  },

  log_body_measurement: {
    requiresConfirmation: false,
    normalize(p) {
      const weight = toFiniteNumber(p.weight ?? p.wt);
      const waist = toFiniteNumber(p.waist ?? p.w);
      const neck = toFiniteNumber(p.neck ?? p.n);
      const date = normDate(p.date);
      const out = {};
      if (weight !== null && weight >= 20 && weight <= 400) out.weight = Math.round(weight * 10) / 10;
      if (waist !== null && waist >= 15 && waist <= 250) out.waist = Math.round(waist * 10) / 10;
      if (neck !== null && neck >= 10 && neck <= 100) out.neck = Math.round(neck * 10) / 10;
      if (date) out.date = date;
      return (out.weight !== undefined || out.waist !== undefined || out.neck !== undefined) ? out : null;
    },
    describe: () => 'Log body measurement',
  },

  manage_body_milestone: {
    requiresConfirmation: (p) => p.action === 'delete',
    normalize(p) {
      const rawAct = clipStr(p.action, 16).toLowerCase();
      const action = ['add', 'update', 'delete'].includes(rawAct) ? rawAct : 'add';
      const value = toFiniteNumber(p.value ?? p.bf);
      const label = clipStr(p.label, 80);
      const when = clipStr(p.when, 40);
      if (action === 'delete') {
        if (value === null && !label) return null;
        return { action, ...(value !== null ? { value: Math.round(value * 10) / 10 } : {}), ...(label ? { label } : {}) };
      }
      if (value === null || value < 3 || value > 70) return null;
      return { action, value: Math.round(value * 10) / 10, ...(when ? { when } : {}), ...(label ? { label } : {}) };
    },
    describe: (p) => `${p.action === 'delete' ? 'Delete' : p.action === 'update' ? 'Update' : 'Add'} body milestone (${p.value || p.label})`,
  },

  delete_body_log: {
    requiresConfirmation: true,
    normalize(p) {
      const raw = clipStr(p.kind, 24).toLowerCase();
      const kind = raw.includes('meas') || raw.includes('weight') ? 'measurement' : 'bodyfat';
      const date = normDate(p.date);
      return { kind, ...(date ? { date } : {}) };
    },
    describe: (p) => `Delete ${p.kind} log${p.date ? ` (${p.date})` : ''}`,
  },

  log_period_day: {
    requiresConfirmation: false,
    normalize(p) {
      const date = normDate(p.date);
      const period = toBool(p.period);
      const flow = clipStr(p.flow, 16).toLowerCase();
      const note = clipStr(p.note, 300);
      const cycle = toIntInRange(p.cycle, 18, 60);
      const plen = toIntInRange(p.plen, 1, 15);
      const symptoms = Array.isArray(p.symptoms)
        ? p.symptoms.map((s) => clipStr(s, 40)).filter(Boolean).slice(0, 10)
        : undefined;
      const out = {
        ...(date ? { date } : {}),
        ...(period !== undefined ? { period } : {}),
        ...(flow ? { flow } : {}),
        ...(note ? { note } : {}),
        ...(cycle !== null ? { cycle } : {}),
        ...(plen !== null ? { plen } : {}),
        ...(symptoms && symptoms.length ? { symptoms } : {}),
      };
      return Object.keys(out).length ? out : null;
    },
    describe: () => 'Log period entry',
  },

  add_blocked_site: {
    requiresConfirmation: false,
    normalize(p) {
      const domain = normDomain(p.domain ?? p.site ?? p.url);
      return domain ? { domain } : null;
    },
    describe: (p) => `Block site ${p.domain}`,
  },

  set_site_limit: {
    requiresConfirmation: false,
    normalize(p) {
      const domain = normDomain(p.domain ?? p.site ?? p.url);
      const minutes = toIntInRange(p.minutes ?? p.limit, 1, 1440);
      if (!domain || minutes === null) return null;
      return { domain, minutes };
    },
    describe: (p) => `Set ${p.domain} daily limit to ${p.minutes}m`,
  },

  set_theme: {
    requiresConfirmation: false,
    normalize(p) {
      const theme = clipStr(p.theme, 16).toLowerCase();
      return VALID_THEMES.has(theme) ? { theme } : null;
    },
    describe: (p) => `Switch theme to ${p.theme}`,
  },

  open_tab: {
    requiresConfirmation: false,
    normalize(p) {
      const raw = clipStr(p.tab ?? p.view, 24).toLowerCase().replace(/[\s-]+/g, '_');
      const tab = VALID_TABS.has(raw) ? raw : TAB_ALIASES[raw];
      return tab ? { tab } : null;
    },
    describe: (p) => `Open ${p.tab} section`,
  },

  customize_ui: {
    requiresConfirmation: false,
    normalize(p) {
      const out = {};
      const navPos = clipStr(p.navPosition ?? p.navPos ?? p.position, 16).toLowerCase();
      if (VALID_NAV_POS.has(navPos)) out.navPosition = navPos;
      const stickers = toBool(p.stickers);
      if (stickers !== undefined) out.stickers = stickers;
      const paper = clipStr(p.journalPaper ?? p.paper, 24).toLowerCase();
      if (VALID_JOURNAL_PAPERS.has(paper)) out.journalPaper = paper;
      const colorPreset = clipStr(p.colorPreset ?? p.preset, 40);
      if (colorPreset) out.colorPreset = colorPreset;
      const resetColors = toBool(p.resetColors);
      if (resetColors !== undefined) out.resetColors = resetColors;
      const resolveTab = (v) => {
        const raw = clipStr(v, 24).toLowerCase().replace(/[\s-]+/g, '_');
        return VALID_TABS.has(raw) ? raw : TAB_ALIASES[raw];
      };
      const navShow = resolveTab(p.navShow ?? p.showTab);
      const navHide = resolveTab(p.navHide ?? p.hideTab);
      if (navShow) out.navShow = navShow;
      if (navHide && navHide !== 'dash') out.navHide = navHide;
      const rawModal = clipStr(p.openModal ?? p.modal, 32).toLowerCase().replace(/[\s-]+/g, '_');
      if (VALID_MODALS.has(rawModal)) out.openModal = rawModal;
      return Object.keys(out).length ? out : null;
    },
    describe: () => 'Update M2028 appearance / UI',
  },
};

function stripActionTags(rawText) {
  let text = String(rawText || '');
  text = text.replace(/<thalaivar_actions>[\s\S]*?<\/thalaivar_actions>/gi, '');
  text = text.replace(/<thalaivar_actions[\s\S]*$/gi, '');
  return text.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

const ACTION_ALIASES = {
  add_to_savings_goal: { type: 'update_savings_goal' },
  add_to_goal: { type: 'update_savings_goal' },
  update_goal: { type: 'update_savings_goal' },
  add_goal_amount: { type: 'update_savings_goal' },
  deposit_goal: { type: 'update_savings_goal' },
  add_savings: { type: 'update_savings_goal' },
  contribute_goal: { type: 'update_savings_goal' },
  new_savings_goal: { type: 'create_savings_goal' },
  add_savings_goal: { type: 'create_savings_goal' },
  add_goal: { type: 'create_savings_goal' },
  complete_task: { type: 'toggle_task', defaults: { done: true } },
  finish_task: { type: 'toggle_task', defaults: { done: true } },
  check_task: { type: 'toggle_task', defaults: { done: true } },
  mark_task_done: { type: 'toggle_task', defaults: { done: true } },
  done_task: { type: 'toggle_task', defaults: { done: true } },
  create_task: { type: 'add_task' },
  new_task: { type: 'add_task' },
  update_task: { type: 'edit_task' },
  modify_task: { type: 'edit_task' },
  reschedule_task: { type: 'edit_task' },
  complete_habit: { type: 'tick_habit', defaults: { done: true } },
  check_habit: { type: 'tick_habit', defaults: { done: true } },
  mark_habit: { type: 'tick_habit', defaults: { done: true } },
  mark_habit_done: { type: 'tick_habit', defaults: { done: true } },
  toggle_habit: { type: 'tick_habit' },
  start_timer: { type: 'start_pomodoro' },
  start_focus: { type: 'start_pomodoro' },
  pause_timer: { type: 'pause_pomodoro' },
  resume_timer: { type: 'resume_pomodoro' },
  stop_timer: { type: 'stop_pomodoro' },
  reset_pomodoro: { type: 'stop_pomodoro' },
  add_subject: { type: 'add_pomodoro_subject' },
  create_subject: { type: 'add_pomodoro_subject' },
  remove_pomodoro_subject: { type: 'delete_pomodoro_subject' },
  remove_subject: { type: 'delete_pomodoro_subject' },
  delete_subject: { type: 'delete_pomodoro_subject' },
  play_nsdr: { type: 'control_nsdr', defaults: { action: 'play' } },
  pause_nsdr: { type: 'control_nsdr', defaults: { action: 'pause' } },
  stop_nsdr: { type: 'control_nsdr', defaults: { action: 'pause' } },
  nsdr: { type: 'control_nsdr', defaults: { action: 'toggle' } },
  add_countdown: { type: 'create_countdown' },
  set_countdown: { type: 'create_countdown' },
  new_countdown: { type: 'create_countdown' },
  edit_countdown: { type: 'update_countdown' },
  remove_countdown: { type: 'delete_countdown' },
  set_countdown_timer: { type: 'start_countdown_timer' },
  start_timer_countdown: { type: 'start_countdown_timer' },
  pause_countdown: { type: 'control_countdown_timer', defaults: { action: 'pause' } },
  pause_countdown_timer: { type: 'control_countdown_timer', defaults: { action: 'pause' } },
  resume_countdown_timer: { type: 'control_countdown_timer', defaults: { action: 'resume' } },
  reset_countdown_timer: { type: 'control_countdown_timer', defaults: { action: 'reset' } },
  stop_countdown_timer: { type: 'control_countdown_timer', defaults: { action: 'reset' } },
  start_stopwatch: { type: 'control_stopwatch', defaults: { action: 'start' } },
  pause_stopwatch: { type: 'control_stopwatch', defaults: { action: 'pause' } },
  stop_stopwatch: { type: 'control_stopwatch', defaults: { action: 'pause' } },
  lap_stopwatch: { type: 'control_stopwatch', defaults: { action: 'lap' } },
  reset_stopwatch: { type: 'control_stopwatch', defaults: { action: 'reset' } },
  create_dashboard_note: { type: 'save_dashboard_note' },
  add_dashboard_note: { type: 'save_dashboard_note' },
  update_dashboard_note: { type: 'save_dashboard_note' },
  add_checklist: { type: 'create_list' },
  create_checklist: { type: 'create_list' },
  new_list: { type: 'create_list' },
  new_note: { type: 'create_note' },
  add_note: { type: 'create_note' },
  edit_note: { type: 'update_note' },
  archive_note: { type: 'update_note', defaults: { archived: true } },
  restore_note: { type: 'update_note', defaults: { trashed: false } },
  add_transaction: { type: 'add_money_transaction' },
  log_transaction: { type: 'add_money_transaction' },
  add_expense: { type: 'add_money_transaction', defaults: { type: 'expense' } },
  log_expense: { type: 'add_money_transaction', defaults: { type: 'expense' } },
  add_income: { type: 'add_money_transaction', defaults: { type: 'income' } },
  log_income: { type: 'add_money_transaction', defaults: { type: 'income' } },
  delete_transaction: { type: 'delete_money_transaction' },
  remove_transaction: { type: 'delete_money_transaction' },
  add_recurring: { type: 'manage_recurring_transaction', defaults: { action: 'add' } },
  add_recurring_transaction: { type: 'manage_recurring_transaction', defaults: { action: 'add' } },
  delete_recurring_transaction: { type: 'manage_recurring_transaction', defaults: { action: 'delete' } },
  set_currency: { type: 'set_money_settings' },
  set_goal_shape: { type: 'set_money_settings' },
  add_custom_book: { type: 'add_book' },
  create_book: { type: 'add_book' },
  remove_book: { type: 'delete_book' },
  create_course: { type: 'add_course' },
  update_course: { type: 'edit_course' },
  remove_course: { type: 'delete_course' },
  add_project: { type: 'update_project', defaults: { createIfMissing: true } },
  create_project: { type: 'update_project', defaults: { createIfMissing: true } },
  remove_project: { type: 'delete_project' },
  add_phase: { type: 'add_roadmap_phase' },
  create_phase: { type: 'add_roadmap_phase' },
  update_phase: { type: 'update_roadmap_phase' },
  edit_phase: { type: 'update_roadmap_phase' },
  delete_phase: { type: 'delete_roadmap_phase' },
  update_schedule_row: { type: 'edit_schedule_row' },
  remove_schedule_row: { type: 'delete_schedule_row' },
  add_body_milestone: { type: 'manage_body_milestone', defaults: { action: 'add' } },
  delete_body_milestone: { type: 'manage_body_milestone', defaults: { action: 'delete' } },
  switch_theme: { type: 'set_theme' },
  change_theme: { type: 'set_theme' },
  set_nav_position: { type: 'customize_ui' },
  set_stickers: { type: 'customize_ui' },
  set_journal_paper: { type: 'customize_ui' },
  open_modal: { type: 'customize_ui' },
  navigate: { type: 'open_tab' },
  go_to_tab: { type: 'open_tab' },
  switch_tab: { type: 'open_tab' },
};

function coerceStringActionItem(rawItem) {
  if (typeof rawItem !== 'string') return rawItem;
  const m = /^\s*([a-z0-9_]+)\s*\(\s*([\s\S]*?)\s*\)\s*;?\s*$/i.exec(rawItem);
  if (!m) return null;
  const type = m[1];
  const arg = m[2].trim();
  if (!arg) return { type, params: {} };
  try {
    const parsed = JSON.parse(arg);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return { type, params: parsed };
    }
  } catch {
    return null;
  }
  return null;
}

function validateActionItem(rawItem, index) {
  const coerced = coerceStringActionItem(rawItem);
  if (!coerced || typeof coerced !== 'object' || Array.isArray(coerced)) return null;
  const rawType = clipStr(coerced.type ?? coerced.action, 48).toLowerCase();
  const alias = ACTION_ALIASES[rawType];
  let type = alias ? alias.type : rawType;
  if (!ACTION_SPECS[type] && (rawType === 'countdown' || rawType === 'start_countdown')) {
    const bag = (coerced.params && typeof coerced.params === 'object') ? coerced.params : coerced;
    type = (bag.date || bag.title) && !bag.minutes && !bag.seconds ? 'create_countdown' : 'start_countdown_timer';
  }
  const spec = ACTION_SPECS[type];
  if (!spec) return null;

  let rawParams = {};
  if (coerced.params && typeof coerced.params === 'object' && !Array.isArray(coerced.params)) {
    rawParams = { ...coerced.params };
  } else {
    rawParams = { ...coerced };
    delete rawParams.type;
    delete rawParams.action;
    delete rawParams.params;
  }
  if (alias && alias.defaults) {
    rawParams = { ...alias.defaults, ...rawParams };
  }

  const normalized = spec.normalize(rawParams);
  if (!normalized) return null;

  const needsConfirm = typeof spec.requiresConfirmation === 'function'
    ? Boolean(spec.requiresConfirmation(normalized))
    : Boolean(spec.requiresConfirmation);

  return {
    id: `act_${index + 1}`,
    type,
    params: normalized,
    label: spec.describe(normalized),
    requiresConfirmation: needsConfirm,
  };
}

function repairMalformedActionJson(text) {
  let out = '';
  let inStr = false;
  let esc = false;
  let braceDepth = 0;
  let bracketDepth = 0;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inStr) {
      out += ch;
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') {
      inStr = true;
      out += ch;
      continue;
    }
    if (ch === '{') {
      braceDepth += 1;
      out += ch;
      continue;
    }
    if (ch === '}') {
      if (braceDepth > 0) {
        braceDepth -= 1;
        out += ch;
      }
      continue;
    }
    if (ch === '[') {
      bracketDepth += 1;
      out += ch;
      continue;
    }
    if (ch === ']') {
      const moreObjectsSoon = /^\s*,\s*\{/.test(text.slice(i + 1));
      if (bracketDepth === 1 && braceDepth > 0 && moreObjectsSoon) {
        out += '}'.repeat(braceDepth);
        braceDepth = 0;
        continue;
      }
      if (bracketDepth === 1 && braceDepth === 0 && moreObjectsSoon) {
        continue;
      }
      if (bracketDepth > 0) {
        bracketDepth -= 1;
        out += ch;
      }
      continue;
    }
    out += ch;
  }

  if (braceDepth > 0) out += '}'.repeat(braceDepth);
  if (bracketDepth > 0) out += ']'.repeat(bracketDepth);
  return out;
}

function parseJsonPayload(snippet) {
  const cleaned = String(snippet || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  if (!cleaned) return null;
  try {
    return JSON.parse(cleaned);
  } catch {
    try {
      return JSON.parse(repairMalformedActionJson(cleaned));
    } catch {
      return null;
    }
  }
}

function extractActions(rawText) {
  const input = String(rawText || '');
  const actions = [];
  const tagRe = /<thalaivar_actions>([\s\S]*?)(?:<\/thalaivar_actions>|$)/gi;

  let match;
  while ((match = tagRe.exec(input)) !== null) {
    if (actions.length >= MAX_ACTIONS_PER_TURN) break;
    const parsed = parseJsonPayload(match[1]);
    const list = Array.isArray(parsed) ? parsed : (parsed && typeof parsed === 'object' ? [parsed] : []);
    for (const item of list) {
      if (actions.length >= MAX_ACTIONS_PER_TURN) break;
      const valid = validateActionItem(item, actions.length);
      if (valid) actions.push(valid);
    }
  }

  return {
    actions,
    cleanedText: stripActionTags(input),
  };
}

function createActionStreamFilter() {
  let pending = '';
  let insideTag = false;
  const openTagLower = '<thalaivar_actions';
  const closeTagLower = '</thalaivar_actions>';

  function trailingPrefixLength(text) {
    const lower = text.toLowerCase();
    const maxLen = Math.min(lower.length, openTagLower.length);
    for (let len = maxLen; len >= 1; len -= 1) {
      if (openTagLower.startsWith(lower.slice(-len))) return len;
    }
    return 0;
  }

  return {
    push(delta) {
      if (!delta) return '';
      pending += String(delta);
      let out = '';

      while (pending.length > 0) {
        const lower = pending.toLowerCase();
        if (!insideTag) {
          const openIdx = lower.indexOf(openTagLower);
          if (openIdx >= 0) {
            out += pending.slice(0, openIdx);
            pending = pending.slice(openIdx);
            insideTag = true;
            continue;
          }
          const keep = trailingPrefixLength(pending);
          if (pending.length > keep) {
            out += pending.slice(0, pending.length - keep);
            pending = pending.slice(pending.length - keep);
          }
          break;
        }

        const closeIdx = lower.indexOf(closeTagLower);
        if (closeIdx >= 0) {
          pending = pending.slice(closeIdx + closeTagLower.length);
          insideTag = false;
          continue;
        }
        if (pending.length > 24576) {
          pending = pending.slice(-closeTagLower.length);
        }
        break;
      }

      return out;
    },

    flush() {
      if (insideTag) {
        pending = '';
        return '';
      }
      const rest = pending;
      pending = '';
      return rest;
    },
  };
}

function isReadOnlyQuery(userMessage) {
  const text = String(userMessage || '').trim();
  if (!text) return false;
  const hasActionVerb = /\b(start|pause|resume|stop|end|reset|edit|change|update|modify|adjust|set|add|create|make|put|deposit|tick|check|uncheck|mark|complete|finish|toggle|reopen|delete|remove|clear|trash|archive|restore|log|record|take|took|restock|block|limit|switch|open|hide|show|pin|unpin|star|unstar|rename|extend|shorten|increase|decrease|top\s*up|spend|spent|bought|paid|play|lap|move)\b/i.test(text);
  if (hasActionVerb) return false;
  return /^\s*(summarise|summarize|summary|review|weekly\s+review|plan\s+(?:my|the)\s+day|what|why|how|which|who|where|when|tell\s+me|explain|compare|am\s+i|are\s+there|do\s+i\s+have|status)\b/i.test(text)
    || /\?\s*$/.test(text);
}

function hasActionIntent(userMessage) {
  const text = String(userMessage || '').trim();
  if (!text || /^\s*remember\b/i.test(text) || isReadOnlyQuery(text)) return false;
  return /\b(start|pause|resume|stop|reset|edit|change|update|modify|adjust|set|add|create|make|put|deposit|tick|check|uncheck|mark|complete|finish|toggle|reopen|delete|remove|clear|trash|archive|restore|log|record|take|took|restock|block|limit|switch|open|hide|show|pin|unpin|star|unstar|rename|extend|shorten|increase|decrease|top\s*up|spend|spent|bought|paid|play|lap|move|pomodoro|countdown|timer|stopwatch|nsdr|susurrus|savings|goal|budget|recurring|habit|task|checklist|note|medicine|book|chapter|course|project|roadmap|phase|timetable|schedule|body\s*fat|weight|waist|neck|milestone|period|theme|wallpaper|sticker|paper|nav|sidebar|modal|scorecard|recap|hub)\b/i.test(text);
}

function buildActionRecoveryMessages({ message, context }) {
  const text = String(message || '').toLowerCase();
  const miniCtx = {};
  if (context && typeof context === 'object') {
    if (context.today) miniCtx.today = context.today;
    if (context.tasks && Array.isArray(context.tasks.pending)) {
      miniCtx.tasks = context.tasks.pending.slice(0, 12).map((t) => ({ id: t.id, text: t.text, date: t.date }));
    }
    if (context.habits && Array.isArray(context.habits.items)) {
      miniCtx.habits = context.habits.items.slice(0, 14).map((h) => ({ id: h.id, label: h.label, doneToday: h.doneToday }));
    }
    if (context.money && Array.isArray(context.money.goals)) {
      miniCtx.goals = context.money.goals.slice(0, 8).map((g) => ({ id: g.id, name: g.name, saved: g.saved, target: g.target }));
    }
    if (context.pomodoro) {
      miniCtx.pomodoro = {
        subjects: context.pomodoro.subjects,
        timer: context.pomodoro.timer,
      };
    }
    if (context.plans) {
      if (Array.isArray(context.plans.checklists)) miniCtx.checklists = context.plans.checklists.slice(0, 5);
      if (Array.isArray(context.plans.countdowns)) miniCtx.countdowns = context.plans.countdowns.slice(0, 5);
    }
    if (context.medicines && Array.isArray(context.medicines.items)) {
      miniCtx.medicines = context.medicines.items.slice(0, 8).map((m) => ({ name: m.name, dose: m.dose }));
    }
    if (context.notes && Array.isArray(context.notes.recent)) {
      miniCtx.notes = context.notes.recent.slice(0, 6).map((n) => ({ id: n.id, title: n.title }));
    }
    if (/\b(book|chapter|upsc|revision|ncert|laxmikant)\b/.test(text) && context.upscBooks) {
      miniCtx.books = context.upscBooks.books;
    }
    if (/\b(course|cs50|harvard|huggingface)\b/.test(text) && context.courses) {
      miniCtx.courses = context.courses.items;
    }
    if (/\b(project)\b/.test(text) && context.projects) {
      miniCtx.projects = context.projects.recent;
    }
    if (/\b(phase|roadmap)\b/.test(text) && context.roadmap) {
      miniCtx.roadmap = context.roadmap.top;
    }
  }

  const domainRules = [
    '- Savings/Money: create_savings_goal(name,target,saved?,pin?,shape?), update_savings_goal(name?,id?,addAmount?,setSaved?,target?,newName?) (deposits pass addAmount only, never setSaved or target unless asked), delete_savings_goal(name?), add_money_transaction(amount,type:expense|income,category?,note?,date?), delete_money_transaction(note?,amount?), set_budget(category,amount), manage_recurring_transaction(action:add|delete,amount?,type?,category?,note?,day?), set_money_settings(currency?,goalShape?,addCategory?).',
    '- Tasks/Habits: add_task(text,date?,time?), toggle_task(id?,text?,done:true|false), edit_task(id?,text?,newText?,date?,time?), delete_task(id?,text?), tick_habit(id?,label?,done:true|false,date?), add_habit(label,days?,time?), edit_habit(id?,label?,newLabel?,days?,time?), mark_all_habits_today().',
    '- Pomodoro/Timers/Countdowns: start_pomodoro(minutes?,mode?:focus|break|long_break,subject?,totalSessions?) (adds new subject automatically), pause_pomodoro(), resume_pomodoro(), stop_pomodoro(), edit_pomodoro(focusMinutes?,breakMinutes?,longBreakMinutes?,remainingMinutes?,mode?,subject?,totalSessions?,sound?), add_pomodoro_subject(name), delete_pomodoro_subject(name), control_nsdr(action:play|pause|toggle|restart), create_countdown(title,date) (for future calendar date/days), update_countdown(title,newTitle?,date?), delete_countdown(title), start_countdown_timer(minutes?,seconds?) (for minute/second countdown), control_countdown_timer(action:pause|resume|reset), control_stopwatch(action:start|pause|resume|lap|reset).',
  ];

  if (/\b(checklist|list|item|plan|highlight|widget|link|hub|scratchpad|dashboard)\b/.test(text)) {
    domainRules.push('- Widgets/Lists/Plans: create_list(title,items), add_list_item(listTitle,text), toggle_list_item(listTitle,itemText,done?), edit_list_item(listTitle,itemText,newText), delete_list_item(listTitle,itemText), delete_list(listTitle), save_dashboard_note(title,note?,append?), create_links_widget(title,links:[{label,url?,tab?,freq?}]), delete_dashboard_widget(title), set_today_plan(plan?,highlight?,appendPlan?), toggle_dashboard_widget(widgetId,visible?), set_hub_notes(text,append?).');
  }
  if (/\b(note|folder|label|archive|restore|trash|med|medicine|pill|dose|restock)\b/.test(text)) {
    domainRules.push('- Notes/Meds: create_note(title?,body?,listStyle?,items?,folder?,labels?), update_note(title?,newTitle?,body?,appendBody?,addItems?,toggleItemText?,folder?,addLabels?,pinned?,starred?,archived?,trashed?), delete_note(title), take_medicine(name?,taken:true), add_medicine(name,dose?,times?,stock?), edit_medicine(name,newName?,dose?,times?,stock?), restock_medicine(name,addStock), delete_medicine(name).');
  }
  if (/\b(book|chapter|revision|course|project|roadmap|phase|timetable|schedule|body|weight|waist|neck|milestone|period|flow|block|limit|site)\b/.test(text)) {
    domainRules.push('- Study/Schedule/Body/Block: toggle_book_chapter(bookTitle,chapter?,done?,status?,nextRevision?), add_book(title,author?,subject?,notes?,chapters?), delete_book(bookTitle), edit_upsc_title(title), set_course_status(title,status,progress?), add_course(title,when?,duration?,link?,status?), edit_course(title,newTitle?,status?,progress?), delete_course(title), update_project(name,status?,log?,createIfMissing?), delete_project(name), add_roadmap_phase(title,dates?,items?), update_roadmap_phase(title,newTitle?,dates?,addItems?), delete_roadmap_phase(title), add_schedule_row(day:mwf|tth|sat|sun,time,subject,tag?), edit_schedule_row(day,matchSubject?,matchTime?,time?,subject?,tag?), delete_schedule_row(day,subject?,time?), log_body_fat(value,date?), log_body_measurement(weight?,waist?,neck?), manage_body_milestone(action:add|update|delete,value,when?,label?), delete_body_log(kind:bodyfat|measurement,date?), log_period_day(date?,period?,flow?,symptoms?,note?), add_blocked_site(domain), set_site_limit(domain,minutes).');
  }
  if (/\b(theme|dark|light|pink|journal|tab|open|nav|sidebar|sticker|paper|color|preset|modal|scorecard|recap|wallpaper|customize|profile|account)\b/.test(text)) {
    domainRules.push('- Appearance/Navigation: set_theme(theme:dark|light|pink|journal), open_tab(tab:dash|tasks|habits|pomo|notes|block|money|upsc|ai|road|sched|body|draw|period|wall), customize_ui(navPosition?:top|bottom|left|right,stickers?:bool,journalPaper?:plain|dots|grid|lines|quote1|quote2,colorPreset?,resetColors?,navShow?,navHide?,openModal?:customize|colors|wallpaper|scorecard|streak|recap|profile|account|plan|habits|hub|pomodoro_subjects).');
  }

  const system = [
    'Convert the user request into M2028 app actions if and only if they explicitly requested changes.',
    'Output ONLY <thalaivar_actions>[{"type":"...","params":{...}}]</thalaivar_actions> with JSON objects inside the array (or <thalaivar_actions>[]</thalaivar_actions>). NEVER output prose, code fences, or function-call strings.',
    'Example: <thalaivar_actions>[{"type":"create_countdown","params":{"title":"6 days, 8 movies","date":"6 days"}}]</thalaivar_actions>',
    ...domainRules,
    `Current state JSON: ${JSON.stringify(miniCtx)}`,
  ].join('\n');

  return [
    { role: 'system', content: system },
    { role: 'user', content: String(message || '') },
  ];
}

module.exports = {
  OPEN_TAG,
  CLOSE_TAG,
  MAX_ACTIONS_PER_TURN,
  ACTION_SPECS,
  ACTION_ALIASES,
  stripActionTags,
  validateActionItem,
  extractActions,
  isReadOnlyQuery,
  hasActionIntent,
  buildActionRecoveryMessages,
  createActionStreamFilter,
};
