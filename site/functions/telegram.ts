// Cloudflare Pages Function: Telegram's webhook for @stockpitai_bot goes, unchanged (secret header included), to the
// stockpit-agent Worker over a service binding. The Worker checks the secret.
type Env = { AGENT: { fetch(req: Request): Promise<Response> } }

export const onRequest = (ctx: { request: Request; env: Env }): Promise<Response> => ctx.env.AGENT.fetch(ctx.request)
