// Cloudflare Pages Function: GET /api/v1/holders. What holding $STOCKPIT adds, live and planned, as data.
import { apiJson, holdersBody } from '../../../src/data/public-api.ts'

export const onRequestGet = async (): Promise<Response> => apiJson(200, holdersBody())
