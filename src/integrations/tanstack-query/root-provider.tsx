import { QueryClient } from '@tanstack/react-query'

export function getContext() {
  // data stays fresh for a while, so moving between pages does not reload it
  // (actions invalidate it right away)
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: 30_000 } },
  })

  return {
    queryClient,
  }
}
export default function TanstackQueryProvider() {}
