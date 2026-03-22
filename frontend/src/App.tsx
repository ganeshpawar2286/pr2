import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { format } from 'date-fns'
import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import {
  useCreateCustomer,
  useCreateEntry,
  useCreateRate,
  useCustomers,
  useDeleteRate,
  useEntries,
  useRateChart,
  useWeekReport,
} from './api/hooks'
import type { Session, WeekReport } from './api/types'
import './App.css'
import splashLogo from './assets/splash-logo (2).png'

const queryClient = new QueryClient()

void useCustomers
void useEntries
void useWeekReport

const triggerPrintSheet = (sheetSelector: string) => {
  const sheet = document.querySelector(sheetSelector) as HTMLElement | null
  if (!sheet) {
    window.print()
    return
  }

  const printWindow = window.open('', '_blank', 'width=900,height=700')
  if (!printWindow) return

  const styleTags = Array.from(document.querySelectorAll('style, link[rel="stylesheet"]'))
    .map((node) => node.outerHTML)
    .join('\n')

  printWindow.document.write(`
    <!doctype html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>Bill Print</title>
        ${styleTags}
        <style>
          @page { margin: 8mm; }
          body { margin: 0; padding: 16px; background: #ffffff; }
          .receipt-print { display: none !important; }
        </style>
      </head>
      <body>${sheet.outerHTML}</body>
    </html>
  `)

  printWindow.document.close()
  printWindow.focus()

  window.setTimeout(() => {
    printWindow.print()
    printWindow.close()
  }, 150)
}

const triggerPrintMarkup = (title: string, markup: string) => {
  const printWindow = window.open('', '_blank', 'width=900,height=700')
  if (!printWindow) return

  const styleTags = Array.from(document.querySelectorAll('style, link[rel="stylesheet"]'))
    .map((node) => node.outerHTML)
    .join('\n')

  printWindow.document.write(`
    <!doctype html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>${title}</title>
        ${styleTags}
        <style>
          @page { margin: 10mm; }
          body { margin: 0; padding: 16px; background: #ffffff; }
          .receipt-print { display: none !important; }
        </style>
      </head>
      <body>${markup}</body>
    </html>
  `)

  printWindow.document.close()
  printWindow.focus()

  window.setTimeout(() => {
    printWindow.print()
    printWindow.close()
  }, 150)
}

interface AdminCustomer {
  id: string
  customerCode: string
  name: string
  mobile: string
  password: string
  cowRate: number
  buffaloRate: number
}

interface DailyBillConfig {
  customerCode: string
  date: string
  session: Session
  cowLiters: number
  buffaloLiters: number
  cowFat: number
  buffaloFat: number
  cowAmount: number
  buffaloAmount: number
}

const STORAGE_KEYS = {
  customers: 'admin_customers',
  dailyConfigs: 'admin_daily_bill_configs',
} as const

const DEFAULT_COW_RATE = 40
const DEFAULT_BUFFALO_RATE = 42.5
const calculateRateFromFat = (fat: number, rateAtTenFat: number) => (fat * rateAtTenFat) / 10
const keepDigitsOnly = (value: string) => value.replace(/\D/g, '')

const roundToTwo = (value: number) => Math.round(value * 100) / 100
const truncateToOneDecimal = (value: number) => (Math.trunc(value * 10) / 10).toFixed(1)

const getDailyConfigKey = (entry: Pick<DailyBillConfig, 'customerCode' | 'date' | 'session'>) =>
  `${entry.customerCode}__${entry.date}__${entry.session}`

const normalizeDailyBillConfigs = (configs: DailyBillConfig[]) => {
  const uniqueEntries = new Map<string, DailyBillConfig>()

  configs.forEach((entry) => {
    uniqueEntries.set(getDailyConfigKey(entry), entry)
  })

  return Array.from(uniqueEntries.values())
}

const parseDisplayDate = (value: string) => {
  const [day, month, year] = value.split('/').map(Number)
  return new Date(year, month - 1, day)
}

const compareDisplayDate = (left: string, right: string) => parseDisplayDate(left).getTime() - parseDisplayDate(right).getTime()

const buildSevenDayPeriodsFromDates = (dates: string[]) => {
  if (dates.length === 0) return [] as Array<{ from: string; to: string }>

  const sortedUniqueDates = Array.from(new Set(dates)).sort(compareDisplayDate)
  const firstDate = parseDisplayDate(sortedUniqueDates[0])
  const lastDate = parseDisplayDate(sortedUniqueDates[sortedUniqueDates.length - 1])

  const periods: Array<{ from: string; to: string }> = []
  const getSaturdayOnOrBefore = (value: Date) => {
    const saturday = new Date(value.getFullYear(), value.getMonth(), value.getDate())
    const daysSinceSaturday = (saturday.getDay() - 6 + 7) % 7
    saturday.setDate(saturday.getDate() - daysSinceSaturday)
    return saturday
  }

  let weekStart = getSaturdayOnOrBefore(firstDate)
  const lastWeekStart = getSaturdayOnOrBefore(lastDate)

  while (weekStart.getTime() <= lastWeekStart.getTime()) {
    const periodStart = new Date(weekStart)
    const periodEnd = new Date(weekStart)
    periodEnd.setDate(periodEnd.getDate() + 6)

    periods.push({
      from: format(periodStart, 'dd/MM/yyyy'),
      to: format(periodEnd, 'dd/MM/yyyy'),
    })

    weekStart.setDate(weekStart.getDate() + 7)
  }

  return periods
}

const getWeeklyTotalsFromDaily = (customerCode: string, from: string, to: string) => {
  const fromValue = parseDisplayDate(from).getTime()
  const toValue = parseDisplayDate(to).getTime()

  return readDailyBillConfigs()
    .filter((entry) => {
      if (entry.customerCode !== customerCode) return false
      const entryValue = parseDisplayDate(entry.date).getTime()
      return entryValue >= fromValue && entryValue <= toValue
    })
    .reduce(
      (totals, entry) => ({
        cowLiters: totals.cowLiters + entry.cowLiters,
        buffaloLiters: totals.buffaloLiters + entry.buffaloLiters,
        cowAmount: totals.cowAmount + entry.cowAmount,
        buffaloAmount: totals.buffaloAmount + entry.buffaloAmount,
      }),
      { cowLiters: 0, buffaloLiters: 0, cowAmount: 0, buffaloAmount: 0 },
    )
}

const readStorage = <T,>(key: string, fallback: T): T => {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return fallback
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

const writeStorage = (key: string, value: unknown) => {
  localStorage.setItem(key, JSON.stringify(value))
}

const readAdminCustomers = () => {
  const customers = readStorage<Array<Partial<AdminCustomer>>>(STORAGE_KEYS.customers, [])
  const normalized = customers.map((customer) => ({
    id: String(customer.id ?? Date.now()),
    customerCode: String(customer.customerCode ?? ''),
    name: String(customer.name ?? ''),
    mobile: keepDigitsOnly(String(customer.mobile ?? '')),
    password: String(customer.password ?? ''),
    cowRate: Number(customer.cowRate) > 0 ? Number(customer.cowRate) : DEFAULT_COW_RATE,
    buffaloRate: Number(customer.buffaloRate) > 0 ? Number(customer.buffaloRate) : DEFAULT_BUFFALO_RATE,
  }))

  const needsWrite = customers.some((customer) => customer.cowRate == null || customer.buffaloRate == null)
  if (needsWrite) {
    writeStorage(STORAGE_KEYS.customers, normalized)
  }

  return normalized
}

const writeAdminCustomers = (customers: AdminCustomer[]) => {
  writeStorage(STORAGE_KEYS.customers, customers)
}

const readDailyBillConfigs = () => {
  const configs = readStorage<DailyBillConfig[]>(STORAGE_KEYS.dailyConfigs, [])
  const normalized = normalizeDailyBillConfigs(configs)

  if (normalized.length !== configs.length) {
    writeStorage(STORAGE_KEYS.dailyConfigs, normalized)
  }

  return normalized
}

const writeDailyBillConfigs = (configs: DailyBillConfig[]) => {
  writeStorage(STORAGE_KEYS.dailyConfigs, normalizeDailyBillConfigs(configs))
}

const generateCustomerCode = (customers: AdminCustomer[]) => {
  const maxCode = customers.reduce((maxValue, customer) => {
    const numeric = Number(customer.customerCode.replace(/\D/g, ''))
    if (!Number.isFinite(numeric)) return maxValue
    return numeric > maxValue ? numeric : maxValue
  }, 1000)

  return `C${maxCode + 1}`
}

const getDailyBillConfig = (customerCode: string, date: string, session: Session) =>
  readDailyBillConfigs().find((entry) => entry.customerCode === customerCode && entry.date === date && entry.session === session)

const ADMIN_ACCOUNT_KEY = 'dairy_admin_account'
const DEFAULT_ADMIN_ACCOUNT = { mobile: '9999999999', password: 'admin123' }
const readAdminAccount = () => readStorage<{ mobile: string; password: string }>(ADMIN_ACCOUNT_KEY, DEFAULT_ADMIN_ACCOUNT)
const writeAdminAccount = (account: { mobile: string; password: string }) => writeStorage(ADMIN_ACCOUNT_KEY, account)

export default function App() {
  const [showEntrance, setShowEntrance] = useState(true)
  const [mobileNumber, setMobileNumber] = useState('')
  const [activeCustomer, setActiveCustomer] = useState<AdminCustomer | null>(() => {
    const mobile = keepDigitsOnly(localStorage.getItem('account_mobile') ?? '')
    if (!mobile) return null
    return readAdminCustomers().find((item) => item.mobile === mobile) ?? null
  })
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [isAdminMode, setIsAdminMode] = useState(false)
  const [loginStep, setLoginStep] = useState<'mobile' | 'password'>('mobile')

  useEffect(() => {
    const timer = window.setTimeout(() => setShowEntrance(false), 6000)
    return () => window.clearTimeout(timer)
  }, [])

  const handleMobileContinue = (mobile: string) => {
    const normalized = keepDigitsOnly(mobile.trim())
    if (!normalized) return
    setMobileNumber(normalized)
    setLoginStep('password')
  }

  const handlePasswordContinue = (enteredPassword: string) => {
    const mobile = keepDigitsOnly(mobileNumber.trim())
    if (!mobile) {
      setLoginStep('mobile')
      return
    }

    const adminAccount = readAdminAccount()
    if (mobile === adminAccount.mobile.trim() && enteredPassword.trim() === adminAccount.password.trim()) {
      setIsAdminMode(true)
      setIsAuthenticated(true)
      return
    }

    const customers = readAdminCustomers()
    const matchedCustomer = customers.find((item) => item.mobile === mobile)

    if (customers.length > 0) {
      if (!matchedCustomer) {
        window.alert('Customer not found. Please contact admin.')
        return
      }

      if (matchedCustomer.password !== enteredPassword.trim()) {
        window.alert('Invalid password for this mobile number.')
        return
      }
    }

    localStorage.setItem('account_mobile', mobile)
    if (matchedCustomer) {
      localStorage.setItem('account_customer_code', matchedCustomer.customerCode)
      localStorage.setItem('account_customer_name', matchedCustomer.name)
      setActiveCustomer(matchedCustomer)
    } else {
      localStorage.removeItem('account_customer_code')
      localStorage.removeItem('account_customer_name')
      setActiveCustomer(null)
    }

    setIsAuthenticated(true)
  }

  return (
    <QueryClientProvider client={queryClient}>
      {showEntrance ? (
        <EntranceSplash />
      ) : isAuthenticated ? (
        isAdminMode ? (
          <AdminDashboard
            onLogout={() => {
              setIsAdminMode(false)
              setIsAuthenticated(false)
              setLoginStep('mobile')
            }}
          />
        ) : (
          <Dashboard activeCustomer={activeCustomer} onCustomerChange={setActiveCustomer} />
        )
      ) : loginStep === 'mobile' ? (
        <AccountMobileScreen initialValue={mobileNumber} onContinue={handleMobileContinue} />
      ) : (
        <PasswordScreen
          mobileNumber={mobileNumber}
          onBack={() => setLoginStep('mobile')}
          onContinue={handlePasswordContinue}
        />
      )}
    </QueryClientProvider>
  )
}

function EntranceSplash() {
  return (
    <div className="entrance-screen" aria-label="Shri Datt Milk start page">
      <div className="entrance-panel">
        <div className="entrance-circle">
          <img src={splashLogo} alt="Shri Datt Milk logo" className="entrance-logo" />
        </div>
        <p className="entrance-title">Shri Datt Milk</p>
      </div>
    </div>
  )
}

function AccountMobileScreen({
  initialValue,
  onContinue,
}: {
  initialValue: string
  onContinue: (mobile: string) => void
}) {
  const [mobile, setMobile] = useState(keepDigitsOnly(initialValue))

  const submit = (e: FormEvent) => {
    e.preventDefault()
    onContinue(mobile)
  }

  return (
    <div className="account-screen">
      <div className="account-panel">
        <form onSubmit={submit} className="account-form">
          <label className="account-field">
            <span className="account-phone">☎</span>
            <input
              type="tel"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={10}
              placeholder="Enter mobile number"
              value={mobile}
              onChange={(e) => setMobile(keepDigitsOnly(e.target.value))}
              required
            />
          </label>
          <button type="submit" className="account-next">
            NEXT
          </button>
        </form>
      </div>
    </div>
  )
}

function PasswordScreen({
  mobileNumber,
  onBack,
  onContinue,
}: {
  mobileNumber: string
  onBack: () => void
  onContinue: (password: string) => void
}) {
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!password.trim()) return
    onContinue(password)
  }

  return (
    <div className="account-screen">
      <div className="account-panel">
        <p className="account-mobile-label">{mobileNumber}</p>
        <form onSubmit={submit} className="account-form">
          <label className="account-field password-field">
            <span className="account-phone">🔒</span>
            <input
              type={showPassword ? 'text' : 'password'}
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <button
              type="button"
              className="password-toggle"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              onClick={() => setShowPassword((value) => !value)}
            >
              {showPassword ? '🙈' : '👁'}
            </button>
          </label>
          <button type="submit" className="account-next">
            LOGIN
          </button>
          <button type="button" className="account-link" onClick={onBack}>
         change mobile number
          </button>
        </form>
      </div>
    </div>
  )
}

