import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { ApiResult } from '@keshderma/shared'
import { api } from './api'

/** Data hooks over the API client. Query keys are [path, query], so a change can refresh by path prefix. */
export const STAFF = '/api/v1/staff'

type Query = Record<string, string | number | boolean | null | undefined>

/** GET a staff endpoint. Pass null as the path to wait (e.g. until an id is known). */
export function useApi<T, M = undefined>(path: string | null, query?: Query) {
  return useQuery<ApiResult<T, M>>({
    queryKey: [path, query ?? {}],
    queryFn: () => api.get<T, M>(path!, query),
    enabled: Boolean(path),
    placeholderData: keepPreviousData,
  })
}

/**
 * A change (POST/PUT/PATCH/DELETE). Afterwards, everything cached under the given path prefixes is
 * refreshed (e.g. the appointment, the list and the dashboard after "Mark arrived").
 */
export function useAction<I, O>(fn: (input: I) => Promise<ApiResult<O>>, refresh: string[]) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: () =>
      qc.invalidateQueries({
        predicate: (q) => typeof q.queryKey[0] === 'string' && refresh.some((p) => (q.queryKey[0] as string).startsWith(p)),
      }),
  })
}
