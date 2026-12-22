// Like validate.js, but for the query string. req.query is read-only in Express 5,
// so the parsed values go in req.validQuery.
function validateQuery(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.query);

    if (!result.success) {
      return res.status(400).json({ error: result.error.issues[0].message });
    }

    req.validQuery = result.data;
    next();
  };
}

module.exports = validateQuery;
