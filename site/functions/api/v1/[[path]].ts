// Cloudflare Pages Function: any other /api/v1/... path answers a JSON 404 instead of the site's HTML.
import { apiError } from '../../../src/data/public-api.ts'

export const onRequestGet = async (): Promise<Response> =>
  apiError(404, 'unknown endpoint: see /openapi.json or /llms.txt')
