// An error with an HTTP status. The error handler in app.js turns it into JSON.
function httpError(message, status) {
  const err = new Error(message);
  err.status = status;
  return err;
}

module.exports = httpError;
