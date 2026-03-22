import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from './client'
import type { Customer, CustomerInput, EntryInput, EntryOut, RateChart, WeekReport } from './types'

const keys = {
  customers: ['customers'] as const,
  rateChart: ['rateChart'] as const,
  entries: (date: string, session?: string) => ['entries', date, session] as const,
  week: (customerId?: number, endDate?: string) => ['week', customerId, endDate] as const,
}

export const useCustomers = () =>
  useQuery({
    queryKey: keys.customers,
    queryFn: async () => {
      const res = await api.get<Customer[]>('/customers')
      return res.data
    },
  })

export const useCreateCustomer = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (payload: CustomerInput) => {
      const res = await api.post<Customer>('/customers', payload)
      return res.data
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.customers }),
  })
}

export const useEntries = (date: string, session?: string) =>
  useQuery({
    queryKey: keys.entries(date, session),
    queryFn: async () => {
      const res = await api.get<EntryOut[]>('/entries', { params: { date, session } })
      return res.data
    },
    enabled: Boolean(date),
  })

export const useCreateEntry = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (payload: EntryInput) => {
      const res = await api.post<EntryOut>('/entries', payload)
      return res.data
    },
    onSuccess: (_data, variables) => {
      qc.invalidateQueries({ queryKey: keys.entries(variables.date, variables.session) })
      qc.invalidateQueries({ queryKey: keys.week(variables.customer_id, variables.date) })
    },
  })
}

export const useWeekReport = (customerId?: number, endDate?: string) =>
  useQuery({
    queryKey: keys.week(customerId, endDate),
    queryFn: async () => {
      const res = await api.get<WeekReport>('/reports/week', {
        params: { customer_id: customerId, end_date: endDate },
      })
      return res.data
    },
    enabled: Boolean(customerId && endDate),
  })

export const useRateChart = () =>
  useQuery({
    queryKey: keys.rateChart,
    queryFn: async () => {
      const res = await api.get<RateChart[]>('/rate-chart')
      return res.data
    },
  })

export const useCreateRate = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (payload: Omit<RateChart, 'id'>) => {
      const res = await api.post<RateChart>('/rate-chart', payload)
      return res.data
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.rateChart }),
  })
}

export const useDeleteRate = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: number) => {
      await api.delete(`/rate-chart/${id}`)
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.rateChart }),
  })
}
