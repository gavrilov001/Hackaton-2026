// LiteLLM client. The hackathon models are shared: one request in flight per model.
const queues = new Map<string, Promise<unknown>>()

export function llmPost<T>(path: string, body: object): Promise<T> {
  const form = body instanceof FormData ? body : null
  const model = String(
    form ? form.get('model') : (body as { model?: string }).model,
  )
  const run = async (): Promise<T> => {
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(`${process.env.LITELLM_BASE_URL}/${path}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.LITELLM_API_KEY}`,
          // fetch sets its own type for a form
          ...(form ? {} : { 'Content-Type': 'application/json' }),
        },
        body: form ?? JSON.stringify(body),
        signal: AbortSignal.timeout(300_000),
      })
      if (res.ok) return (await res.json()) as T
      if ((res.status !== 429 && res.status < 500) || attempt === 5) {
        throw new Error(`LiteLLM ${path} failed with ${res.status}`)
      }
      await new Promise((r) => setTimeout(r, 2 ** attempt * 1000))
    }
  }
  const result = (queues.get(model) ?? Promise.resolve()).then(run)
  queues.set(
    model,
    result.catch(() => {}),
  )
  return result
}
