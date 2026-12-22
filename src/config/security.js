const { STORAGE_DRIVER, S3_BUCKET, AWS_REGION, CORS_ORIGINS = '' } = process.env;

// Other websites that may call our API, e.g. "https://a.com,https://b.com". Empty = only our own site.
const allowedOrigins = CORS_ORIGINS.split(',').map((origin) => origin.trim()).filter(Boolean);

const imageSources = ["'self'", 'data:'];
if (STORAGE_DRIVER === 's3') imageSources.push(`https://${S3_BUCKET}.s3.${AWS_REGION}.amazonaws.com`);

// Content-Security-Policy tells the browser where scripts, images etc. may come from.
// These two change helmet's defaults, the rest stays.
const helmetOptions = {
  contentSecurityPolicy: {
    directives: {
      'img-src': imageSources,
      'upgrade-insecure-requests': null, // off: it would force https, and locally we only have http
    },
  },
};

module.exports = { allowedOrigins, helmetOptions };
