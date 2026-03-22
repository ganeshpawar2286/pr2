// Shared TypeScript types for all platforms (Web, Mobile, Desktop)
// Used by: React Web, React Native Mobile, Electron Desktop

export type Session = 'morning' | 'evening'

export interface Customer {
  id: number
  name: string
  contact?: string | null
  rate_per_liter: number
  active: boolean
}

export interface CustomerInput {
  name: string
  contact?: string
  rate_per_liter: number
}

export interface EntryInput {
  customer_id: number
  date: string
  session: Session
  liters: number
  fat?: number
}

export interface EntryOut {
  id: number
  customer_id: number
  customer_name: string
  date: string
  session: Session
  liters: number
  fat?: number
  amount: number
}

export interface WeekDay {
  date: string
  session: Session
  liters: number
  fat?: number
  amount: number
}

export interface WeekReport {
  customer_id: number
  customer_name: string
  week_start: string
  week_end: string
  items: WeekDay[]
  total_liters: number
  total_amount: number
}

export interface RateChart {
  id?: number
  fat_value: number
  rate: number
}