function AdminDashboard({ onLogout }: { onLogout: () => void }) {
  const [showSidebar, setShowSidebar] = useState(false)
  return (
    <div className="blank-page app-shell">
      <div className="dairy-header">
        <button className="hamburger-btn" type="button" aria-label="Open menu" onClick={() => setShowSidebar((v) => !v)}>
          ☰
        </button>
        <span className="dairy-name">Shri Datt Milk — Admin</span>
      </div>
      <main className="content-empty">
        <AdminPage
          onDataChange={() => {}}
          showSidebar={showSidebar}
          onCloseSidebar={() => setShowSidebar(false)}
          onLogout={onLogout}
        />
      </main>
    </div>
  )
}

function Dashboard({
  activeCustomer,
  onCustomerChange,
}: {
  activeCustomer: AdminCustomer | null
  onCustomerChange: (customer: AdminCustomer | null) => void
}) {
  const [activeBottomTab, setActiveBottomTab] = useState<'home' | 'account' | 'contact'>('home')
  const [subPage, setSubPage] = useState<'account' | 'change-password' | 'change-mobile' | 'change-comobile'>('account')
  const [homePage, setHomePage] = useState<'tiles' | 'daily-milk' | 'daily-detail' | 'weekly-bill' | 'weekly-detail'>('tiles')
  const [selectedDailyItem, setSelectedDailyItem] = useState<DailyMilkItem | null>(null)
  const [selectedWeeklyPeriod, setSelectedWeeklyPeriod] = useState<WeeklyBillPeriod | null>(null)
  const [dataVersion] = useState(0)

  const goToAccount = () => setSubPage('account')

  const showHomeSubPage = activeBottomTab === 'home' && homePage !== 'tiles'

  return (
    <div className="blank-page app-shell">
      <div className="dairy-header" aria-label="Dairy name header">
        {(subPage !== 'account' && activeBottomTab === 'account') || showHomeSubPage ? (
          <button
            className="sub-back"
            type="button"
            onClick={() => {
              if (activeBottomTab === 'home') {
                if (homePage === 'daily-detail') {
                  setHomePage('daily-milk')
                } else if (homePage === 'weekly-detail') {
                  setHomePage('weekly-bill')
                } else {
                  setHomePage('tiles')
                }
              } else {
                setSubPage('account')
              }
            }}
          >
            ←
          </button>
        ) : null}
        {activeBottomTab === 'home' && homePage === 'daily-milk' ? (
          <span className="dairy-name">Daily Milk Collection</span>
        ) : activeBottomTab === 'home' && homePage === 'daily-detail' ? (
          <span className="dairy-name">Milk Receipt Details</span>
        ) : activeBottomTab === 'home' && (homePage === 'weekly-bill' || homePage === 'weekly-detail') ? (
          <span className="dairy-name">Weekly Bill Recept</span>
        ) : (
          <>
            <span className="dairy-icon">💧</span>
            <span className="dairy-name">Shri Datt Milk</span>
          </>
        )}
      </div>

      {activeBottomTab === 'home' && homePage === 'tiles' ? (
        <header className="top-options">
          <button className="top-option active" type="button" onClick={() => setHomePage('daily-milk')}>
            <span className="top-option-icon" aria-hidden="true">
              🧾
            </span>
            <span className="top-option-label">Daily Milk</span>
          </button>
          <button className="top-option" type="button" onClick={() => setHomePage('weekly-bill')}>
            <span className="top-option-icon" aria-hidden="true">
              🪙
            </span>
            <span className="top-option-label">Weekly Bill Recept</span>
          </button>
        </header>
      ) : null}

      <main className="content-empty" aria-label="Main content area">
        {activeBottomTab === 'home' && homePage === 'daily-milk' ? (
          <DailyMilkPage
            customer={activeCustomer}
            dataVersion={dataVersion}
            onOpenDetail={(item) => {
              setSelectedDailyItem(item)
              setHomePage('daily-detail')
            }}
          />
        ) : null}
        {activeBottomTab === 'home' && homePage === 'daily-detail' && selectedDailyItem ? (
          <DailyMilkDetailPage item={selectedDailyItem} customer={activeCustomer} dataVersion={dataVersion} />
        ) : null}
        {activeBottomTab === 'home' && homePage === 'weekly-bill' ? (
          <WeeklyBillPage
            customer={activeCustomer}
            onOpenDetail={(period) => {
              setSelectedWeeklyPeriod(period)
              setHomePage('weekly-detail')
            }}
          />
        ) : null}
        {activeBottomTab === 'home' && homePage === 'weekly-detail' && selectedWeeklyPeriod ? (
          <WeeklyBillDetailPage period={selectedWeeklyPeriod} customer={activeCustomer} dataVersion={dataVersion} />
        ) : null}
        {activeBottomTab === 'account' && subPage === 'account' ? (
          <AccountPage onNav={setSubPage} customer={activeCustomer} onCustomerChange={onCustomerChange} />
        ) : null}
        {activeBottomTab === 'account' && subPage === 'change-password' ? <ChangePasswordPage onBack={goToAccount} /> : null}
        {activeBottomTab === 'account' && subPage === 'change-mobile' ? <ChangeMobilePage onBack={goToAccount} /> : null}
        {activeBottomTab === 'account' && subPage === 'change-comobile' ? <ChangeMobilePage onBack={goToAccount} /> : null}
        {activeBottomTab === 'contact' ? <ContactPage /> : null}
      </main>

      <nav className="bottom-nav" aria-label="Bottom navigation">
        <button
          className={activeBottomTab === 'home' ? 'bottom-item active' : 'bottom-item'}
          type="button"
          onClick={() => {
            setActiveBottomTab('home')
            setHomePage('tiles')
            setSelectedDailyItem(null)
            setSelectedWeeklyPeriod(null)
          }}
        >
          Home
        </button>
        <button
          className={activeBottomTab === 'account' ? 'bottom-item active' : 'bottom-item'}
          type="button"
          onClick={() => {
            setActiveBottomTab('account')
            setSubPage('account')
          }}
        >
          Account
        </button>
        <button
          className={activeBottomTab === 'contact' ? 'bottom-item active' : 'bottom-item'}
          type="button"
          onClick={() => setActiveBottomTab('contact')}
        >
          Contact
        </button>
      </nav>
    </div>
  )
}

interface DailyMilkItem {
  date: string
  session: Session
}

function DailyMilkPage({
  customer,
  dataVersion,
  onOpenDetail,
}: {
  customer: AdminCustomer | null
  dataVersion: number
  onOpenDetail: (item: DailyMilkItem) => void
}) {
  const dailyItems = useMemo<DailyMilkItem[]>(() => {
    const customerCode = customer?.customerCode ?? 'C1001'

    return readDailyBillConfigs()
      .filter((entry) => entry.customerCode === customerCode)
      .sort((left, right) => {
        const [leftDay, leftMonth, leftYear] = left.date.split('/').map(Number)
        const [rightDay, rightMonth, rightYear] = right.date.split('/').map(Number)
        const leftValue = new Date(leftYear, leftMonth - 1, leftDay).getTime()
        const rightValue = new Date(rightYear, rightMonth - 1, rightDay).getTime()

        if (rightValue !== leftValue) {
          return rightValue - leftValue
        }

        const leftSession = String(left.session).toLowerCase()
        const rightSession = String(right.session).toLowerCase()
        const sessionRank = (session: string) => {
          if (session === 'morning') return 0
          if (session === 'evening') return 1
          return 2
        }

        return sessionRank(leftSession) - sessionRank(rightSession)
      })
      .map((entry) => ({ date: entry.date, session: entry.session }))
  }, [customer, dataVersion])

  return (
    <section className="daily-page" aria-label="Daily milk collection list">
      {dailyItems.length > 0 ? (
        <div className="daily-list-grid">
          {dailyItems.map((item, index) => (
            <button className="daily-card" type="button" key={`${item.date}-${item.session}-${index}`} onClick={() => onOpenDetail(item)}>
              <div className="daily-card-copy">
                <span className="daily-date">{item.date}</span>
                <span className="daily-session">{item.session === 'morning' ? 'Morning' : 'Evening'}</span>
              </div>
              <span className="daily-arrow" aria-hidden="true">
                ▶
              </span>
            </button>
          ))}
        </div>
      ) : (
        <div className="daily-empty-state">No daily milk data added yet.</div>
      )}
    </section>
  )
}

function DailyMilkDetailPage({
  item,
  customer,
  dataVersion,
}: {
  item: DailyMilkItem
  customer: AdminCustomer | null
  dataVersion: number
}) {
  const details = useMemo(() => {
    const customerCode = customer?.customerCode ?? 'C1001'
    const custom = getDailyBillConfig(customerCode, item.date, item.session)

    const weightLiterCow = custom?.cowLiters ?? 0
    const weightLiterBuffalo = custom?.buffaloLiters ?? 0
    const fatCow = custom?.cowFat ?? 0
    const fatBuffalo = custom?.buffaloFat ?? 0
    const cowRateByFat = roundToTwo(calculateRateFromFat(fatCow, customer?.cowRate ?? DEFAULT_COW_RATE))
    const buffaloRateByFat = roundToTwo(calculateRateFromFat(fatBuffalo, customer?.buffaloRate ?? DEFAULT_BUFFALO_RATE))

    return {
      weightLiterCow,
      weightLiterBuffalo,
      amountCow: custom?.cowAmount ?? 0,
      amountBuffalo: custom?.buffaloAmount ?? 0,
      fatCow,
      fatBuffalo,
      cowRateByFat,
      buffaloRateByFat,
    }
  }, [item, customer, dataVersion])

  const customerCode = customer?.customerCode ?? 'C1001'
  const customerName = customer?.name ?? 'Shri Datt Milk Customer'

  return (
    <section className="receipt-page" aria-label="Milk receipt details page">
      <h2 className="receipt-org-title">Shri Datt Milk Dairy</h2>
      <p className="receipt-subtitle">
        Milk Receipt Information Date {item.date} {item.session === 'morning' ? 'Morning' : 'Evening'}
      </p>

      <div className="receipt-meta">
        <div className="receipt-meta-row">Customer Code - {customerCode}</div>
        <div className="receipt-meta-row">Customer Name - {customerName}</div>
      </div>

      <table className="receipt-table">
        <thead>
          <tr>
            <th>Details</th>
            <th>Cow</th>
            <th>Buffalo</th>
          </tr>
        </thead>
        <tbody>
          <tr><td>Milk (Liter)</td><td>{details.weightLiterCow.toFixed(1)}</td><td>{details.weightLiterBuffalo.toFixed(1)}</td></tr>
          <tr><td>Fat</td><td>{details.fatCow.toFixed(1)}</td><td>{details.fatBuffalo.toFixed(1)}</td></tr>
          <tr><td>Rate by Fat</td><td>{details.cowRateByFat.toFixed(2)}</td><td>{details.buffaloRateByFat.toFixed(2)}</td></tr>
          <tr><td>Amount</td><td>{details.amountCow.toFixed(2)}</td><td>{details.amountBuffalo.toFixed(2)}</td></tr>
        </tbody>
      </table>

      <button className="receipt-print" type="button" onClick={() => triggerPrintSheet('.receipt-page')}>PRINT</button>
    </section>
  )
}

interface WeeklyBillPeriod {
  from: string
  to: string
  customerCode: string
  customerName: string
}

