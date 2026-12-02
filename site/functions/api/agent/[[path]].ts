// Cloudflare Pages Function: /api/agent/* ("Run on its own") goes, unchanged, to the stockpit-agent Worker over a
// service binding, so the browser only ever calls the site's own origin.
type Env = { AGENT: { fetch(req: Request): Promise<Response> } }

export const onRequest = (ctx: { request: Request; env: Env }): Promise<Response> => ctx.env.AGENT.fetch(ctx.request)
