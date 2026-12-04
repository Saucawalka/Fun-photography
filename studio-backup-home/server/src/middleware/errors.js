class HttpError extends Error {
  constructor(status, message, fields) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

function errorHandler(err, req, res, _next) {
  if (err.name === 'SequelizeUniqueConstraintError') return res.status(409).json({ error: 'That already exists.' });
  if (err.name === 'SequelizeValidationError') return res.status(400).json({ error: 'Some details are not valid.' });
  const status = err.status || 500;
  if (status >= 500 && !err.status) console.error(err);
  const message = err.type === 'entity.parse.failed' ? 'The request body is not valid JSON.'
    : status >= 500 && !(err instanceof HttpError) ? 'Something went wrong on the server. Try again.' : err.message;
  res.status(status).json({ error: message, fields: err.fields });
}

module.exports = { HttpError, errorHandler };
