// Validate req.body against a Zod schema; replaces body with parsed/typed data.
export const validate = (schema) => (req, res, next) => {
  const result = schema.safeParse(req.body);
  if (!result.success) {
    return res.status(400).json({ error: 'Invalid input', details: result.error.issues });
  }
  req.body = result.data;
  next();
};
