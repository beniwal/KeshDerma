import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { ApiResult } from '@keshderma/shared'
import { api } from './api'

/** Data hooks over the API client. Query keys are [path, query], so a change can refresh by path prefix. */
type Query = Record<string, string | number | boolean | null | undefined>

export function useApi<T, M = undefined>(path: string | null, query?: Query, opts: { open?: boolean } = {}) {
  return useQuery<ApiResult<T, M>>({
    queryKey: [path, query ?? {}],
    queryFn: () => (opts.open ? api.open<T>('GET', path!, { query }) : api.get<T, M>(path!, query)) as Promise<ApiResult<T, M>>,
    enabled: Boolean(path),
    placeholderData: keepPreviousData,
  })
}

export function useAction<I, O>(fn: (input: I) => Promise<ApiResult<O>>, refresh: string[]) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: () =>
      qc.invalidateQueries({ predicate: (q) => typeof q.queryKey[0] === 'string' && refresh.some((p) => (q.queryKey[0] as string).startsWith(p)) }),
  })
}