function WeeklyBillPage({
  customer,
  onOpenDetail,
}: {
  customer: AdminCustomer | null
  onOpenDetail: (period: WeeklyBillPeriod) => void
}) {
  const customerCode = customer?.customerCode ?? 'C1001'
  const customerName = customer?.name ?? 'Shri Datt Milk Customer'

  const periods = useMemo<WeeklyBillPeriod[]>(() => {
    const customerDates = readDailyBillConfigs()
      .filter((entry) => entry.customerCode === customerCode)
      .map((entry) => entry.date)

    return buildSevenDayPeriodsFromDates(customerDates)
      .map((period) => ({
        ...period,
        customerCode,
        customerName,
      }))
      .sort((left, right) => compareDisplayDate(right.from, left.from))
  }, [customerCode, customerName])

  return (
    <section className="weekly-list-page" aria-label="Weekly bill periods list">
      {periods.length > 0 ? (
        <div className="weekly-list-grid">
          {periods.map((period, index) => (
            <button
              className="weekly-period-card"
              type="button"
              key={`${period.from}-${period.to}-${index}`}
              onClick={() => onOpenDetail(period)}
            >
              <div className="weekly-period-copy">
                <span className="weekly-period-title">Weekly Bill Period</span>
                <span className="weekly-period-range">{period.from} - {period.to}</span>
              </div>
              <span className="weekly-period-arrow" aria-hidden="true">▶</span>
            </button>
          ))}
        </div>
      ) : (
        <div className="daily-empty-state">No weekly bill data available yet.</div>
      )}
    </section>
  )
}

