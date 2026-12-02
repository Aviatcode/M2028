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

function normDate(value) {
  if (value === null) return null;
  const s = clipStr(value, 24).toLowerCase();
  if (!s) return undefined;
  if (s === 'today' || s === 'tomorrow') return s;
  if (ISO_DATE_RE.test(s)) return s;
  return undefined;
}

function normTime(value) {
  if (value === null) return null;
  const s = clipStr(value, 16);
  if (!s) return undefined;
  const m = TIME_24_RE.exec(s);
  if (!m) return undefined;
  return `${String(Number(m[1])).padStart(2, '0')}:${m[2]}`;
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

  tick_habit: {
    requiresConfirmation: false,
    normalize(p) {
      const id = clipStr(p.id, 60);
      const label = clipStr(p.label ?? p.name ?? p.title, 80);
      if (!id && !label) return null;
      const done = toBool(p.done);
      return {
        ...(id ? { id } : {}),
        ...(label ? { label } : {}),
        ...(done !== undefined ? { done } : {}),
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
      return { label, days };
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
      if ((!id && !label) || (!newLabel && !days)) return null;
      return {
        ...(id ? { id } : {}),
        ...(label ? { label } : {}),
        ...(newLabel ? { newLabel } : {}),
        ...(days ? { days } : {}),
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
      return { title, date };
    },
    describe: (p) => `Add countdown "${p.title}" (${p.date})`,
  },

  set_today_plan: {
    requiresConfirmation: false,
    normalize(p) {
      const plan = p.plan !== undefined ? clipBody(p.plan, 800) : undefined;
      const highlight = p.highlight !== undefined ? clipBody(p.highlight, 800) : undefined;
      if (plan === undefined && highlight === undefined) return null;
      return {
        ...(plan !== undefined ? { plan } : {}),
        ...(highlight !== undefined ? { highlight } : {}),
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
      const pinned = toBool(p.pinned);
      if (pinned !== undefined) out.pinned = pinned;
      const starred = toBool(p.starred);
      if (starred !== undefined) out.starred = starred;

      const hasMutation = out.newTitle || out.body !== undefined || out.appendBody !== undefined
        || (out.addItems && out.addItems.length) || out.toggleItemText
        || out.pinned !== undefined || out.starred !== undefined;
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
      if ((!id && !title) || !VALID_COURSE_STATUS.has(status)) return null;
      return { ...(id ? { id } : {}), ...(title ? { title } : {}), status };
    },
    describe: (p) => `Set course "${p.title || p.id}" to ${p.status}`,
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
      return {
        ...(bookId ? { bookId } : {}),
        ...(bookTitle ? { bookTitle } : {}),
        ...(chStr ? { chapter: chStr } : {}),
        ...(done !== undefined ? { done } : {}),
      };
    },
    describe: (p) => `Update UPSC book chapter${p.bookTitle ? ` (${p.bookTitle})` : ''}`,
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
  add_checklist: { type: 'create_list' },
  create_checklist: { type: 'create_list' },
  new_list: { type: 'create_list' },
  new_note: { type: 'create_note' },
  add_note: { type: 'create_note' },
  edit_note: { type: 'update_note' },
  add_transaction: { type: 'add_money_transaction' },
  log_transaction: { type: 'add_money_transaction' },
  add_expense: { type: 'add_money_transaction', defaults: { type: 'expense' } },
  log_expense: { type: 'add_money_transaction', defaults: { type: 'expense' } },
  add_income: { type: 'add_money_transaction', defaults: { type: 'income' } },
  log_income: { type: 'add_money_transaction', defaults: { type: 'income' } },
  switch_theme: { type: 'set_theme' },
  change_theme: { type: 'set_theme' },
  navigate: { type: 'open_tab' },
  go_to_tab: { type: 'open_tab' },
  switch_tab: { type: 'open_tab' },
};

function validateActionItem(rawItem, index) {
  if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) return null;
  const rawType = clipStr(rawItem.type ?? rawItem.action, 48).toLowerCase();
  const alias = ACTION_ALIASES[rawType];
  const type = alias ? alias.type : rawType;
  const spec = ACTION_SPECS[type];
  if (!spec) return null;

  let rawParams = {};
  if (rawItem.params && typeof rawItem.params === 'object' && !Array.isArray(rawItem.params)) {
    rawParams = { ...rawItem.params };
  } else {
    rawParams = { ...rawItem };
    delete rawParams.type;
    delete rawParams.action;
    delete rawParams.params;
  }
  if (alias && alias.defaults) {
    rawParams = { ...alias.defaults, ...rawParams };
  }

  const normalized = spec.normalize(rawParams);
  if (!normalized) return null;

  return {
    id: `act_${index + 1}`,
    type,
    params: normalized,
    label: spec.describe(normalized),
    requiresConfirmation: Boolean(spec.requiresConfirmation),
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
  const hasActionVerb = /\b(start|pause|resume|stop|end|reset|edit|change|update|modify|adjust|set|add|create|make|put|deposit|tick|check|uncheck|mark|complete|finish|toggle|reopen|delete|remove|clear|trash|log|record|take|took|restock|block|limit|switch|open|hide|show|pin|unpin|star|unstar|rename|extend|shorten|increase|decrease|top\s*up|spend|spent|bought|paid)\b/i.test(text);
  if (hasActionVerb) return false;
  return /^\s*(summarise|summarize|summary|review|weekly\s+review|plan\s+(?:my|the)\s+day|what|why|how|which|who|where|when|tell\s+me|explain|compare|am\s+i|are\s+there|do\s+i\s+have|status)\b/i.test(text)
    || /\?\s*$/.test(text);
}

function hasActionIntent(userMessage) {
  const text = String(userMessage || '').trim();
  if (!text || /^\s*remember\b/i.test(text) || isReadOnlyQuery(text)) return false;
  return /\b(start|pause|resume|stop|reset|edit|change|update|modify|adjust|set|add|create|make|put|deposit|tick|check|uncheck|mark|complete|finish|toggle|reopen|delete|remove|clear|trash|log|record|take|took|restock|block|limit|switch|open|rename|extend|shorten|increase|decrease|top\s*up|spend|spent|bought|paid|pomodoro|savings|goal)\b/i.test(text);
}

function buildActionRecoveryMessages({ message, context }) {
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
      miniCtx.pomodoro = context.pomodoro.timer || context.pomodoro;
    }
    if (context.plans && Array.isArray(context.plans.checklists)) {
      miniCtx.checklists = context.plans.checklists.slice(0, 6);
    }
    if (context.medicines && Array.isArray(context.medicines.items)) {
      miniCtx.medicines = context.medicines.items.slice(0, 8).map((m) => ({ name: m.name, dose: m.dose }));
    }
    if (context.notes && Array.isArray(context.notes.recent)) {
      miniCtx.notes = context.notes.recent.slice(0, 6).map((n) => ({ id: n.id, title: n.title }));
    }
  }

  const system = [
    'Convert the user request into M2028 app actions if and only if they explicitly requested changes.',
    'Output ONLY <thalaivar_actions>[...]</thalaivar_actions> with a valid JSON array (or <thalaivar_actions>[]</thalaivar_actions> if no app mutation is requested). No prose.',
    'Rules:',
    '- Add money to savings goal: {"type":"update_savings_goal","params":{"name":"<goal>","addAmount":<number>}} (never include setSaved or target unless asked to replace/change target).',
    '- Create savings goal: {"type":"create_savings_goal","params":{"name":"...","target":<number>,"saved":<number>}}',
    '- Task add/complete/delete: add_task(text,date?,time?), toggle_task(id?,text?,done:true|false), edit_task(id?,text?,newText?,date?,time?), delete_task(id?,text?)',
    '- Habit tick/add: tick_habit(id?,label?,done:true|false), add_habit(label,days?), mark_all_habits_today()',
    '- Pomodoro: start_pomodoro(minutes?,mode?,subject?), pause_pomodoro(), resume_pomodoro(), stop_pomodoro(), edit_pomodoro(focusMinutes?,breakMinutes?,subject?)',
    '- Checklists/Plans/Notes/Meds/Money/UI: create_list(title,items), add_list_item(listTitle,text), toggle_list_item(listTitle,itemText,done?), set_today_plan(plan?,highlight?), create_note(title?,body?,listStyle?,items?), update_note(...), take_medicine(name?,taken:true), add_money_transaction(amount,type,category?,note?), set_theme(theme), open_tab(tab).',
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
