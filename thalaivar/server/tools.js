'use strict';

const { ToolError } = require('./errors');

const TOOL_DEFINITIONS = [
  {
    name: 'get_tasks',
    description: 'Read the current M2028 task snapshot that the user chose to share.',
    risk: 'none',
    requiresConfirmation: false,
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    validate() {
      return {};
    },
    run(_args, { context }) {
      if (!context || !context.tasks || typeof context.tasks !== 'object') {
        throw new ToolError('No M2028 task context was provided.', 400, 'no_context');
      }
      return context.tasks;
    },
  },
  {
    name: 'get_habits',
    description: 'Read the current M2028 habit snapshot that the user chose to share.',
    risk: 'none',
    requiresConfirmation: false,
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    validate() {
      return {};
    },
    run(_args, { context }) {
      if (!context || !context.habits || typeof context.habits !== 'object') {
        throw new ToolError('No M2028 habit context was provided.', 400, 'no_context');
      }
      return context.habits;
    },
  },
  {
    name: 'get_focus_stats',
    description: 'Read the current M2028 focus session snapshot that the user chose to share.',
    risk: 'none',
    requiresConfirmation: false,
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    validate() {
      return {};
    },
    run(_args, { context }) {
      if (!context || !context.pomodoro || typeof context.pomodoro !== 'object') {
        throw new ToolError('No M2028 focus context was provided.', 400, 'no_context');
      }
      return context.pomodoro;
    },
  },
  {
    name: 'delete_memory',
    description: 'Delete one saved memory. Requires explicit confirmation.',
    risk: 'medium',
    requiresConfirmation: true,
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Memory UUID.' },
      },
      required: ['id'],
      additionalProperties: false,
    },
    validate(args) {
      const id = String(args && args.id ? args.id : '');
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
        throw new ToolError('A valid memory id is required.', 400, 'invalid_tool_input');
      }
      return { id };
    },
    run({ id }, { db }) {
      if (!db.getMemory(id)) {
        throw new ToolError('Memory not found.', 404, 'not_found');
      }
      db.deleteMemoryRow(id);
      return { deleted: true, id };
    },
  },
];

function listTools() {
  return TOOL_DEFINITIONS.map((tool) => ({
    name: tool.name,
    description: tool.description,
    risk: tool.risk,
    requiresConfirmation: tool.requiresConfirmation,
    inputSchema: tool.inputSchema,
  }));
}

async function executeTool(name, { args, confirm, context, db } = {}) {
  const tool = TOOL_DEFINITIONS.find((entry) => entry.name === name);
  if (!tool) {
    throw new ToolError('Unknown or disallowed tool.', 404, 'tool_not_found');
  }

  if (tool.requiresConfirmation && confirm !== true) {
    throw new ToolError(
      `"${name}" requires explicit confirmation. Resend with confirm: true after the user approves.`,
      403,
      'confirmation_required'
    );
  }

  let safeArgs;
  try {
    safeArgs = tool.validate(args && typeof args === 'object' ? args : {});
  } catch (error) {
    if (db) db.logAudit(`tool.${name}.rejected`, { error: error.message });
    throw error;
  }

  try {
    const result = await tool.run(safeArgs, { context, db });
    if (db) db.logAudit(`tool.${name}`, { args: safeArgs, ok: true });
    return result;
  } catch (error) {
    if (db) db.logAudit(`tool.${name}.failed`, { args: safeArgs, error: error.message });
    throw error;
  }
}

module.exports = { listTools, executeTool, TOOL_DEFINITIONS };