function WeeklyBillDetailPage({
  period,
  customer,
  dataVersion,
}: {
  period: WeeklyBillPeriod
  customer: AdminCustomer | null
  dataVersion: number
}) {
  const weekData = useMemo(() => {
    const customerCode = customer?.customerCode ?? period.customerCode

    const fromValue = parseDisplayDate(period.from).getTime()
    const toValue = parseDisplayDate(period.to).getTime()

    const entries = readDailyBillConfigs()
      .filter((entry) => {
        if (entry.customerCode !== customerCode) return false
        const entryValue = parseDisplayDate(entry.date).getTime()
        return entryValue >= fromValue && entryValue <= toValue
      })
      .sort((left, right) => {
        const dateSort = compareDisplayDate(left.date, right.date)
        if (dateSort !== 0) return dateSort
        const sessionRank = (session: Session) => (session === 'morning' ? 0 : 1)
        return sessionRank(left.session) - sessionRank(right.session)
      })

    const toMilkSessionData = (entry: DailyBillConfig | undefined, type: 'cow' | 'buffalo') => {
      if (!entry) {
        return { liters: 0, fat: 0, rateByFat: 0, amount: 0 }
      }

      if (type === 'cow') {
        return {
          liters: roundToTwo(entry.cowLiters),
          fat: roundToTwo(entry.cowFat),
          rateByFat: roundToTwo(calculateRateFromFat(entry.cowFat, customer?.cowRate ?? DEFAULT_COW_RATE)),
          amount: roundToTwo(entry.cowAmount),
        }
      }

      return {
        liters: roundToTwo(entry.buffaloLiters),
        fat: roundToTwo(entry.buffaloFat),
        rateByFat: roundToTwo(calculateRateFromFat(entry.buffaloFat, customer?.buffaloRate ?? DEFAULT_BUFFALO_RATE)),
        amount: roundToTwo(entry.buffaloAmount),
      }
    }

    const byDate = new Map<string, { morning?: DailyBillConfig; evening?: DailyBillConfig }>()
    entries.forEach((entry) => {
      const day = byDate.get(entry.date) ?? {}
      if (entry.session === 'morning') {
        day.morning = entry
      } else {
        day.evening = entry
      }
      byDate.set(entry.date, day)
    })

    const rows = Array.from(byDate.entries())
      .sort((left, right) => compareDisplayDate(left[0], right[0]))
      .map(([date, day]) => {
        const cowMorning = toMilkSessionData(day.morning, 'cow')
        const cowEvening = toMilkSessionData(day.evening, 'cow')
        const buffaloMorning = toMilkSessionData(day.morning, 'buffalo')
        const buffaloEvening = toMilkSessionData(day.evening, 'buffalo')

        return {
          date,
          cow: {
            morning: cowMorning,
            evening: cowEvening,
            dayAmount: roundToTwo(cowMorning.amount + cowEvening.amount),
          },
          buffalo: {
            morning: buffaloMorning,
            evening: buffaloEvening,
            dayAmount: roundToTwo(buffaloMorning.amount + buffaloEvening.amount),
          },
        }
      })

    const totals = rows.reduce(
      (sum, row) => ({
        cowMorningLiters: sum.cowMorningLiters + row.cow.morning.liters,
        cowMorningFatSum: sum.cowMorningFatSum + (row.cow.morning.liters > 0 ? row.cow.morning.fat : 0),
        cowMorningFatDays: sum.cowMorningFatDays + (row.cow.morning.liters > 0 ? 1 : 0),
        cowMorningAmount: sum.cowMorningAmount + row.cow.morning.amount,
        cowEveningLiters: sum.cowEveningLiters + row.cow.evening.liters,
        cowEveningFatSum: sum.cowEveningFatSum + (row.cow.evening.liters > 0 ? row.cow.evening.fat : 0),
        cowEveningFatDays: sum.cowEveningFatDays + (row.cow.evening.liters > 0 ? 1 : 0),
        cowEveningAmount: sum.cowEveningAmount + row.cow.evening.amount,
        cowTotalAmount: sum.cowTotalAmount + row.cow.dayAmount,
        buffaloMorningLiters: sum.buffaloMorningLiters + row.buffalo.morning.liters,
        buffaloMorningFatSum: sum.buffaloMorningFatSum + (row.buffalo.morning.liters > 0 ? row.buffalo.morning.fat : 0),
        buffaloMorningFatDays: sum.buffaloMorningFatDays + (row.buffalo.morning.liters > 0 ? 1 : 0),
        buffaloMorningAmount: sum.buffaloMorningAmount + row.buffalo.morning.amount,
        buffaloEveningLiters: sum.buffaloEveningLiters + row.buffalo.evening.liters,
        buffaloEveningFatSum: sum.buffaloEveningFatSum + (row.buffalo.evening.liters > 0 ? row.buffalo.evening.fat : 0),
        buffaloEveningFatDays: sum.buffaloEveningFatDays + (row.buffalo.evening.liters > 0 ? 1 : 0),
        buffaloEveningAmount: sum.buffaloEveningAmount + row.buffalo.evening.amount,
        buffaloTotalAmount: sum.buffaloTotalAmount + row.buffalo.dayAmount,
      }),
      {
        cowMorningLiters: 0,
        cowMorningFatSum: 0,
        cowMorningFatDays: 0,
        cowMorningAmount: 0,
        cowEveningLiters: 0,
        cowEveningFatSum: 0,
        cowEveningFatDays: 0,
        cowEveningAmount: 0,
        cowTotalAmount: 0,
        buffaloMorningLiters: 0,
        buffaloMorningFatSum: 0,
        buffaloMorningFatDays: 0,
        buffaloMorningAmount: 0,
        buffaloEveningLiters: 0,
        buffaloEveningFatSum: 0,
        buffaloEveningFatDays: 0,
        buffaloEveningAmount: 0,
        buffaloTotalAmount: 0,
      },
    )

    return {
      rows,
      cowMorningLiters: roundToTwo(totals.cowMorningLiters),
      cowMorningAvgFat: roundToTwo(totals.cowMorningFatDays > 0 ? totals.cowMorningFatSum / totals.cowMorningFatDays : 0),
      cowMorningFatDays: totals.cowMorningFatDays,
      cowMorningAmount: roundToTwo(totals.cowMorningAmount),
      cowEveningLiters: roundToTwo(totals.cowEveningLiters),
      cowEveningAvgFat: roundToTwo(totals.cowEveningFatDays > 0 ? totals.cowEveningFatSum / totals.cowEveningFatDays : 0),
      cowEveningFatDays: totals.cowEveningFatDays,
      cowEveningAmount: roundToTwo(totals.cowEveningAmount),
      cowTotalLiters: roundToTwo(totals.cowMorningLiters + totals.cowEveningLiters),
      cowTotalAmount: roundToTwo(totals.cowTotalAmount),
      buffaloMorningLiters: roundToTwo(totals.buffaloMorningLiters),
      buffaloMorningAvgFat: roundToTwo(totals.buffaloMorningFatDays > 0 ? totals.buffaloMorningFatSum / totals.buffaloMorningFatDays : 0),
      buffaloMorningFatDays: totals.buffaloMorningFatDays,
      buffaloMorningAmount: roundToTwo(totals.buffaloMorningAmount),
      buffaloEveningLiters: roundToTwo(totals.buffaloEveningLiters),
      buffaloEveningAvgFat: roundToTwo(totals.buffaloEveningFatDays > 0 ? totals.buffaloEveningFatSum / totals.buffaloEveningFatDays : 0),
      buffaloEveningFatDays: totals.buffaloEveningFatDays,
      buffaloEveningAmount: roundToTwo(totals.buffaloEveningAmount),
      buffaloTotalLiters: roundToTwo(totals.buffaloMorningLiters + totals.buffaloEveningLiters),
      buffaloTotalAmount: roundToTwo(totals.buffaloTotalAmount),
      grandTotalAmount: roundToTwo(totals.cowTotalAmount + totals.buffaloTotalAmount),
    }
  }, [period, customer, dataVersion])

  const customerCode = customer?.customerCode ?? period.customerCode
  const customerName = customer?.name ?? period.customerName
  const hasCowData = weekData.cowTotalLiters > 0 || weekData.cowTotalAmount > 0
  const hasBuffaloData = weekData.buffaloTotalLiters > 0 || weekData.buffaloTotalAmount > 0

  return (
    <section className="weekly-detail-page" aria-label="Weekly bill details page">
      <h2 className="weekly-detail-title">Shri Datt Milk Dairy</h2>
      <p className="weekly-detail-subtitle">Weekly Bill Date {period.from} to {period.to}</p>

      <div className="weekly-meta">
        <div className="weekly-meta-row">Customer Code - {customerCode}</div>
        <div className="weekly-meta-row">Customer Name - {customerName}</div>
      </div>

      {hasCowData ? (
        <section className="weekly-cow-bill">
          <div className="weekly-table-wrap">
            <table className="weekly-table weekly-table--detailed">
              <colgroup>
                <col /><col /><col /><col /><col /><col /><col /><col /><col /><col />
              </colgroup>
              <thead>
                <tr>
                  <th>Date</th>
                  <th colSpan={4}>Morning</th>
                  <th colSpan={4}>Evening</th>
                  <th>Day Amount</th>
                </tr>
                <tr>
                  <th></th>
                  <th>Liter</th>
                  <th>Fat</th>
                  <th>Rate</th>
                  <th>Amount</th>
                  <th>Liter</th>
                  <th>Fat</th>
                  <th>Rate</th>
                  <th>Amount</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {weekData.rows.map((row, index) => (
                  <tr key={`cow-preview-${row.date}-${index}`}>
                    <td>{row.date}</td>
                    <td>{row.cow.morning.liters.toFixed(1)}</td>
                    <td>{row.cow.morning.fat.toFixed(1)}</td>
                    <td>{row.cow.morning.rateByFat.toFixed(2)}</td>
                    <td>{row.cow.morning.amount.toFixed(2)}</td>
                    <td>{row.cow.evening.liters.toFixed(1)}</td>
                    <td>{row.cow.evening.fat.toFixed(1)}</td>
                    <td>{row.cow.evening.rateByFat.toFixed(2)}</td>
                    <td>{row.cow.evening.amount.toFixed(2)}</td>
                    <td>{row.cow.dayAmount.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="weekly-table-total">
                  <td>Cow Total</td>
                  <td>{weekData.cowMorningLiters.toFixed(1)}</td>
                  <td>{weekData.cowMorningFatDays > 0 ? truncateToOneDecimal(weekData.cowMorningAvgFat) : '-'}</td>
                  <td>-</td>
                  <td>{weekData.cowMorningAmount.toFixed(2)}</td>
                  <td>{weekData.cowEveningLiters.toFixed(1)}</td>
                  <td>{weekData.cowEveningFatDays > 0 ? truncateToOneDecimal(weekData.cowEveningAvgFat) : '-'}</td>
                  <td>-</td>
                  <td>{weekData.cowEveningAmount.toFixed(2)}</td>
                  <td>{weekData.cowTotalAmount.toFixed(2)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      ) : null}

      {hasBuffaloData ? (
        <section className="weekly-buffalo-bill-preview">
          <div className="weekly-table-wrap">
            <table className="weekly-table weekly-table--detailed">
              <colgroup>
                <col /><col /><col /><col /><col /><col /><col /><col /><col /><col />
              </colgroup>
              <thead>
                <tr>
                  <th>Date</th>
                  <th colSpan={4}>Morning</th>
                  <th colSpan={4}>Evening</th>
                  <th>Day Amount</th>
                </tr>
                <tr>
                  <th></th>
                  <th>Liter</th>
                  <th>Fat</th>
                  <th>Rate</th>
                  <th>Amount</th>
                  <th>Liter</th>
                  <th>Fat</th>
                  <th>Rate</th>
                  <th>Amount</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {weekData.rows.map((row, index) => (
                  <tr key={`buffalo-preview-${row.date}-${index}`}>
                    <td>{row.date}</td>
                    <td>{row.buffalo.morning.liters.toFixed(1)}</td>
                    <td>{row.buffalo.morning.fat.toFixed(1)}</td>
                    <td>{row.buffalo.morning.rateByFat.toFixed(2)}</td>
                    <td>{row.buffalo.morning.amount.toFixed(2)}</td>
                    <td>{row.buffalo.evening.liters.toFixed(1)}</td>
                    <td>{row.buffalo.evening.fat.toFixed(1)}</td>
                    <td>{row.buffalo.evening.rateByFat.toFixed(2)}</td>
                    <td>{row.buffalo.evening.amount.toFixed(2)}</td>
                    <td>{row.buffalo.dayAmount.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="weekly-table-total">
                  <td>Buffalo Total</td>
                  <td>{weekData.buffaloMorningLiters.toFixed(1)}</td>
                  <td>{weekData.buffaloMorningFatDays > 0 ? truncateToOneDecimal(weekData.buffaloMorningAvgFat) : '-'}</td>
                  <td>-</td>
                  <td>{weekData.buffaloMorningAmount.toFixed(2)}</td>
                  <td>{weekData.buffaloEveningLiters.toFixed(1)}</td>
                  <td>{weekData.buffaloEveningFatDays > 0 ? truncateToOneDecimal(weekData.buffaloEveningAvgFat) : '-'}</td>
                  <td>-</td>
                  <td>{weekData.buffaloEveningAmount.toFixed(2)}</td>
                  <td>{weekData.buffaloTotalAmount.toFixed(2)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      ) : null}

      <div className="weekly-print-actions">
        {hasCowData || hasBuffaloData ? (
          <button
            className="receipt-print"
            type="button"
            onClick={() => triggerPrintSheet('.weekly-detail-page')}
          >
            PRINT
          </button>
        ) : null}
      </div>
    </section>
  )
}

function AccountPage({
  onNav,
  customer,
  onCustomerChange,
}: {
  onNav: (p: 'change-password' | 'change-mobile' | 'change-comobile') => void
  customer: AdminCustomer | null
  onCustomerChange: (customer: AdminCustomer | null) => void
}) {
  const mobile = localStorage.getItem('account_mobile') ?? '—'

  const handleLogout = () => {
    localStorage.removeItem('account_mobile')
    localStorage.removeItem('account_customer_code')
    localStorage.removeItem('account_customer_name')
    onCustomerChange(null)
    window.location.reload()
  }

  return (
    <section className="acc-page" aria-label="Account page">
      <div className="acc-milk-overlay" aria-hidden="true">
        <span className="acc-milk-wave acc-milk-wave-1" />
        <span className="acc-milk-wave acc-milk-wave-2" />
        <span className="acc-milk-wave acc-milk-wave-3" />
        <span className="acc-milk-bubble acc-milk-bubble-1" />
        <span className="acc-milk-bubble acc-milk-bubble-2" />
      </div>
      <div className="acc-name-banner">Shri Datt Milk - {mobile}</div>
      <div className="acc-org-header">About Organization</div>
      <div className="acc-org-body">
        <p className="acc-org-row"><span className="acc-org-key">Code:</span> {customer?.customerCode ?? 'C1001'}</p>
        <p className="acc-org-row"><span className="acc-org-key">Name:</span> {customer?.name ?? 'Shri Datt Milk Customer'}</p>
      </div>

      <ul className="acc-menu">
        <li className="acc-menu-item" style={{ cursor: 'pointer' }} onClick={() => onNav('change-password')}>
          <span className="acc-menu-icon">🔒</span>
          <span className="acc-menu-label">Change Password</span>
          <span className="acc-menu-arrow">›</span>
        </li>
        <li className="acc-menu-item" style={{ cursor: 'pointer' }} onClick={() => onNav('change-mobile')}>
          <span className="acc-menu-icon">📞</span>
          <span className="acc-menu-label">Change Mobile Number</span>
          <span className="acc-menu-arrow">›</span>
        </li>
        <li className="acc-menu-item acc-menu-item--highlight" style={{ cursor: 'pointer' }} onClick={() => onNav('change-comobile')}>
          <span className="acc-menu-icon">📱</span>
          <span className="acc-menu-label">Change Co-user Mobile Number</span>
          <span className="acc-menu-arrow">›</span>
        </li>
        <li className="acc-menu-item" onClick={handleLogout} style={{ cursor: 'pointer' }}>
          <span className="acc-menu-icon">🚪</span>
          <span className="acc-menu-label">Logout</span>
          <span className="acc-menu-arrow">›</span>
        </li>
      </ul>
    </section>
  )
}

function ChangePasswordPage({ onBack }: { onBack: () => void }) {
  const [newPass, setNewPass] = useState('')
  const [confirmPass, setConfirmPass] = useState('')
  const [showNew, setShowNew] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const nextPassword = newPass.trim()
    const confirmPassword = confirmPass.trim()
    const mobile = localStorage.getItem('account_mobile')?.trim() ?? ''

    if (!mobile) {
      window.alert('No logged in account found.')
      return
    }

    if (!nextPassword || !confirmPassword) {
      window.alert('Please fill both password fields.')
      return
    }

    if (nextPassword !== confirmPassword) {
      window.alert('Passwords do not match.')
      return
    }

    const customers = readAdminCustomers()
    const customerIndex = customers.findIndex((item) => item.mobile === mobile)

    if (customerIndex < 0) {
      window.alert('Customer account not found.')
      return
    }

    const updatedCustomers = [...customers]
    updatedCustomers[customerIndex] = {
      ...updatedCustomers[customerIndex],
      password: nextPassword,
    }
    writeAdminCustomers(updatedCustomers)
    window.alert('Password updated successfully.')
    onBack()
  }

  return (
    <div className="sub-page-screen">
      <form className="sub-page-form" onSubmit={submit}>
        <label className="account-field password-field">
          <span className="account-phone">🔒</span>
          <input
            type={showNew ? 'text' : 'password'}
            placeholder="New Password"
            value={newPass}
            onChange={(e) => setNewPass(e.target.value)}
            required
          />
          <button type="button" className="password-toggle" onClick={() => setShowNew((value) => !value)}>
            {showNew ? '🙈' : '👁'}
          </button>
        </label>
        <label className="account-field password-field">
          <span className="account-phone">🔒</span>
          <input
            type={showConfirm ? 'text' : 'password'}
            placeholder="Confirm New Password"
            value={confirmPass}
            onChange={(e) => setConfirmPass(e.target.value)}
            required
          />
          <button type="button" className="password-toggle" onClick={() => setShowConfirm((value) => !value)}>
            {showConfirm ? '🙈' : '👁'}
          </button>
        </label>
        <button type="submit" className="account-next sub-submit">Change</button>
      </form>
    </div>
  )
}

function ChangeMobilePage({ onBack }: { onBack: () => void }) {
  const [memberType, setMemberType] = useState('Change Member Mobile Number')
  const [mobile, setMobile] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (mobile.trim() && password.trim() && password === confirmPassword) {
      onBack()
    }
  }

  return (
    <div className="sub-page-screen">
      <form className="sub-page-form" onSubmit={submit}>
        {/* Member Type Dropdown */}
        <select
          className="account-field-select"
          value={memberType}
          onChange={(e) => setMemberType(e.target.value)}
        >
          <option>Change Member Mobile Number</option>
          <option>Other Request</option>
        </select>

        {/* New Mobile Number */}
        <label className="account-field">
          <span className="account-phone">📞</span>
          <input
            type="tel"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={10}
            placeholder="New Mobile Number"
            value={mobile}
            onChange={(e) => setMobile(keepDigitsOnly(e.target.value))}
            required
          />
        </label>

        {/* New Password */}
        <label className="account-field">
          <span className="account-lock">🔐</span>
          <input
            type={showPassword ? 'text' : 'password'}
            placeholder="New Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          <button
            type="button"
            className="password-toggle"
            onClick={() => setShowPassword(!showPassword)}
          >
            {showPassword ? '👁️' : '👁️‍🗨️'}
          </button>
        </label>

        {/* Confirm Password */}
        <label className="account-field">
          <span className="account-lock">🔐</span>
          <input
            type={showConfirmPassword ? 'text' : 'password'}
            placeholder="Confirm New Password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            required
          />
          <button
            type="button"
            className="password-toggle"
            onClick={() => setShowConfirmPassword(!showConfirmPassword)}
          >
            {showConfirmPassword ? '👁️' : '👁️‍🗨️'}
          </button>
        </label>

        <button type="submit" className="account-next sub-submit">Change</button>
      </form>
    </div>
  )
}

function ContactPage() {
  return (
    <section className="contact-page" aria-label="Contact page">
      <article className="contact-card">
        <div className="contact-milk-overlay" aria-hidden="true">
          <span className="milk-bubble milk-bubble-1" />
          <span className="milk-bubble milk-bubble-2" />
          <span className="milk-bubble milk-bubble-3" />
          <span className="milk-wave milk-wave-top" />
          <span className="milk-wave milk-wave-mid" />
          <span className="milk-wave milk-wave-bottom" />
          <span className="milk-sheen" />
        </div>
        <div className="contact-badge">Contact Directory</div>
        <h3 className="contact-title">Shri Datt Milk Ingali</h3>

        <div className="contact-grid">
          <div className="contact-tile contact-tile-president">
            <p className="contact-role">President</p>
            <p className="contact-name">Rajaram V Pawar</p>
            <p className="contact-phone">Mobile No: 9481327296</p>
          </div>

          <div className="contact-tile contact-tile-secretary">
            <p className="contact-role">Secretary</p>
            <p className="contact-name">Sanjay V Pawar</p>
            <p className="contact-phone">Mobile No: 7899507471</p>
          </div>
        </div>

        <div className="contact-footer-line">
          Other Information Contact: <strong>7795687471</strong>
        </div>
      </article>
    </section>
  )
}

function AdminPage({
  onDataChange,
  showSidebar,
  onCloseSidebar,
  onLogout,
}: {
  onDataChange: () => void
  showSidebar: boolean
  onCloseSidebar: () => void
  onLogout: () => void
}) {
  const [customers, setCustomers] = useState<AdminCustomer[]>(() => readAdminCustomers())
  const [customerForm, setCustomerForm] = useState({
    name: '',
    mobile: '',
    password: '',
    cowRate: String(DEFAULT_COW_RATE),
    buffaloRate: String(DEFAULT_BUFFALO_RATE),
  })
  const [showCreateCustomer, setShowCreateCustomer] = useState(false)
  const [showChangePassword, setShowChangePassword] = useState(false)
  const [showDailyCollection, setShowDailyCollection] = useState(false)
  const [showAdminSettings, setShowAdminSettings] = useState(false)
  const [showCreatePwd, setShowCreatePwd] = useState(false)
  const [showChangePwd, setShowChangePwd] = useState(false)
  const [showAdminPwd, setShowAdminPwd] = useState(false)
  const [adminAccountForm, setAdminAccountForm] = useState(() => readAdminAccount())
  const [selectedCustomerCode, setSelectedCustomerCode] = useState('')
  const [customerPickerInput, setCustomerPickerInput] = useState('')
  const [selectedCustomerPassword, setSelectedCustomerPassword] = useState('')
  const [selectedCustomerCowRate, setSelectedCustomerCowRate] = useState(String(DEFAULT_COW_RATE))
  const [selectedCustomerBuffaloRate, setSelectedCustomerBuffaloRate] = useState(String(DEFAULT_BUFFALO_RATE))
  const [dailyCollectionDate, setDailyCollectionDate] = useState(() => format(new Date(), 'dd/MM/yyyy'))
  const [dailyForm, setDailyForm] = useState({
    date: format(new Date(), 'dd/MM/yyyy'),
    session: 'morning' as Session,
    cowLiters: '',
    buffaloLiters: '',
    cowFat: '',
    buffaloFat: '',
  })
  const [weeklyForm, setWeeklyForm] = useState({
    from: '21/02/2026',
    to: '28/02/2026',
  })
  const [dataVersion, setDataVersion] = useState(0)

  const availableCollectionDates = useMemo(
    () =>
      Array.from(new Set(readDailyBillConfigs().map((entry) => entry.date))).sort(compareDisplayDate),
    [dataVersion],
  )

  useEffect(() => {
    if (availableCollectionDates.length === 0) return

    setDailyCollectionDate((currentDate) => {
      if (availableCollectionDates.includes(currentDate)) return currentDate
      return availableCollectionDates[availableCollectionDates.length - 1]
    })
  }, [availableCollectionDates])

  const dailyCollectionSummary = useMemo(() => {
    const summary = {
      morning: { cowLiters: 0, buffaloLiters: 0 },
      evening: { cowLiters: 0, buffaloLiters: 0 },
    }

    readDailyBillConfigs()
      .filter((entry) => entry.date === dailyCollectionDate)
      .forEach((entry) => {
        const sessionTotals = summary[entry.session]
        sessionTotals.cowLiters += entry.cowLiters
        sessionTotals.buffaloLiters += entry.buffaloLiters
      })

    const morningTotal = roundToTwo(summary.morning.cowLiters + summary.morning.buffaloLiters)
    const eveningTotal = roundToTwo(summary.evening.cowLiters + summary.evening.buffaloLiters)

    return {
      morning: {
        cowLiters: roundToTwo(summary.morning.cowLiters),
        buffaloLiters: roundToTwo(summary.morning.buffaloLiters),
        totalLiters: morningTotal,
      },
      evening: {
        cowLiters: roundToTwo(summary.evening.cowLiters),
        buffaloLiters: roundToTwo(summary.evening.buffaloLiters),
        totalLiters: eveningTotal,
      },
      dayTotalLiters: roundToTwo(morningTotal + eveningTotal),
    }
  }, [dailyCollectionDate, dataVersion])

  useEffect(() => {
    if (!selectedCustomerCode && customers.length > 0) {
      setSelectedCustomerCode(customers[0].customerCode)
    }
  }, [customers, selectedCustomerCode])

  const selectedCustomer = useMemo(
    () => customers.find((item) => item.customerCode === selectedCustomerCode) ?? null,
    [customers, selectedCustomerCode],
  )

  const getCustomerPickerLabel = (customer: AdminCustomer) =>
    `${customer.customerCode} - ${customer.name}`

  const filteredCustomerPickerOptions = useMemo(() => {
    const normalizedValue = customerPickerInput.trim().toLowerCase()
    if (!normalizedValue) return customers

    const startsWithMatches = customers.filter((item) => (
      item.customerCode.toLowerCase().startsWith(normalizedValue)
      || item.name.toLowerCase().startsWith(normalizedValue)
    ))

    const startsWithCodes = new Set(startsWithMatches.map((item) => item.customerCode))
    const containsMatches = customers.filter((item) => (
      !startsWithCodes.has(item.customerCode)
      && (
        item.customerCode.toLowerCase().includes(normalizedValue)
        || item.name.toLowerCase().includes(normalizedValue)
      )
    ))

    return [...startsWithMatches, ...containsMatches]
  }, [customerPickerInput, customers])

  const handleCustomerPickerChange = (value: string) => {
    setCustomerPickerInput(value)

    const normalizedValue = value.trim().toLowerCase()
    if (!normalizedValue) return

    const codePart = value.split('-')[0]?.trim().toLowerCase() ?? ''
    const matchedCustomer = customers.find((item) => {
      const shortLabel = `${item.customerCode} - ${item.name}`.toLowerCase()

      return (
        item.customerCode.toLowerCase() === normalizedValue
        || item.customerCode.toLowerCase() === codePart
        || item.name.toLowerCase() === normalizedValue
        || shortLabel === normalizedValue
      )
    })

    if (matchedCustomer && matchedCustomer.customerCode !== selectedCustomerCode) {
      setSelectedCustomerCode(matchedCustomer.customerCode)
      setCustomerPickerInput('')
    }
  }

  useEffect(() => {
    setSelectedCustomerPassword(selectedCustomer?.password ?? '')
    setSelectedCustomerCowRate(String(selectedCustomer?.cowRate ?? DEFAULT_COW_RATE))
    setSelectedCustomerBuffaloRate(String(selectedCustomer?.buffaloRate ?? DEFAULT_BUFFALO_RATE))
  }, [selectedCustomer])

  useEffect(() => {
    if (!selectedCustomer) return

    const existing = getDailyBillConfig(selectedCustomer.customerCode, dailyForm.date, dailyForm.session)
    setDailyForm((prev) => ({
      ...prev,
      cowLiters: existing ? String(existing.cowLiters) : '',
      buffaloLiters: existing ? String(existing.buffaloLiters) : '',
      cowFat: existing ? String(existing.cowFat) : '',
      buffaloFat: existing ? String(existing.buffaloFat) : '',
    }))
  }, [selectedCustomer, dailyForm.date, dailyForm.session])

  const dailyCalc = useMemo(() => {
    const cowLiters = Number(dailyForm.cowLiters) || 0
    const buffaloLiters = Number(dailyForm.buffaloLiters) || 0
    const cowFat = Number(dailyForm.cowFat) || 0
    const buffaloFat = Number(dailyForm.buffaloFat) || 0
    const cowRate = roundToTwo(calculateRateFromFat(cowFat, selectedCustomer?.cowRate ?? DEFAULT_COW_RATE))
    const buffaloRate = roundToTwo(calculateRateFromFat(buffaloFat, selectedCustomer?.buffaloRate ?? DEFAULT_BUFFALO_RATE))
    const cowAmount = roundToTwo(cowLiters * cowRate)
    const buffaloAmount = roundToTwo(buffaloLiters * buffaloRate)

    return {
      cowRate,
      buffaloRate,
      cowAmount,
      buffaloAmount,
      totalMilk: roundToTwo(cowLiters + buffaloLiters),
      totalAmount: roundToTwo(cowAmount + buffaloAmount),
    }
  }, [dailyForm.buffaloFat, dailyForm.buffaloLiters, dailyForm.cowFat, dailyForm.cowLiters, selectedCustomer])

  const selectedDateCollectionSummary = useMemo(() => {
    const summary = {
      morning: { cowLiters: 0, buffaloLiters: 0 },
      evening: { cowLiters: 0, buffaloLiters: 0 },
    }

    readDailyBillConfigs()
      .filter((entry) => entry.date === dailyForm.date)
      .forEach((entry) => {
        const sessionTotals = summary[entry.session]
        sessionTotals.cowLiters += entry.cowLiters
        sessionTotals.buffaloLiters += entry.buffaloLiters
      })

    const morningTotal = roundToTwo(summary.morning.cowLiters + summary.morning.buffaloLiters)
    const eveningTotal = roundToTwo(summary.evening.cowLiters + summary.evening.buffaloLiters)
    const dayCowLiters = roundToTwo(summary.morning.cowLiters + summary.evening.cowLiters)
    const dayBuffaloLiters = roundToTwo(summary.morning.buffaloLiters + summary.evening.buffaloLiters)

    return {
      morning: {
        cowLiters: roundToTwo(summary.morning.cowLiters),
        buffaloLiters: roundToTwo(summary.morning.buffaloLiters),
        totalLiters: morningTotal,
      },
      evening: {
        cowLiters: roundToTwo(summary.evening.cowLiters),
        buffaloLiters: roundToTwo(summary.evening.buffaloLiters),
        totalLiters: eveningTotal,
      },
      dayCowLiters,
      dayBuffaloLiters,
      dayTotalLiters: roundToTwo(morningTotal + eveningTotal),
    }
  }, [dailyForm.date, dataVersion])

  useEffect(() => {
    if (!selectedCustomer) return

    const customerDates = readDailyBillConfigs()
      .filter((entry) => entry.customerCode === selectedCustomer.customerCode)
      .map((entry) => entry.date)
      .sort(compareDisplayDate)

    if (customerDates.length === 0) return

    const periods = buildSevenDayPeriodsFromDates(customerDates)
    const latestPeriod = periods[periods.length - 1]
    if (!latestPeriod) return
    setWeeklyForm(latestPeriod)
  }, [selectedCustomer])

  const weeklyCalc = useMemo(() => {
    if (!selectedCustomer) {
      return {
        cowLiters: 0,
        buffaloLiters: 0,
        cowAmount: 0,
        buffaloAmount: 0,
        totalLiters: 0,
        totalAmount: 0,
      }
    }

    const totals = getWeeklyTotalsFromDaily(selectedCustomer.customerCode, weeklyForm.from, weeklyForm.to)
    const cowLiters = roundToTwo(totals.cowLiters)
    const buffaloLiters = roundToTwo(totals.buffaloLiters)
    const cowAmount = roundToTwo(totals.cowAmount)
    const buffaloAmount = roundToTwo(totals.buffaloAmount)

    return {
      cowLiters,
      buffaloLiters,
      cowAmount,
      buffaloAmount,
      totalLiters: roundToTwo(cowLiters + buffaloLiters),
      totalAmount: roundToTwo(cowAmount + buffaloAmount),
    }
  }, [selectedCustomer, weeklyForm.from, weeklyForm.to, dataVersion])

  const buffaloLitersInputRef = useRef<HTMLInputElement>(null)
  const buffaloFatInputRef = useRef<HTMLInputElement>(null)
  const cowLitersInputRef = useRef<HTMLInputElement>(null)
  const cowFatInputRef = useRef<HTMLInputElement>(null)
  const saveDailyMilkButtonRef = useRef<HTMLButtonElement>(null)

  const focusNextDailyField = (
    e: KeyboardEvent<HTMLInputElement>,
    nextRef: RefObject<HTMLInputElement | HTMLButtonElement | null>,
  ) => {
    if (e.key !== 'Enter') return
    e.preventDefault()
    nextRef.current?.focus()
  }

  const saveCustomer = (e: FormEvent) => {
    e.preventDefault()

    const name = customerForm.name.trim()
    const mobile = keepDigitsOnly(customerForm.mobile.trim())
    const password = customerForm.password.trim()
    const cowRate = Number(customerForm.cowRate)
    const buffaloRate = Number(customerForm.buffaloRate)

    if (!name || !mobile || !password) {
      window.alert('Please fill customer name, mobile number, and password.')
      return
    }

    if (!Number.isFinite(cowRate) || cowRate <= 0 || !Number.isFinite(buffaloRate) || buffaloRate <= 0) {
      window.alert('Please enter valid cow and buffalo rates.')
      return
    }

    if (customers.some((item) => item.mobile === mobile)) {
      window.alert('This mobile number already exists.')
      return
    }

    const code = generateCustomerCode(customers)
    const customer: AdminCustomer = {
      id: String(Date.now()),
      customerCode: code,
      name,
      mobile,
      password,
      cowRate: roundToTwo(cowRate),
      buffaloRate: roundToTwo(buffaloRate),
    }

    const updated = [...customers, customer]
    setCustomers(updated)
    writeAdminCustomers(updated)
    setCustomerForm({
      name: '',
      mobile: '',
      password: '',
      cowRate: String(DEFAULT_COW_RATE),
      buffaloRate: String(DEFAULT_BUFFALO_RATE),
    })
    setSelectedCustomerCode(customer.customerCode)
    window.alert(`Customer created with code ${customer.customerCode}`)
  }

  const saveDailyData = (e: FormEvent) => {
    e.preventDefault()
    if (!selectedCustomer) {
      window.alert('Please select a customer code first.')
      return
    }

    const payload: DailyBillConfig = {
      customerCode: selectedCustomer.customerCode,
      date: dailyForm.date,
      session: dailyForm.session,
      cowLiters: Number(dailyForm.cowLiters) || 0,
      buffaloLiters: Number(dailyForm.buffaloLiters) || 0,
      cowFat: Number(dailyForm.cowFat) || 0,
      buffaloFat: Number(dailyForm.buffaloFat) || 0,
      cowAmount: dailyCalc.cowAmount,
      buffaloAmount: dailyCalc.buffaloAmount,
    }

    const all = readDailyBillConfigs()
    const idx = all.findIndex(
      (entry) =>
        entry.customerCode === payload.customerCode &&
        entry.date === payload.date &&
        entry.session === payload.session,
    )

    if (idx >= 0) {
      all[idx] = payload
    } else {
      all.push(payload)
    }

    writeDailyBillConfigs(all)
    setDataVersion((value) => value + 1)
    onDataChange()
    window.alert('Daily milk updated for selected customer profile.')
  }

  const saveAdminAccount = (e: FormEvent) => {
    e.preventDefault()
    const mobile = keepDigitsOnly(adminAccountForm.mobile.trim())
    const password = adminAccountForm.password.trim()
    if (!mobile || !password) {
      window.alert('Mobile and password are required.')
      return
    }
    writeAdminAccount({ mobile, password })
    window.alert('Admin credentials updated. Use new credentials on next login.')
  }

  const saveSelectedCustomerPassword = (e: FormEvent) => {
    e.preventDefault()
    if (!selectedCustomer) {
      window.alert('Please select a customer first.')
      return
    }

    const password = selectedCustomerPassword.trim()
    const cowRate = Number(selectedCustomerCowRate)
    const buffaloRate = Number(selectedCustomerBuffaloRate)
    if (!password) {
      window.alert('Please enter customer password.')
      return
    }

    if (!Number.isFinite(cowRate) || cowRate <= 0 || !Number.isFinite(buffaloRate) || buffaloRate <= 0) {
      window.alert('Please enter valid cow and buffalo rates.')
      return
    }

    const updated = customers.map((item) =>
      item.customerCode === selectedCustomer.customerCode
        ? { ...item, password, cowRate: roundToTwo(cowRate), buffaloRate: roundToTwo(buffaloRate) }
        : item,
    )

    setCustomers(updated)
    writeAdminCustomers(updated)
    window.alert('Customer password and rates updated successfully.')
  }

  const printAdminDailyBill = () => {
    if (!selectedCustomer) {
      window.alert('Please select a customer first.')
      return
    }

    const morning = getDailyBillConfig(selectedCustomer.customerCode, dailyForm.date, 'morning')
    const evening = getDailyBillConfig(selectedCustomer.customerCode, dailyForm.date, 'evening')

    const buildRow = (label: string, entry?: DailyBillConfig) => {
      const cowLiters = entry?.cowLiters ?? 0
      const cowFat = entry?.cowFat ?? 0
      const cowRate = roundToTwo(calculateRateFromFat(cowFat, selectedCustomer.cowRate))
      const cowAmount = entry?.cowAmount ?? 0

      const buffaloLiters = entry?.buffaloLiters ?? 0
      const buffaloFat = entry?.buffaloFat ?? 0
      const buffaloRate = roundToTwo(calculateRateFromFat(buffaloFat, selectedCustomer.buffaloRate))
      const buffaloAmount = entry?.buffaloAmount ?? 0

      return {
        html: `<tr>
          <td>${label}</td>
          <td>${cowLiters.toFixed(1)}</td>
          <td>${cowFat.toFixed(1)}</td>
          <td>${cowRate.toFixed(2)}</td>
          <td>${cowAmount.toFixed(2)}</td>
          <td>${buffaloLiters.toFixed(1)}</td>
          <td>${buffaloFat.toFixed(1)}</td>
          <td>${buffaloRate.toFixed(2)}</td>
          <td>${buffaloAmount.toFixed(2)}</td>
          <td>${roundToTwo(cowAmount + buffaloAmount).toFixed(2)}</td>
        </tr>`,
        cowLiters,
        cowAmount,
        buffaloLiters,
        buffaloAmount,
      }
    }

    const morningRow = buildRow('Morning', morning)
    const eveningRow = buildRow('Evening', evening)
    const totalCowLiters = roundToTwo(morningRow.cowLiters + eveningRow.cowLiters)
    const totalCowAmount = roundToTwo(morningRow.cowAmount + eveningRow.cowAmount)
    const totalBuffaloLiters = roundToTwo(morningRow.buffaloLiters + eveningRow.buffaloLiters)
    const totalBuffaloAmount = roundToTwo(morningRow.buffaloAmount + eveningRow.buffaloAmount)

    triggerPrintMarkup(
      'Admin Daily Bill',
      `<section class="weekly-detail-page">
        <h2 class="weekly-detail-title">Shri Datt Milk Dairy</h2>
        <p class="weekly-detail-subtitle">Daily Bill Date ${dailyForm.date}</p>
        <div class="weekly-meta">
          <div class="weekly-meta-row">Customer Code - ${selectedCustomer.customerCode}</div>
          <div class="weekly-meta-row">Customer Name - ${selectedCustomer.name}</div>
        </div>
        <table class="weekly-table weekly-table--detailed">
          <colgroup>
            <col /><col /><col /><col /><col /><col /><col /><col /><col /><col />
          </colgroup>
          <thead>
            <tr>
              <th>Session</th>
              <th>C Ltr</th>
              <th>C Fat</th>
              <th>C Rate</th>
              <th>C Amt</th>
              <th>B Ltr</th>
              <th>B Fat</th>
              <th>B Rate</th>
              <th>B Amt</th>
              <th>Total</th>
            </tr>
          </thead>
          <tbody>
            ${morningRow.html}
            ${eveningRow.html}
          </tbody>
          <tfoot>
            <tr class="weekly-table-total">
              <td>Daily Total</td>
              <td>${totalCowLiters.toFixed(1)}</td>
              <td>-</td>
              <td>-</td>
              <td>${totalCowAmount.toFixed(2)}</td>
              <td>${totalBuffaloLiters.toFixed(1)}</td>
              <td>-</td>
              <td>-</td>
              <td>${totalBuffaloAmount.toFixed(2)}</td>
              <td>${roundToTwo(totalCowAmount + totalBuffaloAmount).toFixed(2)}</td>
            </tr>
          </tfoot>
        </table>
      </section>`,
    )
  }

  const buildAdminWeeklyBillMarkupForCustomer = (targetCustomer: AdminCustomer) => {
    const fromValue = parseDisplayDate(weeklyForm.from).getTime()
    const toValue = parseDisplayDate(weeklyForm.to).getTime()
    const rows = readDailyBillConfigs()
      .filter((entry) => {
        if (entry.customerCode !== targetCustomer.customerCode) return false
        const entryTime = parseDisplayDate(entry.date).getTime()
        return entryTime >= fromValue && entryTime <= toValue
      })
      .sort((left, right) => {
        const dateSort = compareDisplayDate(left.date, right.date)
        if (dateSort !== 0) return dateSort
        const rank = (session: Session) => (session === 'morning' ? 0 : 1)
        return rank(left.session) - rank(right.session)
      })

    if (rows.length === 0) return null

    const byDate = new Map<string, { morning?: DailyBillConfig; evening?: DailyBillConfig }>()
    rows.forEach((entry) => {
      const day = byDate.get(entry.date) ?? {}
      if (entry.session === 'morning') {
        day.morning = entry
      } else {
        day.evening = entry
      }
      byDate.set(entry.date, day)
    })

    const dates = Array.from(byDate.keys()).sort(compareDisplayDate)

    const getMilkSessionData = (entry: DailyBillConfig | undefined, type: 'cow' | 'buffalo') => {
      if (!entry) {
        return { liters: 0, fat: 0, rate: 0, amount: 0 }
      }

      if (type === 'cow') {
        return {
          liters: roundToTwo(entry.cowLiters),
          fat: roundToTwo(entry.cowFat),
          rate: roundToTwo(calculateRateFromFat(entry.cowFat, targetCustomer.cowRate)),
          amount: roundToTwo(entry.cowAmount),
        }
      }

      return {
        liters: roundToTwo(entry.buffaloLiters),
        fat: roundToTwo(entry.buffaloFat),
        rate: roundToTwo(calculateRateFromFat(entry.buffaloFat, targetCustomer.buffaloRate)),
        amount: roundToTwo(entry.buffaloAmount),
      }
    }

    const buildMilkRows = (type: 'cow' | 'buffalo') =>
      dates.map((date) => {
        const day = byDate.get(date)
        const morning = getMilkSessionData(day?.morning, type)
        const evening = getMilkSessionData(day?.evening, type)

        return {
          date,
          morning,
          evening,
          dayAmount: roundToTwo(morning.amount + evening.amount),
        }
      })

    const cowRows = buildMilkRows('cow')
    const buffaloRows = buildMilkRows('buffalo')

    const sumMilk = (rowsByMilk: Array<{ morning: { liters: number; fat: number; amount: number }; evening: { liters: number; fat: number; amount: number }; dayAmount: number }>) =>
      rowsByMilk.reduce(
        (sum, row) => ({
          morningLiters: sum.morningLiters + row.morning.liters,
          morningFatSum: sum.morningFatSum + (row.morning.liters > 0 ? row.morning.fat : 0),
          morningFatDays: sum.morningFatDays + (row.morning.liters > 0 ? 1 : 0),
          morningAmount: sum.morningAmount + row.morning.amount,
          eveningLiters: sum.eveningLiters + row.evening.liters,
          eveningFatSum: sum.eveningFatSum + (row.evening.liters > 0 ? row.evening.fat : 0),
          eveningFatDays: sum.eveningFatDays + (row.evening.liters > 0 ? 1 : 0),
          eveningAmount: sum.eveningAmount + row.evening.amount,
          totalAmount: sum.totalAmount + row.dayAmount,
        }),
        {
          morningLiters: 0,
          morningFatSum: 0,
          morningFatDays: 0,
          morningAmount: 0,
          eveningLiters: 0,
          eveningFatSum: 0,
          eveningFatDays: 0,
          eveningAmount: 0,
          totalAmount: 0,
        },
      )

    const cowTotalsRaw = sumMilk(cowRows)
    const buffaloTotalsRaw = sumMilk(buffaloRows)

    const cowTotals = {
      morningLiters: roundToTwo(cowTotalsRaw.morningLiters),
      morningAvgFat: roundToTwo(cowTotalsRaw.morningFatDays > 0 ? cowTotalsRaw.morningFatSum / cowTotalsRaw.morningFatDays : 0),
      morningFatDays: cowTotalsRaw.morningFatDays,
      morningAmount: roundToTwo(cowTotalsRaw.morningAmount),
      eveningLiters: roundToTwo(cowTotalsRaw.eveningLiters),
      eveningAvgFat: roundToTwo(cowTotalsRaw.eveningFatDays > 0 ? cowTotalsRaw.eveningFatSum / cowTotalsRaw.eveningFatDays : 0),
      eveningFatDays: cowTotalsRaw.eveningFatDays,
      eveningAmount: roundToTwo(cowTotalsRaw.eveningAmount),
      totalAmount: roundToTwo(cowTotalsRaw.totalAmount),
      totalLiters: roundToTwo(cowTotalsRaw.morningLiters + cowTotalsRaw.eveningLiters),
    }

    const buffaloTotals = {
      morningLiters: roundToTwo(buffaloTotalsRaw.morningLiters),
      morningAvgFat: roundToTwo(buffaloTotalsRaw.morningFatDays > 0 ? buffaloTotalsRaw.morningFatSum / buffaloTotalsRaw.morningFatDays : 0),
      morningFatDays: buffaloTotalsRaw.morningFatDays,
      morningAmount: roundToTwo(buffaloTotalsRaw.morningAmount),
      eveningLiters: roundToTwo(buffaloTotalsRaw.eveningLiters),
      eveningAvgFat: roundToTwo(buffaloTotalsRaw.eveningFatDays > 0 ? buffaloTotalsRaw.eveningFatSum / buffaloTotalsRaw.eveningFatDays : 0),
      eveningFatDays: buffaloTotalsRaw.eveningFatDays,
      eveningAmount: roundToTwo(buffaloTotalsRaw.eveningAmount),
      totalAmount: roundToTwo(buffaloTotalsRaw.totalAmount),
      totalLiters: roundToTwo(buffaloTotalsRaw.morningLiters + buffaloTotalsRaw.eveningLiters),
    }

    const hasCowData = cowTotals.totalLiters > 0 || cowTotals.totalAmount > 0
    const hasBuffaloData = buffaloTotals.totalLiters > 0 || buffaloTotals.totalAmount > 0
    if (!hasCowData && !hasBuffaloData) return null

    const buildMilkSectionMarkup = (
      rowsByMilk: Array<{ date: string; morning: { liters: number; fat: number; rate: number; amount: number }; evening: { liters: number; fat: number; rate: number; amount: number }; dayAmount: number }>,
      totals: {
        morningLiters: number
        morningAvgFat: number
        morningFatDays: number
        morningAmount: number
        eveningLiters: number
        eveningAvgFat: number
        eveningFatDays: number
        eveningAmount: number
        totalAmount: number
      },
      totalLabel: string,
    ) => {
      const rowsMarkup = rowsByMilk
        .map(
          (row) => `<tr>
            <td>${row.date}</td>
            <td>${row.morning.liters.toFixed(1)}</td>
            <td>${row.morning.fat.toFixed(1)}</td>
            <td>${row.morning.rate.toFixed(2)}</td>
            <td>${row.morning.amount.toFixed(2)}</td>
            <td>${row.evening.liters.toFixed(1)}</td>
            <td>${row.evening.fat.toFixed(1)}</td>
            <td>${row.evening.rate.toFixed(2)}</td>
            <td>${row.evening.amount.toFixed(2)}</td>
            <td>${row.dayAmount.toFixed(2)}</td>
          </tr>`,
        )
        .join('')

      return `<table class="weekly-table weekly-table--detailed">
          <thead>
            <tr>
              <th>Date</th>
              <th colspan="4">Morning</th>
              <th colspan="4">Evening</th>
              <th>Day Amount</th>
            </tr>
            <tr>
              <th></th>
              <th>Liter</th>
              <th>Fat</th>
              <th>Rate</th>
              <th>Amount</th>
              <th>Liter</th>
              <th>Fat</th>
              <th>Rate</th>
              <th>Amount</th>
              <th></th>
            </tr>
          </thead>
          <tbody>${rowsMarkup}</tbody>
          <tfoot>
            <tr class="weekly-table-total">
              <td>${totalLabel}</td>
              <td>${totals.morningLiters.toFixed(1)}</td>
              <td>${totals.morningFatDays > 0 ? truncateToOneDecimal(totals.morningAvgFat) : '-'}</td>
              <td>-</td>
              <td>${totals.morningAmount.toFixed(2)}</td>
              <td>${totals.eveningLiters.toFixed(1)}</td>
              <td>${totals.eveningFatDays > 0 ? truncateToOneDecimal(totals.eveningAvgFat) : '-'}</td>
              <td>-</td>
              <td>${totals.eveningAmount.toFixed(2)}</td>
              <td>${totals.totalAmount.toFixed(2)}</td>
            </tr>
          </tfoot>
        </table>`
    }

    const sections = [
      hasCowData ? buildMilkSectionMarkup(cowRows, cowTotals, 'Cow Total') : '',
      hasBuffaloData ? buildMilkSectionMarkup(buffaloRows, buffaloTotals, 'Buffalo Total') : '',
    ].join('')

    return `<section class="weekly-detail-page">
      <h2 class="weekly-detail-title">Shri Datt Milk Dairy</h2>
      <p class="weekly-detail-subtitle">Weekly Bill Date ${weeklyForm.from} to ${weeklyForm.to}</p>
      <div class="weekly-meta">
        <div class="weekly-meta-row">Customer Code - ${targetCustomer.customerCode}</div>
        <div class="weekly-meta-row">Customer Name - ${targetCustomer.name}</div>
      </div>

      ${sections}
    </section>`
  }

  const printAdminWeeklyBill = () => {
    if (!selectedCustomer) {
      window.alert('Please select a customer first.')
      return
    }

    const customerMarkup = buildAdminWeeklyBillMarkupForCustomer(selectedCustomer)
    if (!customerMarkup) {
      window.alert('No weekly data found for selected customer and date range.')
      return
    }

    triggerPrintMarkup('Admin Weekly Bill', customerMarkup)
  }

  const printAdminAllCustomersWeeklyBill = () => {
    if (customers.length === 0) {
      window.alert('No customers found to print.')
      return
    }

    const allCustomerMarkup = customers
      .map((customer) => buildAdminWeeklyBillMarkupForCustomer(customer))
      .filter((markup): markup is string => Boolean(markup))

    if (allCustomerMarkup.length === 0) {
      window.alert('No weekly data found for any customer in selected date range.')
      return
    }

    triggerPrintMarkup(
      'All Customers Weekly Bill',
      `<section class="all-customers-weekly-print">${allCustomerMarkup.map((markup) => `<div class="weekly-pair-item">${markup}</div>`).join('')}</section>`,
    )
  }

  return (
    <>
      {showSidebar && (
        <div className="sidebar-overlay" onClick={onCloseSidebar} />
      )}
      <aside className={`admin-sidebar${showSidebar ? ' admin-sidebar--open' : ''}`}>
        <div className="sidebar-header">
          <span className="sidebar-title">Menu</span>
          <div className="sidebar-header-actions">
            <button className="admin-logout-btn" type="button" onClick={onLogout}>
              Logout
            </button>
            <button className="sidebar-close-btn" type="button" aria-label="Close menu" onClick={onCloseSidebar}>✕</button>
          </div>
        </div>

        <div className="sidebar-section">
          <h3 className="sidebar-section-title sidebar-toggle" onClick={() => setShowCreateCustomer((v) => !v)}>
            Customer Creation <span className="sidebar-arrow">{showCreateCustomer ? '▲' : '▼'}</span>
          </h3>
          {showCreateCustomer && <form className="admin-grid" onSubmit={saveCustomer} autoComplete="off">
            <label className="admin-field">
              <span>Customer Name</span>
              <input
                value={customerForm.name}
                onChange={(e) => setCustomerForm((prev) => ({ ...prev, name: e.target.value }))}
                placeholder="Enter your name"
                autoComplete="off"
              />
            </label>
            <label className="admin-field">
              <span>Mobile Number</span>
              <input
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={10}
                value={customerForm.mobile}
                onChange={(e) => setCustomerForm((prev) => ({ ...prev, mobile: keepDigitsOnly(e.target.value) }))}
                placeholder="Enter mobile number"
              />
            </label>
            <label className="admin-field">
              <span>Customer Password</span>
              <div className="password-field">
                <input
                  type={showCreatePwd ? 'text' : 'password'}
                  value={customerForm.password}
                  onChange={(e) => setCustomerForm((prev) => ({ ...prev, password: e.target.value }))}
                  placeholder="Enter customer password"
                />
                <button type="button" className="password-toggle" onClick={() => setShowCreatePwd((v) => !v)} aria-label={showCreatePwd ? 'Hide' : 'Show'}>
                  {showCreatePwd ? '🙈' : '👁'}
                </button>
              </div>
            </label>
            <label className="admin-field">
              <span>Cow Rate (at 10 Fat)</span>
              <input
                type="number"
                step="0.01"
                value={customerForm.cowRate}
                onChange={(e) => setCustomerForm((prev) => ({ ...prev, cowRate: e.target.value }))}
                placeholder="Enter cow rate"
              />
            </label>
            <label className="admin-field">
              <span>Buffalo Rate (at 10 Fat)</span>
              <input
                type="number"
                step="0.01"
                value={customerForm.buffaloRate}
                onChange={(e) => setCustomerForm((prev) => ({ ...prev, buffaloRate: e.target.value }))}
                placeholder="Enter buffalo rate"
              />
            </label>
            <button className="admin-save" type="submit">Create Customer</button>
          </form>}

          <hr className="sidebar-divider" />
          <h4 className="sidebar-sub-title sidebar-toggle" onClick={() => setShowChangePassword((v) => !v)}>
            Change Customer Password / Rates <span className="sidebar-arrow">{showChangePassword ? '▲' : '▼'}</span>
          </h4>
          {showChangePassword && <form className="admin-grid" onSubmit={saveSelectedCustomerPassword}>
            <label className="admin-field">
              <span>Select Customer</span>
              <input
                type="text"
                list="customer-picker-options-sidebar"
                value={customerPickerInput}
                onChange={(e) => handleCustomerPickerChange(e.target.value)}
                placeholder="Type customer code or name"
              />
              <datalist id="customer-picker-options-sidebar">
                {filteredCustomerPickerOptions.map((item) => (
                  <option key={item.id} value={getCustomerPickerLabel(item)} />
                ))}
              </datalist>
            </label>
            <label className="admin-field">
              <span>New Password</span>
              <div className="password-field">
                <input
                  type={showChangePwd ? 'text' : 'password'}
                  value={selectedCustomerPassword}
                  onChange={(e) => setSelectedCustomerPassword(e.target.value)}
                  placeholder="Enter new password"
                />
                <button type="button" className="password-toggle" onClick={() => setShowChangePwd((v) => !v)} aria-label={showChangePwd ? 'Hide' : 'Show'}>
                  {showChangePwd ? '🙈' : '👁'}
                </button>
              </div>
            </label>
            <label className="admin-field">
              <span>Cow Rate (at 10 Fat)</span>
              <input
                type="number"
                step="0.01"
                value={selectedCustomerCowRate}
                onChange={(e) => setSelectedCustomerCowRate(e.target.value)}
                placeholder="Update cow rate"
              />
            </label>
            <label className="admin-field">
              <span>Buffalo Rate (at 10 Fat)</span>
              <input
                type="number"
                step="0.01"
                value={selectedCustomerBuffaloRate}
                onChange={(e) => setSelectedCustomerBuffaloRate(e.target.value)}
                placeholder="Update buffalo rate"
              />
            </label>
            <button className="admin-save" type="submit">Update Customer</button>
          </form>}
          {showChangePassword && (selectedCustomer ? (
            <p className="admin-note">Active: {selectedCustomer.customerCode} | {selectedCustomer.name} | {selectedCustomer.mobile} | Cow Rate: {selectedCustomer.cowRate.toFixed(2)} | Buffalo Rate: {selectedCustomer.buffaloRate.toFixed(2)}</p>
          ) : (
            <p className="admin-note">Select a customer to update their password.</p>
          ))}

          <hr className="sidebar-divider" />
          <h4 className="sidebar-sub-title">Bulk Weekly Print</h4>
          <div className="admin-print-actions">
            <button className="admin-save" type="button" onClick={printAdminAllCustomersWeeklyBill}>Print All Weekly Bills</button>
          </div>
        </div>

        <hr className="sidebar-divider" />

        <div className="sidebar-section">
          <h3 className="sidebar-section-title sidebar-toggle" onClick={() => setShowDailyCollection((v) => !v)}>
            Daily Collection Summary <span className="sidebar-arrow">{showDailyCollection ? '▲' : '▼'}</span>
          </h3>
          {showDailyCollection && (
            <div className="admin-grid">
              <label className="admin-field">
                <span>Select Date</span>
                <input
                  type="text"
                  value={dailyCollectionDate}
                  onChange={(e) => setDailyCollectionDate(e.target.value)}
                  placeholder="dd/MM/yyyy"
                  list="daily-collection-dates"
                />
                <datalist id="daily-collection-dates">
                  {[...availableCollectionDates].reverse().map((date) => (
                    <option key={date} value={date} />
                  ))}
                </datalist>
                <p className="admin-note">Type date manually (dd/MM/yyyy) or pick a saved date.</p>
              </label>

              <div className="daily-collection-summary">
                <div className="daily-collection-block">
                  <h4>Morning</h4>
                  <p>Cow: {dailyCollectionSummary.morning.cowLiters.toFixed(2)} L</p>
                  <p>Buffalo: {dailyCollectionSummary.morning.buffaloLiters.toFixed(2)} L</p>
                  <p>Total: {dailyCollectionSummary.morning.totalLiters.toFixed(2)} L</p>
                </div>
                <div className="daily-collection-block">
                  <h4>Evening</h4>
                  <p>Cow: {dailyCollectionSummary.evening.cowLiters.toFixed(2)} L</p>
                  <p>Buffalo: {dailyCollectionSummary.evening.buffaloLiters.toFixed(2)} L</p>
                  <p>Total: {dailyCollectionSummary.evening.totalLiters.toFixed(2)} L</p>
                </div>
                <p className="daily-collection-total">Full Day Total: {dailyCollectionSummary.dayTotalLiters.toFixed(2)} L</p>
              </div>
            </div>
          )}
        </div>

        <hr className="sidebar-divider" />

        <div className="sidebar-section">
          <h3 className="sidebar-section-title sidebar-toggle" onClick={() => setShowAdminSettings((v) => !v)}>
            Admin Account Settings <span className="sidebar-arrow">{showAdminSettings ? '▲' : '▼'}</span>
          </h3>
          {showAdminSettings && <form className="admin-grid" onSubmit={saveAdminAccount}>
            <label className="admin-field">
              <span>Admin Mobile Number</span>
              <input
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={10}
                value={adminAccountForm.mobile}
                onChange={(e) => setAdminAccountForm((prev) => ({ ...prev, mobile: keepDigitsOnly(e.target.value) }))}
                placeholder="Admin mobile number"
              />
            </label>
            <label className="admin-field">
              <span>Admin Password</span>
              <div className="password-field">
                <input
                  type={showAdminPwd ? 'text' : 'password'}
                  value={adminAccountForm.password}
                  onChange={(e) => setAdminAccountForm((prev) => ({ ...prev, password: e.target.value }))}
                  placeholder="Admin password"
                />
                <button type="button" className="password-toggle" onClick={() => setShowAdminPwd((v) => !v)} aria-label={showAdminPwd ? 'Hide' : 'Show'}>
                  {showAdminPwd ? '🙈' : '👁'}
                </button>
              </div>
            </label>
            <p className="admin-note">Default: mobile 9999999999, password admin123</p>
            <button className="admin-save" type="submit">Update Admin Credentials</button>
          </form>}
        </div>
      </aside>

      <section className="admin-page" aria-label="Admin page">

      <div className="admin-top-row">

      <article className="admin-card">
        <h3>Select Customer</h3>
        <div className="admin-grid admin-grid--customer-picker">
          <label className="admin-field">
            <span>Customer</span>
            <input
              type="text"
              list="customer-picker-options-main"
              value={customerPickerInput}
              onChange={(e) => handleCustomerPickerChange(e.target.value)}
              placeholder="Type customer code or name"
            />
            <datalist id="customer-picker-options-main">
              {filteredCustomerPickerOptions.map((item) => (
                <option key={item.id} value={getCustomerPickerLabel(item)} />
              ))}
            </datalist>
          </label>
        </div>
        {selectedCustomer && (
          <p className="admin-note">Active: {selectedCustomer.customerCode} | {selectedCustomer.name} | {selectedCustomer.mobile}</p>
        )}
        <div className="admin-print-actions">
          <button className="admin-save" type="button" onClick={printAdminDailyBill}>Print Daily Bill</button>
          <button className="admin-save" type="button" onClick={printAdminWeeklyBill}>Print Weekly Bill</button>
        </div>
      </article>

      <article className="admin-card">
        <h3>{dailyForm.date} Collection Table</h3>
        <table className="customer-collection-table" aria-label="Selected date milk collection table">
          <thead>
            <tr>
              <th>Session</th>
              <th>Cow (L)</th>
              <th>Buffalo (L)</th>
              <th>Total (L)</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Morning</td>
              <td>{selectedDateCollectionSummary.morning.cowLiters.toFixed(2)}</td>
              <td>{selectedDateCollectionSummary.morning.buffaloLiters.toFixed(2)}</td>
              <td>{selectedDateCollectionSummary.morning.totalLiters.toFixed(2)}</td>
            </tr>
            <tr>
              <td>Evening</td>
              <td>{selectedDateCollectionSummary.evening.cowLiters.toFixed(2)}</td>
              <td>{selectedDateCollectionSummary.evening.buffaloLiters.toFixed(2)}</td>
              <td>{selectedDateCollectionSummary.evening.totalLiters.toFixed(2)}</td>
            </tr>
          </tbody>
          <tfoot>
            <tr>
              <td>Full Day Total</td>
              <td>{selectedDateCollectionSummary.dayCowLiters.toFixed(2)}</td>
              <td>{selectedDateCollectionSummary.dayBuffaloLiters.toFixed(2)}</td>
              <td>{selectedDateCollectionSummary.dayTotalLiters.toFixed(2)}</td>
            </tr>
          </tfoot>
        </table>
      </article>

      </div>

      <article className="admin-card">
        <h3>Daily Milk Processing (Date + Morning/Evening)</h3>
        <form className="admin-grid" onSubmit={saveDailyData}>
          <label className="admin-field">
            <span>Date (dd/mm/yyyy)</span>
            <input
              value={dailyForm.date}
              onChange={(e) => setDailyForm((prev) => ({ ...prev, date: e.target.value }))}
              placeholder="12/03/2026"
            />
          </label>
          <label className="admin-field">
            <span>Session</span>
            <select
              value={dailyForm.session}
              onChange={(e) => setDailyForm((prev) => ({ ...prev, session: e.target.value as Session }))}
            >
              <option value="morning">Morning</option>
              <option value="evening">Evening</option>
            </select>
          </label>
          <label className="admin-field">
            <span>Buffalo Milk (Liters)</span>
            <input
              ref={buffaloLitersInputRef}
              type="number"
              step="0.1"
              value={dailyForm.buffaloLiters}
              onChange={(e) => setDailyForm((prev) => ({ ...prev, buffaloLiters: e.target.value }))}
              onKeyDown={(e) => focusNextDailyField(e, buffaloFatInputRef)}
            />
          </label>
          <label className="admin-field">
            <span>Buffalo Fat</span>
            <input
              ref={buffaloFatInputRef}
              type="number"
              step="0.1"
              value={dailyForm.buffaloFat}
              onChange={(e) => setDailyForm((prev) => ({ ...prev, buffaloFat: e.target.value }))}
              onKeyDown={(e) => focusNextDailyField(e, cowLitersInputRef)}
            />
          </label>
          <label className="admin-field">
            <span>Buffalo Rate by Fat</span>
            <input type="number" step="0.01" value={dailyCalc.buffaloRate} readOnly />
          </label>
          <label className="admin-field">
            <span>Buffalo Amount</span>
            <input type="number" step="0.01" value={dailyCalc.buffaloAmount} readOnly />
          </label>
          <label className="admin-field">
            <span>Cow Milk (Liters)</span>
            <input
              ref={cowLitersInputRef}
              type="number"
              step="0.1"
              value={dailyForm.cowLiters}
              onChange={(e) => setDailyForm((prev) => ({ ...prev, cowLiters: e.target.value }))}
              onKeyDown={(e) => focusNextDailyField(e, cowFatInputRef)}
            />
          </label>
          <label className="admin-field">
            <span>Cow Fat</span>
            <input
              ref={cowFatInputRef}
              type="number"
              step="0.1"
              value={dailyForm.cowFat}
              onChange={(e) => setDailyForm((prev) => ({ ...prev, cowFat: e.target.value }))}
              onKeyDown={(e) => focusNextDailyField(e, saveDailyMilkButtonRef)}
            />
          </label>
          <label className="admin-field">
            <span>Cow Rate by Fat</span>
            <input type="number" step="0.01" value={dailyCalc.cowRate} readOnly />
          </label>
          <label className="admin-field">
            <span>Cow Amount</span>
            <input type="number" step="0.01" value={dailyCalc.cowAmount} readOnly />
          </label>
          <label className="admin-field">
            <span>Total Milk (Liters)</span>
            <input type="number" step="0.01" value={dailyCalc.totalMilk} readOnly />
          </label>
          <label className="admin-field">
            <span>Total Amount</span>
            <input type="number" step="0.01" value={dailyCalc.totalAmount} readOnly />
          </label>
          <button ref={saveDailyMilkButtonRef} className="admin-save" type="submit">Save Daily Milk</button>
        </form>
      </article>

      <article className="admin-card">
        <h3>Weekly Bill Summary</h3>
        <form className="admin-grid">
          <label className="admin-field">
            <span>From Date (dd/mm/yyyy)</span>
            <input
              value={weeklyForm.from}
              onChange={(e) => setWeeklyForm((prev) => ({ ...prev, from: e.target.value }))}
            />
          </label>
          <label className="admin-field">
            <span>To Date (dd/mm/yyyy)</span>
            <input
              value={weeklyForm.to}
              onChange={(e) => setWeeklyForm((prev) => ({ ...prev, to: e.target.value }))}
            />
          </label>
          <label className="admin-field">
            <span>Cow Total Liters</span>
            <input type="number" step="0.1" value={weeklyCalc.cowLiters} readOnly />
          </label>
          <label className="admin-field">
            <span>Cow Total Amount</span>
            <input type="number" step="0.01" value={weeklyCalc.cowAmount} readOnly />
          </label>
          <label className="admin-field">
            <span>Buffalo Total Liters</span>
            <input type="number" step="0.1" value={weeklyCalc.buffaloLiters} readOnly />
          </label>
          <label className="admin-field">
            <span>Buffalo Total Amount</span>
            <input type="number" step="0.01" value={weeklyCalc.buffaloAmount} readOnly />
          </label>
          <label className="admin-field">
            <span>Total Milk (Liters)</span>
            <input type="number" step="0.1" value={weeklyCalc.totalLiters} readOnly />
          </label>
          <label className="admin-field">
            <span>Total Amount</span>
            <input type="number" step="0.01" value={weeklyCalc.totalAmount} readOnly />
          </label>
        </form>
        <p className="admin-note">Weekly bill is now calculated automatically from saved daily milk entries for the selected date range.</p>
      </article>

    </section>
    </>
  )
}

function AddCustomerCard() {
  const [form, setForm] = useState({ name: '', contact: '', rate_per_liter: 30 })
  const createCustomer = useCreateCustomer()

  const canSubmit = form.name.trim().length > 1 && form.rate_per_liter > 0

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!canSubmit) return
    createCustomer.mutate(form, {
      onSuccess: () => setForm({ name: '', contact: '', rate_per_liter: 30 }),
    })
  }

  return (
    <Card title="Add customer">
      <form className="stack" onSubmit={submit}>
        <label className="field">
          <span>Name</span>
          <input
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            placeholder="Kanji Patel"
            required
          />
        </label>
        <div className="row">
          <label className="field">
            <span>Contact</span>
            <input
              value={form.contact}
              onChange={(e) => setForm((f) => ({ ...f, contact: e.target.value }))}
              placeholder="8784944404"
            />
          </label>
          <label className="field">
            <span>Rate (₹/L)</span>
            <input
              type="number"
              step="0.1"
              min={0}
              value={form.rate_per_liter}
              onChange={(e) => setForm((f) => ({ ...f, rate_per_liter: Number(e.target.value) }))}
            />
          </label>
        </div>
        <button className="primary" type="submit" disabled={!canSubmit || createCustomer.isPending}>
          {createCustomer.isPending ? 'Saving...' : 'Save customer'}
        </button>
      </form>
    </Card>
  )
}

type CustomerLite = { id: number; name: string; rate_per_liter: number }

interface AddEntryCardProps {
  date: string
  session: Session
  customers: CustomerLite[]
  selectedCustomer?: number
  onSelectCustomer: (id: number | undefined) => void
}

function AddEntryCard({ date, session, customers, selectedCustomer, onSelectCustomer }: AddEntryCardProps) {
  const createEntry = useCreateEntry()
  const [liters, setLiters] = useState('')
  const [fat, setFat] = useState('')

  const activeCustomer = useMemo(
    () => customers.find((c) => c?.id === selectedCustomer),
    [customers, selectedCustomer],
  )

  const amount = useMemo(() => {
    const qty = Number(liters) || 0
    const rate = activeCustomer?.rate_per_liter ?? 0
    return qty * rate
  }, [liters, activeCustomer])

  const canSubmit = Boolean(selectedCustomer && liters)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!canSubmit) return
    createEntry.mutate(
      {
        customer_id: selectedCustomer!,
        date,
        session,
        liters: Number(liters),
        fat: fat ? Number(fat) : undefined,
      },
      {
        onSuccess: () => {
          setLiters('')
          setFat('')
        },
      },
    )
  }

  return (
    <Card title="Add collection">
      <form className="stack" onSubmit={submit}>
        <label className="field">
          <span>Customer</span>
          <select
            value={selectedCustomer ?? ''}
            onChange={(e) => onSelectCustomer(Number(e.target.value))}
          >
            <option value="" disabled>
              Select customer
            </option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>

        <div className="row">
          <label className="field">
            <span>Liters</span>
            <input value={liters} onChange={(e) => setLiters(e.target.value)} type="number" step="0.1" />
          </label>
          <label className="field">
            <span>FAT</span>
            <input value={fat} onChange={(e) => setFat(e.target.value)} type="number" step="0.1" />
          </label>
        </div>

        <div className="amount">
          <div>
            <p className="muted">Rate</p>
            <strong>₹ {activeCustomer?.rate_per_liter?.toFixed(2) ?? '0.00'}</strong>
          </div>
          <div>
            <p className="muted">Amount</p>
            <strong>₹ {amount.toFixed(2)}</strong>
          </div>
        </div>

        <button className="primary" type="submit" disabled={!canSubmit || createEntry.isPending}>
          {createEntry.isPending ? 'Saving...' : 'Save collection'}
        </button>
      </form>
    </Card>
  )
}

interface WeekReceiptProps {
  customers?: Array<{ id: number; name: string }>
  selectedCustomer?: number
  onSelectCustomer: (id: number | undefined) => void
  report?: WeekReport
}

function WeekReceipt({ customers, selectedCustomer, onSelectCustomer, report }: WeekReceiptProps) {
  return (
    <div className="stack">
      <label className="field">
        <span>Customer</span>
        <select
          value={selectedCustomer ?? ''}
          onChange={(e) => onSelectCustomer(e.target.value ? Number(e.target.value) : undefined)}
        >
          <option value="" disabled>
            Choose customer
          </option>
          {customers?.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>

      {report ? (
        <>
          <div className="muted">
            {report.week_start} → {report.week_end}
          </div>
          <table className="data">
            <thead>
              <tr>
                <th>Date</th>
                <th>Shift</th>
                <th>Liters</th>
                <th>FAT</th>
                <th>Amount</th>
              </tr>
            </thead>
            <tbody>
              {report.items.map((row, idx) => (
                <tr key={`${row.date}-${idx}`}>
                  <td>{row.date}</td>
                  <td>{row.session === 'morning' ? 'Morning' : 'Evening'}</td>
                  <td>{row.liters.toFixed(2)}</td>
                  <td>{row.fat ? row.fat.toFixed(1) : '-'}</td>
                  <td>₹ {row.amount.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th colSpan={2}>Total</th>
                <th>{report.total_liters.toFixed(2)}</th>
                <th></th>
                <th>₹ {report.total_amount.toFixed(2)}</th>
              </tr>
            </tfoot>
          </table>
        </>
      ) : (
        <p className="muted">Pick a customer to see the 7-day receipt.</p>
      )}
    </div>
  )
}

function RateChartCard() {
  const { data: rates } = useRateChart()
  const createRate = useCreateRate()
  const deleteRate = useDeleteRate()
  const [form, setForm] = useState({ fat_value: 0, rate: 0 })

  const canSubmit = form.fat_value > 0 && form.rate > 0

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!canSubmit) return
    createRate.mutate(form, {
      onSuccess: () => setForm({ fat_value: 0, rate: 0 }),
    })
  }

  return (
    <Card title="Rate chart (FAT-based)">
      <div className="stack">
        <form className="stack" onSubmit={submit}>
          <div className="row">
            <label className="field">
              <span>FAT %</span>
              <input
                type="number"
                step="0.1"
                value={form.fat_value}
                onChange={(e) => setForm((f) => ({ ...f, fat_value: Number(e.target.value) }))}
                placeholder="1.0"
              />
            </label>
            <label className="field">
              <span>Rate (₹/L)</span>
              <input
                type="number"
                step="0.1"
                value={form.rate}
                onChange={(e) => setForm((f) => ({ ...f, rate: Number(e.target.value) }))}
                placeholder="8"
              />
            </label>
          </div>
          <button className="primary" type="submit" disabled={!canSubmit || createRate.isPending}>
            {createRate.isPending ? 'Adding...' : 'Add rate'}
          </button>
        </form>

        {rates && rates.length > 0 ? (
          <table className="data">
            <thead>
              <tr>
                <th>FAT %</th>
                <th>Rate (₹/L)</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rates.map((r) => (
                <tr key={r.id}>
                  <td>{r.fat_value.toFixed(1)}%</td>
                  <td>₹ {r.rate.toFixed(2)}</td>
                  <td>
                    <button
                      onClick={() => r.id && deleteRate.mutate(r.id)}
                      style={{ padding: '4px 8px', fontSize: '12px' }}
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="muted">No rates yet. Add FAT-based rates (e.g., FAT 1.0 = ₹8, FAT 2.0 = ₹16).</p>
        )}
      </div>
    </Card>
  )
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="card-shell">
      <h3>{title}</h3>
      {children}
    </div>
  )
}

void AddCustomerCard
void AddEntryCard
void WeekReceipt
void RateChartCard
