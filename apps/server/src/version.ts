// Set by the image build: the release version for a tag (1.0.0), otherwise the commit (sha-1a2b3c4).
// Shown by GET /api/v1/health. Running from a checkout it is "dev".
export const VERSION = process.env.MANTADO_VERSION || 'dev';
