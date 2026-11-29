'use strict';

class HttpError extends Error {
  constructor(status, message, code = 'bad_request') {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
    this.expose = true;
  }
}

class ProviderError extends HttpError {
  constructor(message, { code = 'provider_error', status = 502, cause } = {}) {
    super(status, message, code);
    this.name = 'ProviderError';
    if (cause) this.cause = cause;
  }
}

class ToolError extends HttpError {
  constructor(message, status = 400, code = 'tool_error') {
    super(status, message, code);
    this.name = 'ToolError';
  }
}

function httpError(status, message, code) {
  return new HttpError(status, message, code);
}

module.exports = { HttpError, ProviderError, ToolError, httpError };
