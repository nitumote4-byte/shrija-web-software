import {
  fireAssayCornetFromArchive,
  fireAssaySampleWeightFromArchive,
  fireAssayUnusedFromArchive,
  parseFireAssaySampleWeight,
  totalFromFireAssaySamples,
  unusedSampleWeightGrams,
  unusedSampleWeightMg,
} from './fireAssaySampleWeight'
import { getActiveTenantId, tenantGet } from './tenant'
import { getStoreCache, getStoreVersion, setStoreCache } from './tenantCache'
import { getSession } from './auth'
import { canChangeLockedRecords, LOCKED_RECORD_MESSAGE } from './roles'
import {
  BILL_GENERATED_DELETE_BLOCKED,
  deleteInvoiceById as removeInvoiceRecord,
  deleteRequestFromBillingWorkflow as removeRequestBillingRecords,
  existingRequestNosAmong,
  hasGeneratedBillForRequest as invoicesExistForRequest,
} from './requestBillingDeletion'
import {
  applyInvoiceTombstones,
  canDeleteInvoiceForCentre,
  makeInvoiceTombstone,
  unionInvoiceTombstones,
  type InvoiceTombstone,
} from './invoiceTombstones'
import { rememberPendingInvoiceTombstone } from './pendingInvoiceTombstones'
import {
  applyFinancialTombstones,
  canDeleteFinancialRowForCentre,
  makeFinancialTombstone,
  unionFinancialTombstones,
  type FinancialTombstone,
} from './financialTombstones'
import { rememberPendingFinancialTombstone } from './pendingFinancialTombstones'
import {
  ensureVoucherItemMasterName,
  matchItemMasterName,
  type EnsureItemMasterResult,
} from '../utils/itemCategoryMatch'
import { isOrphanPartyId } from '../utils/resolveParty'
import { normalizePartyName } from '../utils/voucherPartyMatch'
import { nextInvoiceNo, nextKeyedDocumentNo, nextMonthlyInvoiceNo } from '../utils/documentNumbers'
import { applyNotifiedHallmarkingRate } from '../utils/hallmarkingRates'
import { getWorkingPeriodName, recordBelongsToPeriod, workingPeriodStamp } from './operationalPeriod'
import {
  calcXrfAverage,
  DEFAULT_XRF_STANDARD_SETTINGS,
  DEFAULT_XRF_TYPE,
  defaultXrfStandards,
  isDuplicateXrfStandard,
  normalizeXrfStandard,
  normalizeXrfStandardCheck,
  normalizeXrfStandardSettings,
  normalizeXrfTime,
  parseXrfNumber,
  roundXrfValue,
  sortXrfStandards,
  validateXrfCheckInput,
  xrfDuplicateError,
  type XrfCheckSaveResult,
  type XrfStandard,
  type XrfStandardCheck,
  type XrfStandardSettings,
} from './xrfStandards'
import {
  calculateOtherServiceTotal,
  defaultUnitForKind,
  defaultRateBasisForUnit,
  ensureOtherServiceTypes,
  fundModeOf,
  isOtherServiceFund,
  money2,
  nextOtherServiceReceiptNo,
  nextOtherServiceSlipNo,
  normalizeOtherServiceLineItems,
  normalizeOtherServiceWeightLineItems,
  normalizeSlipPrefix,
  OTHER_SERVICE_FUND_SOURCE,
  otherServiceFundRemarks,
  pendingAmountOf,
  paymentStatusOf,
  sanitizeOtherServicesStorePayload,
  summarizeOtherServiceItems,
  totalPiecesOf,
  totalWeightOf,
  validateOtherServiceInput,
  type OtherService,
  type OtherServiceAudit,
  type OtherServiceKind,
  type OtherServiceLineItem,
  type OtherServiceLineItemInput,
  type OtherServicePaymentMode,
  type OtherServiceRateBasis,
  type OtherServiceReceipt,
  type OtherServiceType,
  type OtherServiceUnit,
} from './otherServices'
import {
  calcPartyBalance,
  computeInvoicePaymentStatuses,
  fundSettlementAmount,
  fundTdsAmount,
} from '../../server/src/invoicePaymentStatus.ts'

export { calcPartyBalance, computeInvoicePaymentStatuses, fundSettlementAmount, fundTdsAmount }

export type {
  XrfCheckSaveResult,
  XrfDuplicateMode,
  XrfStandard,
  XrfStandardCheck,
  XrfStandardSettings,
} from './xrfStandards'

export type Party = {
  id: string
  name: string
  phone: string
  address: string
  gstin: string
  createdAt: string
  transactionType: 'Cash' | 'Credit' | 'Bank'
  licenseNo: string
  state: string
  stateCode: string
  groupName: string
  skipMinBill: boolean
  skipRejectedPics: boolean
  skipCutting: boolean
  igstApplicable: boolean
  discount: number
  minBillCalc: boolean
  /** Off-Site outlet scope — OSC users only see their centre */
  centreId?: string
  centreKind?: 'main' | 'osc'
}

export type Category = {
  id: string
  name: string
  purity: string
  metal: 'Gold' | 'Silver' | 'Platinum'
  rate: number
}

/** GoldShark-style jewellery type names (New Category module) */
export type JewelleryCategory = {
  id: string
  name: string
}

export type OscTransferStatus =
  | 'pending_local'
  | 'sent_to_main'
  | 'assay_in_lab'
  | 'returned_to_osc'

export type HallmarkRequest = {
  id: string
  requestNo: string
  partyId: string
  partyName: string
  categoryId: string
  categoryName: string
  pieces: number
  weight: number
  purity: string
  status: 'Pending' | 'In Progress' | 'Assayed' | 'Hallmarked' | 'Billed' | 'Delivered'
  source: 'Manual' | 'Auto'
  date: string
  remarks: string
  item?: string
  receiptNo?: string
  jobCardNo?: string
  night?: string
  /** Working Operational Financial Period name at create time, e.g. "2026-27". */
  operationalPeriod?: string
  /** Centre / outlet where job was received */
  centreId?: string
  centreKind?: 'main' | 'osc'
  /** OSC sample handoff to Main lab */
  oscTransferStatus?: OscTransferStatus
  sentToMainAt?: string
  returnedToOscAt?: string
}

export type RoughSheetEntry = {
  id: string
  partyId: string
  partyName: string
  item: string
  pic: number
  weight: number
  purity: string
  sampleWeight: number
  sampleQty: number
  samplingMethod: string
  cml: string
  status: 'Pending' | 'Accepted' | 'Rejected' | 'Completed'
  shift: string
  date: string
  address: string
  requestNo?: string
  jobCardNo?: string
  /** True after Job Card No was saved (Gold Shark: Save before Complete) */
  jobCardSaved?: boolean
  co?: string
  sampleTagId?: string
  /** Cornet / residue bead recovered by Fire Assay, in milligrams. */
  cornet?: number
  /**
   * Where `cornet` came from. Fire Assay refreshes its own values but never
   * overwrites a figure the operator typed on the day sheet.
   */
  cornetSource?: 'manual' | 'fire-assay'
  /** Unused sample return (grams) persisted from Fire Assay: drawn − assayed strips. */
  unusedSample?: number
  rejectPic?: number
  operationalPeriod?: string
  centreId?: string
  centreKind?: 'main' | 'osc'
}

/** Line on Invoice Cum Delivery Challan (persisted for reprint / update). */
export type InvoiceLine = {
  description: string
  purity: string
  pcsRec: number
  hm: number
  rej: number
  melt: number
  rate: number
  amount: number
}

export type Invoice = {
  id: string
  invoiceNo: string
  partyName: string
  requestNo: string
  amount: number
  tax: number
  total: number
  status: 'Unpaid' | 'Paid' | 'Partial'
  date: string
  /** Full challan snapshot — pushed to Railway with store flush */
  requestDate?: string
  partyId?: string
  partyAddress?: string
  partyGstin?: string
  partyCml?: string
  placeOfSupply?: string
  stateCode?: string
  sac?: string
  lines?: InvoiceLine[]
  weightReceived?: number
  sampleWeight?: number
  unusedSample?: number
  /** Protect an operator-edited invoice value from rough-sheet backfill. */
  unusedSampleEdited?: boolean
  /** Wt. of Residue / Firebox Sample Returned */
  fireboxScrap?: number
  weightReturned?: number
  cgst?: number
  sgst?: number
  igst?: number
  useIgst?: boolean
  /** Shortfall vs Invoice Settings minimum, once per request. Not a line item. */
  minChargeAdjustment?: number
  careOf?: string
  invoiceDateTime?: string
  updatedAt?: string
  operationalPeriod?: string
  centreId?: string
  centreKind?: 'main' | 'osc'
}

export type MonthlyInvoiceLine = {
  requestNo: string
  partyName: string
  date: string
  articlesHm: number
  amount: number
}

export type MonthlyInvoice = {
  id: string
  invoiceNo: string
  partyId: string
  partyName: string
  partyGstin: string
  partyCml: string
  placeOfSupply: string
  stateCode: string
  date: string
  invoiceDateTime: string
  period: string
  sac: string
  requestNos: string[]
  lines: MonthlyInvoiceLine[]
  amount: number
  cgst: number
  sgst: number
  igst: number
  tax: number
  total: number
  useIgst: boolean
  status: 'Unpaid' | 'Paid' | 'Partial'
  updatedAt?: string
  operationalPeriod?: string
  centreId?: string
  centreKind?: 'main' | 'osc'
}

export type FundEntry = {
  id: string
  date: string
  source: string
  /** Cash, bank, UPI, or cheque actually received. */
  amount: number
  /**
   * TDS deducted by the client. Clears the bill together with `amount`,
   * and is not treated as cash in hand.
   */
  tdsAmount?: number
  mode: 'Cash' | 'UPI' | 'Bank' | 'Cheque'
  remarks: string
  voucherNo?: string
  partyId?: string
  partyName?: string
  chequeNo?: string
  bankName?: string
  operationalPeriod?: string
  centreId?: string
  centreKind?: 'main' | 'osc'
}

export type ExpenseEntry = {
  id: string
  date: string
  /** Product / expense label (legacy: category) */
  category: string
  /** Base / taxable amount */
  amount: number
  /** Vendor name (legacy: paidTo) */
  paidTo: string
  remarks: string
  mode?: 'Cash' | 'Bank' | 'UPI' | 'Cheque'
  partyId?: string
  partyName?: string
  product?: string
  gstAmount?: number
  gstRate?: number
  /** amount + gst */
  grossAmount?: number
  operationalPeriod?: string
  centreId?: string
  centreKind?: 'main' | 'osc'
}

/** Vendor / supplier used on Expense Entry (GoldShark purchase party). */
export type PurchaseParty = {
  id: string
  name: string
  product: string
  address: string
  gstin: string
  gstRate: number
  phone: string
  igstApplicable: boolean
  createdAt: string
  centreId?: string
  centreKind?: 'main' | 'osc'
}

export type FireAssay = {
  id: string
  assayNo: string
  requestNo: string
  partyName: string
  sampleWeight: number
  purityFound: number
  declaredPurity: string
  status: 'In Lab' | 'Completed'
  date: string
  analyst: string
  operationalPeriod?: string
  assayType:
    | 'Cg Auto'
    | 'Cornet Auto'
    | 'Cornet MS M2'
    | 'Manual'
}

export type StockItem = {
  id: string
  name: string
  unit: string
  quantity: number
  minLevel: number
  location: 'QM' | 'Lab'
}

export type TouchRecord = {
  id: string
  touchNo: string
  partyName: string
  metal: string
  declaredTouch: string
  foundTouch: string
  weight: number
  date: string
  amount: number
  operationalPeriod?: string
  centreId?: string
  centreKind?: 'main' | 'osc'
}

export type XrayEntry = {
  id: string
  sheetNo: string
  requestNo: string
  partyName: string
  reading: number
  purity: string
  date: string
  operationalPeriod?: string
  centreId?: string
  centreKind?: 'main' | 'osc'
}

export type PendingRoughRequest = {
  id: string
  partyId: string
  partyName: string
  item: string
  pic: number
  weight: number
  purity: string
  requestNo: string
  receiptNo: string
  jobCardNo: string
  cml: string
  night: string
  date: string
  status: 'Pending' | 'Saved'
  ahcFileName?: string
  operationalPeriod?: string
  centreId?: string
  centreKind?: 'main' | 'osc'
}

type StoreShape = {
  parties: Party[]
  categories: Category[]
  /** Jewellery type names for New Category / Manual Request */
  jewelleryCategories: JewelleryCategory[]
  requests: HallmarkRequest[]
  roughSheets: RoughSheetEntry[]
  pendingRough: PendingRoughRequest[]
  invoices: Invoice[]
  monthlyInvoices: MonthlyInvoice[]
  /** Explicit deletions so OSC invoice removes survive Main writes and 409 unions. */
  deletedInvoices: InvoiceTombstone[]
  /** Explicit deletions so fund/expense/monthly removes survive stale PUTs and 409 unions. */
  deletedFunds: FinancialTombstone[]
  deletedExpenses: FinancialTombstone[]
  deletedMonthlyInvoices: FinancialTombstone[]
  funds: FundEntry[]
  expenses: ExpenseEntry[]
  purchaseParties: PurchaseParty[]
  fireAssays: FireAssay[]
  stock: StockItem[]
  touches: TouchRecord[]
  xray: XrayEntry[]
  xrfStandardChecks: XrfStandardCheck[]
  xrfStandards: XrfStandard[]
  xrfStandardSettings: XrfStandardSettings
  otherServiceTypes: OtherServiceType[]
  otherServices: OtherService[]
  otherServiceReceipts: OtherServiceReceipt[]
  otherServiceAudit: OtherServiceAudit[]
}

function emptyStore(): StoreShape {
  return {
    parties: [],
    categories: [],
    jewelleryCategories: [],
    requests: [],
    roughSheets: [],
    pendingRough: [],
    invoices: [],
    monthlyInvoices: [],
    deletedInvoices: [],
    deletedFunds: [],
    deletedExpenses: [],
    deletedMonthlyInvoices: [],
    funds: [],
    expenses: [],
    purchaseParties: [],
    fireAssays: [],
    stock: [],
    touches: [],
    xray: [],
    xrfStandardChecks: [],
    xrfStandards: [],
    xrfStandardSettings: { ...DEFAULT_XRF_STANDARD_SETTINGS },
    otherServiceTypes: [],
    otherServices: [],
    otherServiceReceipts: [],
    otherServiceAudit: [],
  }
}

function uid(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
}

function today() {
  return new Date().toISOString().slice(0, 10)
}

function numberingPeriod() {
  return getWorkingPeriodName()
}

function periodStamp() {
  return workingPeriodStamp()
}

function loadInvoiceNumberingSettings(): { prefix: string; startFrom: string | number } {
  try {
    const raw = tenantGet('shrija-invoice-settings')
    if (!raw) return { prefix: 'SMG', startFrom: 1 }
    const parsed = JSON.parse(raw) as { prefix?: string; startFrom?: string }
    return {
      prefix: parsed.prefix || 'SMG',
      startFrom: parsed.startFrom || 1,
    }
  } catch {
    return { prefix: 'SMG', startFrom: 1 }
  }
}

function nextHmRequestNo(data: StoreShape, date: string) {
  return nextKeyedDocumentNo({
    key: 'HM',
    existing: data.requests.map((r) => ({
      no: r.requestNo,
      date: r.date,
      operationalPeriod: r.operationalPeriod,
    })),
    date,
    periodName: numberingPeriod(),
  })
}

function keepInWorkingPeriod<T extends { operationalPeriod?: string; date?: string; invoiceDateTime?: string }>(
  rows: T[],
  working: string,
) {
  return rows.filter((row) => recordBelongsToPeriod(row, working))
}

function scopeStoreForWorkingPeriod(data: StoreShape): StoreShape {
  const working = numberingPeriod()
  return {
    ...data,
    requests: keepInWorkingPeriod(data.requests, working),
    roughSheets: keepInWorkingPeriod(data.roughSheets, working),
    pendingRough: keepInWorkingPeriod(data.pendingRough, working),
    invoices: keepInWorkingPeriod(data.invoices, working),
    monthlyInvoices: keepInWorkingPeriod(data.monthlyInvoices || [], working),
    funds: keepInWorkingPeriod(data.funds, working),
    expenses: keepInWorkingPeriod(data.expenses, working),
    touches: keepInWorkingPeriod(data.touches, working),
    xray: keepInWorkingPeriod(data.xray, working),
    otherServices: keepInWorkingPeriod(data.otherServices || [], working),
    otherServiceReceipts: keepInWorkingPeriod(data.otherServiceReceipts || [], working),
  }
}

function nowIso() {
  return new Date().toISOString()
}

function sessionCentreStamp(forRequest = false): {
  centreId: string
  centreKind: 'main' | 'osc'
  oscTransferStatus?: OscTransferStatus
} {
  const s = getSession()
  const centreId = s?.centreId || 'main'
  const centreKind = s?.centreKind === 'osc' ? 'osc' : 'main'
  return {
    centreId,
    centreKind,
    ...(forRequest && centreKind === 'osc' ? { oscTransferStatus: 'pending_local' as const } : {}),
  }
}

export function oscTransferLabel(status?: OscTransferStatus | null) {
  switch (status) {
    case 'pending_local':
      return 'OSC local'
    case 'sent_to_main':
      return 'Sent to Main'
    case 'assay_in_lab':
      return 'In Main Lab'
    case 'returned_to_osc':
      return 'Returned to OSC'
    default:
      return ''
  }
}

/** Active OSC outlet id when logged into an Off-Site centre. */
export function oscDataScopeId(): string | null {
  const s = getSession()
  if (s?.centreKind !== 'osc') return null
  return s.centreId || null
}

/** True when row belongs to an Off-Site outlet (not Main). */
function isOscRecord(meta?: { centreId?: string; centreKind?: 'main' | 'osc' } | null) {
  if (!meta) return false
  if (meta.centreKind === 'osc') return true
  if (meta.centreId && meta.centreId !== 'main') return true
  return false
}

function matchesCentreScope(
  scopeId: string,
  meta?: { centreId?: string; centreKind?: 'main' | 'osc' } | null,
) {
  if (!meta) return false
  if (meta.centreId) return meta.centreId === scopeId
  if (meta.centreKind === 'osc') {
    const s = getSession()
    return s?.centreKind === 'osc' && (s.centreId || 'main') === scopeId
  }
  return false
}

function matchesMainScope(meta?: { centreId?: string; centreKind?: 'main' | 'osc' } | null) {
  // Untagged legacy rows count as Main; OSC-tagged rows stay on OSC only
  return !isOscRecord(meta)
}

/**
 * Centre-scoped store for UI:
 * - OSC login → only that outlet
 * - Main login → Main only (OSC funds/bills/parties do not mix)
 * Lab still uses getAllRaw() for OSC sample assay queue.
 */
function scopeStoreForSession(data: StoreShape): StoreShape {
  const session = getSession()
  const oscId = oscDataScopeId()

  const filterMoneyAndParties = (
    match: (meta?: { centreId?: string; centreKind?: 'main' | 'osc' } | null) => boolean,
    requestMatch: (r: HallmarkRequest) => boolean,
  ) => {
    const requests = data.requests.filter(requestMatch)
    const requestNos = new Set(requests.map((r) => r.requestNo))

    const roughSheets = data.roughSheets.filter((r) => {
      if (match(r)) return true
      if (r.requestNo && requestNos.has(r.requestNo)) return true
      if (r.requestNo) {
        const req = findRequestByNo(data, r.requestNo)
        return req ? requestMatch(req) : false
      }
      return false
    })

    const parties = data.parties.filter((p) => match(p))
    const pendingRough = data.pendingRough.filter((r) => {
      if (match(r)) return true
      const party = data.parties.find((p) => p.id === r.partyId)
      return match(party)
    })

    const invoices = data.invoices.filter((inv) => {
      if (match(inv)) return true
      if (inv.requestNo && requestNos.has(inv.requestNo)) return true
      if (inv.requestNo) {
        const req = findRequestByNo(data, inv.requestNo)
        return req ? requestMatch(req) : false
      }
      if (inv.partyId) {
        const party = data.parties.find((p) => p.id === inv.partyId)
        return match(party)
      }
      return false
    })

    const monthlyInvoices = (data.monthlyInvoices || []).filter((inv) => {
      if (match(inv)) return true
      if (inv.partyId) {
        const party = data.parties.find((p) => p.id === inv.partyId)
        return match(party)
      }
      return (inv.requestNos || []).some((no) => requestNos.has(no))
    })

    // Funds: strict centre tag only — never inherit via party (avoids OSC↔Main mix)
    const funds = data.funds.filter((f) => match(f))
    const expenses = data.expenses.filter((e) => match(e))
    const purchaseParties = (data.purchaseParties || []).filter((p) => match(p))
    const touches = data.touches.filter((t) => match(t))
    const xray = data.xray.filter((x) => {
      if (match(x)) return true
      if (x.requestNo && requestNos.has(x.requestNo)) return true
      return false
    })
    const xrfStandardChecks = (data.xrfStandardChecks || []).filter((c) => match(c))
    const fireAssays = data.fireAssays.filter(
      (fa) => fa.requestNo && requestNos.has(fa.requestNo),
    )
    const jewelleryCategories = data.jewelleryCategories
    const otherServiceTypes = data.otherServiceTypes || []
    const otherServices = (data.otherServices || []).filter((r) => match(r))
    const otherServiceReceipts = (data.otherServiceReceipts || []).filter((r) => match(r))
    const otherServiceAudit = (data.otherServiceAudit || []).filter((r) => match(r))

    return {
      ...data,
      parties,
      requests,
      roughSheets,
      pendingRough,
      invoices,
      monthlyInvoices,
      funds,
      expenses,
      purchaseParties,
      touches,
      xray,
      xrfStandardChecks,
      fireAssays,
      jewelleryCategories,
      otherServiceTypes,
      otherServices,
      otherServiceReceipts,
      otherServiceAudit,
    }
  }

  if (oscId) {
    return filterMoneyAndParties(
      (meta) => matchesCentreScope(oscId, meta),
      (r) => matchesCentreScope(oscId, r),
    )
  }

  // Main / QM / admin desk — exclude OSC outlet operational data
  if (!session || session.centreKind !== 'osc') {
    return filterMoneyAndParties(matchesMainScope, (r) => matchesMainScope(r))
  }

  return data
}

/** Normalize 22K916 / 916 / 22k → category purity code */
export function normalizePurityCode(raw: string): string {
  const s = String(raw || '')
  if (/925|silver/i.test(s)) return '925'
  if (/999|24\s*k/i.test(s)) return '999'
  if (/750|18\s*k/i.test(s)) return '750'
  if (/585|14\s*k/i.test(s)) return '585'
  if (/916|22\s*k/i.test(s)) return '916'
  const all = s.match(/\d{3}/g)
  return all?.[all.length - 1] || '916'
}

function findCategory(data: StoreShape, purityRaw: string) {
  const code = normalizePurityCode(purityRaw)
  return (
    data.categories.find((c) => normalizePurityCode(c.purity) === code) ??
    data.categories.find((c) => c.purity === code) ??
    data.categories[0]
  )
}

/** Assay sheets write job cards as "1_127506513" (lot_job); day sheets store "127506513". */
function normalizeJobCardKey(raw: string | undefined | null): string {
  const value = String(raw || '').trim()
  if (!value) return ''
  const lotPrefixed = /^\d+\s*[_\-/]\s*(.+)$/.exec(value)
  return (lotPrefixed ? lotPrefixed[1] : value).trim().toLowerCase()
}

function findRequestByNo(data: StoreShape, requestNo: string) {
  if (!requestNo) return undefined
  return data.requests.find((r) => r.requestNo === requestNo)
}

/** First request for each Request No. Rebuilt when the store is saved or reloaded. */
let requestIndexVersion = -1
let requestIndex: Map<string, HallmarkRequest> | null = null

function requestsByNo(): Map<string, HallmarkRequest> {
  const version = getStoreVersion()
  if (requestIndex && requestIndexVersion === version) return requestIndex
  const data = load()
  const map = new Map<string, HallmarkRequest>()
  for (const req of data.requests) {
    if (req.requestNo && !map.has(req.requestNo)) map.set(req.requestNo, req)
  }
  requestIndex = map
  requestIndexVersion = version
  return map
}

/**
 * Allowed Request Nos for one centre. Rebuilt when the store is saved or
 * reloaded. The membership rules match a fresh scan of requests + rough sheets.
 */
let allowedRequestVersion = -1
const allowedRequestsByCentre = new Map<string, Set<string>>()

function allowedRequestNos(centreId?: string): Set<string> {
  const version = getStoreVersion()
  if (version !== allowedRequestVersion) {
    allowedRequestVersion = version
    allowedRequestsByCentre.clear()
  }
  const key = centreId || ''
  const cached = allowedRequestsByCentre.get(key)
  if (cached) return cached
  const data = load()
  const allowed = new Set<string>()
  for (const req of data.requests) {
    if (centreId && req.centreId && req.centreId !== centreId) continue
    if (req.requestNo) allowed.add(req.requestNo)
  }
  for (const row of data.roughSheets) {
    if (centreId && row.centreId && row.centreId !== centreId) continue
    if (row.requestNo) allowed.add(row.requestNo)
  }
  allowedRequestsByCentre.set(key, allowed)
  return allowed
}

/** Centre-scoped Request Nos allowed when matching Fire Assay archive rows. */
function fireAssayLookupOpts(requestNo?: string, centreId?: string) {
  const allowed = allowedRequestNos(centreId)
  return {
    requestNo,
    allowRequestNo: (no: string) => allowed.has(no),
  }
}

function seed(): StoreShape {
  const parties: Party[] = [
    {
      id: 'p1',
      name: 'Rajesh Jewellers',
      phone: '9876543210',
      address: 'MG Road, City',
      gstin: '27AAAAA0000A1Z5',
      createdAt: today(),
      transactionType: 'Cash',
      licenseNo: 'LIC-1001',
      state: 'Maharashtra',
      stateCode: '27',
      groupName: '',
      skipMinBill: false,
      skipRejectedPics: true,
      skipCutting: true,
      igstApplicable: false,
      discount: 0,
      minBillCalc: false,
    },
    {
      id: 'p2',
      name: 'Shree Gold Palace',
      phone: '9123456780',
      address: 'Market Yard',
      gstin: '27BBBBB0000B1Z5',
      createdAt: today(),
      transactionType: 'Credit',
      licenseNo: 'LIC-1002',
      state: 'Maharashtra',
      stateCode: '27',
      groupName: '',
      skipMinBill: false,
      skipRejectedPics: false,
      skipCutting: false,
      igstApplicable: false,
      discount: 0,
      minBillCalc: false,
    },
    {
      id: 'p3',
      name: 'Mehta Ornaments',
      phone: '9988776655',
      address: 'Station Road',
      gstin: '',
      createdAt: today(),
      transactionType: 'Cash',
      licenseNo: 'LIC-1003',
      state: 'Gujarat',
      stateCode: '24',
      groupName: '',
      skipMinBill: true,
      skipRejectedPics: true,
      skipCutting: false,
      igstApplicable: false,
      discount: 0,
      minBillCalc: false,
    },
  ]

  const categories: Category[] = [
    { id: 'c1', name: '22K Jewellery', purity: '916', metal: 'Gold', rate: 75 },
    { id: 'c2', name: '18K Jewellery', purity: '750', metal: 'Gold', rate: 75 },
    { id: 'c3', name: 'Silver Articles', purity: '925', metal: 'Silver', rate: 35 },
    { id: 'c4', name: '14K Jewellery', purity: '585', metal: 'Gold', rate: 75 },
  ]

  const requests: HallmarkRequest[] = [
    {
      id: 'r1',
      requestNo: 'HM-2026-001',
      partyId: 'p1',
      partyName: 'Rajesh Jewellers',
      categoryId: 'c1',
      categoryName: '22K Jewellery',
      pieces: 24,
      weight: 86.42,
      purity: '916',
      status: 'In Progress',
      source: 'Manual',
      date: today(),
      remarks: 'Urgent delivery',
    },
    {
      id: 'r2',
      requestNo: 'HM-2026-002',
      partyId: 'p2',
      partyName: 'Shree Gold Palace',
      categoryId: 'c2',
      categoryName: '18K Jewellery',
      pieces: 12,
      weight: 42.1,
      purity: '750',
      status: 'Pending',
      source: 'Auto',
      date: today(),
      remarks: '',
    },
    {
      id: 'r3',
      requestNo: 'HM-2026-003',
      partyId: 'p3',
      partyName: 'Mehta Ornaments',
      categoryId: 'c3',
      categoryName: 'Silver Articles',
      pieces: 40,
      weight: 210.5,
      purity: '925',
      status: 'Assayed',
      source: 'Manual',
      date: today(),
      remarks: 'Chain lot',
    },
  ]

  return {
    parties,
    categories,
    jewelleryCategories: [] as JewelleryCategory[],
    requests,
    roughSheets: [
      {
        id: 'rs1',
        partyId: 'p1',
        partyName: 'Rajesh Jewellers',
        item: 'Necklace Set',
        pic: 12,
        weight: 48.25,
        purity: '916',
        sampleWeight: 0.8,
        sampleQty: 1,
        samplingMethod: 'Drill',
        cml: 'CML-77821',
        status: 'Pending',
        shift: 'Day',
        date: today(),
        address: 'MG Road, City',
        requestNo: 'RQ-260721-01',
      },
      {
        id: 'rs2',
        partyId: 'p1',
        partyName: 'Rajesh Jewellers',
        item: 'Bangles',
        pic: 8,
        weight: 62.1,
        purity: '916',
        sampleWeight: 0.5,
        sampleQty: 1,
        samplingMethod: 'Cut',
        cml: 'CML-77822',
        status: 'Pending',
        shift: 'Day',
        date: today(),
        address: 'MG Road, City',
        requestNo: 'RQ-260721-02',
      },
      {
        id: 'rs3',
        partyId: 'p2',
        partyName: 'Shree Gold Palace',
        item: 'Earrings',
        pic: 20,
        weight: 28.4,
        purity: '750',
        sampleWeight: 0.4,
        sampleQty: 2,
        samplingMethod: 'Drill',
        cml: 'CML-77830',
        status: 'Pending',
        shift: 'Night',
        date: today(),
        address: 'Market Yard',
        requestNo: 'RQ-260721-03',
      },
      {
        id: 'rs4',
        partyId: 'p3',
        partyName: 'Mehta Ornaments',
        item: 'Silver Chain',
        pic: 15,
        weight: 95.6,
        purity: '925',
        sampleWeight: 1.0,
        sampleQty: 1,
        samplingMethod: 'Scrap',
        cml: 'CML-77840',
        status: 'Pending',
        shift: 'Day',
        date: today(),
        address: 'Station Road',
        requestNo: 'RQ-260721-04',
      },
    ],
    pendingRough: [
      {
        id: 'pr1',
        partyId: 'p1',
        partyName: 'Rajesh Jewellers',
        item: 'Necklace Set',
        pic: 12,
        weight: 48.25,
        purity: '916',
        requestNo: 'RQ-260721-01',
        receiptNo: 'RC-1001',
        jobCardNo: 'JC-4501',
        cml: 'CML-77821',
        night: 'Day',
        date: today(),
        status: 'Pending',
      },
      {
        id: 'pr2',
        partyId: 'p1',
        partyName: 'Rajesh Jewellers',
        item: 'Bangles',
        pic: 8,
        weight: 62.1,
        purity: '916',
        requestNo: 'RQ-260721-02',
        receiptNo: 'RC-1002',
        jobCardNo: 'JC-4502',
        cml: 'CML-77822',
        night: 'Day',
        date: today(),
        status: 'Pending',
      },
      {
        id: 'pr3',
        partyId: 'p2',
        partyName: 'Shree Gold Palace',
        item: 'Earrings',
        pic: 20,
        weight: 28.4,
        purity: '750',
        requestNo: 'RQ-260721-03',
        receiptNo: 'RC-1003',
        jobCardNo: 'JC-4503',
        cml: 'CML-77830',
        night: 'Night',
        date: today(),
        status: 'Pending',
      },
      {
        id: 'pr4',
        partyId: 'p3',
        partyName: 'Mehta Ornaments',
        item: 'Silver Chain',
        pic: 15,
        weight: 95.6,
        purity: '925',
        requestNo: 'RQ-260721-04',
        receiptNo: 'RC-1004',
        jobCardNo: 'JC-4504',
        cml: 'CML-77840',
        night: 'Day',
        date: today(),
        status: 'Pending',
      },
    ],
    invoices: [
      {
        id: 'inv1',
        invoiceNo: 'INV-2026-001',
        partyName: 'Rajesh Jewellers',
        requestNo: 'HM-2026-001',
        amount: 1080,
        tax: 194.4,
        total: 1274.4,
        status: 'Unpaid',
        date: today(),
      },
    ],
    monthlyInvoices: [],
    deletedInvoices: [],
    deletedFunds: [],
    deletedExpenses: [],
    deletedMonthlyInvoices: [],
    funds: [
      {
        id: 'f1',
        date: today(),
        source: 'Counter collection',
        amount: 15000,
        mode: 'Cash',
        remarks: 'Opening float',
        voucherNo: '1',
        partyName: 'Counter collection',
        chequeNo: '',
        bankName: '',
      },
    ],
    expenses: [
      {
        id: 'e1',
        date: today(),
        category: 'Chemicals',
        amount: 2500,
        paidTo: 'Lab Supplies Co.',
        remarks: 'Nitric acid restock',
        mode: 'Cash',
        product: 'Chemicals',
        partyName: 'Lab Supplies Co.',
        gstAmount: 0,
        gstRate: 0,
        grossAmount: 2500,
      },
    ],
    purchaseParties: [],
    fireAssays: [
      {
        id: 'fa1',
        assayNo: 'FA-2026-001',
        requestNo: 'HM-2026-003',
        partyName: 'Mehta Ornaments',
        sampleWeight: 0.25,
        purityFound: 924.5,
        declaredPurity: '925',
        status: 'Completed',
        date: today(),
        analyst: 'Lab Tech 1',
        assayType: 'Manual',
      },
    ],
    stock: [
      { id: 's1', name: 'Hallmark Tags', unit: 'pcs', quantity: 1200, minLevel: 300, location: 'QM' },
      { id: 's2', name: 'Job Card Sheets', unit: 'pcs', quantity: 450, minLevel: 100, location: 'QM' },
      { id: 's3', name: 'Cupels', unit: 'pcs', quantity: 80, minLevel: 50, location: 'Lab' },
      { id: 's4', name: 'Lead Foil', unit: 'kg', quantity: 4.5, minLevel: 2, location: 'Lab' },
      { id: 's5', name: 'Nitric Acid', unit: 'ltr', quantity: 8, minLevel: 3, location: 'Lab' },
    ],
    touches: [
      {
        id: 't1',
        touchNo: 'TH-2026-001',
        partyName: 'Rajesh Jewellers',
        metal: 'Gold',
        declaredTouch: '22K',
        foundTouch: '21.8K',
        weight: 12.4,
        date: today(),
        amount: 200,
      },
    ],
    xray: [
      {
        id: 'x1',
        sheetNo: 'XRF-2026-001',
        requestNo: 'HM-2026-001',
        partyName: 'Rajesh Jewellers',
        reading: 916.2,
        purity: '916',
        date: today(),
      },
    ],
    xrfStandardChecks: [],
    xrfStandards: defaultXrfStandards(),
    xrfStandardSettings: { ...DEFAULT_XRF_STANDARD_SETTINGS, standardsInitialized: true },
    otherServiceTypes: ensureOtherServiceTypes([]),
    otherServices: [],
    otherServiceReceipts: [],
    otherServiceAudit: [],
  }
}

function normalizeRough(r: Partial<RoughSheetEntry> & { id: string }): RoughSheetEntry {
  return {
    id: r.id,
    partyId: r.partyId ?? '',
    partyName: r.partyName ?? '',
    item: r.item ?? '',
    pic: r.pic ?? (r as { pieces?: number }).pieces ?? 0,
    weight: r.weight ?? (r as { roughWeight?: number }).roughWeight ?? 0,
    purity: r.purity ?? '',
    sampleWeight: r.sampleWeight ?? 0,
    sampleQty: r.sampleQty ?? 1,
    samplingMethod: r.samplingMethod ?? 'Drill',
    cml: r.cml ?? '',
    status: r.status ?? 'Pending',
    shift: r.shift ?? 'Day',
    date: r.date ?? today(),
    address: r.address ?? '',
    requestNo: r.requestNo,
    jobCardNo: r.jobCardNo ?? '',
    jobCardSaved: Boolean(r.jobCardSaved),
    co: r.co ?? '',
    sampleTagId: r.sampleTagId ?? '',
    cornet: r.cornet,
    cornetSource: r.cornetSource === 'manual' || r.cornetSource === 'fire-assay' ? r.cornetSource : undefined,
    unusedSample: Number(r.unusedSample) > 0 ? Number(r.unusedSample) : undefined,
    rejectPic: r.rejectPic ?? 0,
    centreId: r.centreId,
    centreKind: r.centreKind === 'osc' ? 'osc' : r.centreKind === 'main' ? 'main' : undefined,
  }
}

function normalizeParty(p: Partial<Party> & { id: string; name: string }): Party {
  return {
    id: p.id,
    name: p.name,
    phone: p.phone ?? '',
    address: p.address ?? '',
    gstin: p.gstin ?? '',
    createdAt: p.createdAt ?? today(),
    transactionType: p.transactionType ?? 'Cash',
    licenseNo: p.licenseNo ?? '',
    state: p.state ?? '',
    stateCode: p.stateCode ?? '',
    groupName: p.groupName ?? '',
    skipMinBill: p.skipMinBill ?? false,
    skipRejectedPics: p.skipRejectedPics ?? false,
    skipCutting: p.skipCutting ?? false,
    igstApplicable: p.igstApplicable ?? false,
    discount: Number(p.discount) || 0,
    minBillCalc: p.minBillCalc ?? false,
    centreId: p.centreId,
    centreKind: p.centreKind === 'osc' ? 'osc' : p.centreKind === 'main' ? 'main' : undefined,
  }
}

/**
 * Role-scoped store reads omit keys the desk cannot see (lab has no invoices,
 * touches, or x-ray). Fill those holes with empty collections so dashboard
 * scoping can filter without throwing. This mutates the hydrated cache in
 * memory only — the server still drops keys the role is not allowed to write.
 */
function fillMissingStoreFields(parsed: StoreShape) {
  const defaults = emptyStore() as unknown as Record<string, unknown>
  const target = parsed as unknown as Record<string, unknown>
  for (const key of Object.keys(defaults)) {
    if (target[key] == null) target[key] = defaults[key]
  }
}

function normalizeLoaded(parsed: StoreShape): StoreShape {
  fillMissingStoreFields(parsed)
  if (!parsed.pendingRough) parsed.pendingRough = []
  if (!parsed.monthlyInvoices) parsed.monthlyInvoices = []
  if (!parsed.deletedInvoices) parsed.deletedInvoices = []
  if (!parsed.deletedFunds) parsed.deletedFunds = []
  if (!parsed.deletedExpenses) parsed.deletedExpenses = []
  if (!parsed.deletedMonthlyInvoices) parsed.deletedMonthlyInvoices = []
  parsed.deletedInvoices = unionInvoiceTombstones(parsed.deletedInvoices, [])
  parsed.invoices = applyInvoiceTombstones(parsed.invoices ?? [], parsed.deletedInvoices)
  parsed.deletedFunds = unionFinancialTombstones(parsed.deletedFunds, [])
  parsed.funds = applyFinancialTombstones(parsed.funds ?? [], parsed.deletedFunds)
  parsed.deletedExpenses = unionFinancialTombstones(parsed.deletedExpenses, [])
  parsed.expenses = applyFinancialTombstones(parsed.expenses ?? [], parsed.deletedExpenses)
  parsed.deletedMonthlyInvoices = unionFinancialTombstones(parsed.deletedMonthlyInvoices, [])
  parsed.monthlyInvoices = applyFinancialTombstones(
    parsed.monthlyInvoices ?? [],
    parsed.deletedMonthlyInvoices,
  )
  if (!parsed.jewelleryCategories) parsed.jewelleryCategories = []
  if (!parsed.purchaseParties) parsed.purchaseParties = []
  if (!parsed.xrfStandardChecks) parsed.xrfStandardChecks = []
  const hadXrfStandardsKey = Array.isArray(parsed.xrfStandards)
  if (!parsed.xrfStandards) parsed.xrfStandards = []
  parsed.xrfStandardSettings = normalizeXrfStandardSettings(parsed.xrfStandardSettings)
  parsed.xrfStandards = sortXrfStandards(
    (parsed.xrfStandards || [])
      .map((s, i) => normalizeXrfStandard(s, i))
      .filter((s): s is XrfStandard => Boolean(s)),
  )
  if (
    !parsed.xrfStandardSettings.standardsInitialized &&
    (!hadXrfStandardsKey || !parsed.xrfStandards.length)
  ) {
    parsed.xrfStandards = defaultXrfStandards()
    parsed.xrfStandardSettings.standardsInitialized = true
  } else if (parsed.xrfStandards.length) {
    parsed.xrfStandardSettings.standardsInitialized = true
  }
  const xrfDecimals = parsed.xrfStandardSettings.valueDecimals
  parsed.xrfStandardChecks = (parsed.xrfStandardChecks || [])
    .filter((c) => c && c.id)
    .map((c) => normalizeXrfStandardCheck(c, xrfDecimals))
  parsed.parties = (parsed.parties ?? []).map((p) => normalizeParty(p))
  parsed.purchaseParties = (parsed.purchaseParties ?? [])
    .filter((p) => p && String(p.name || '').trim())
    .map((p) => ({
      id: p.id || uid('pp'),
      name: String(p.name).trim(),
      product: String(p.product || '').trim(),
      address: String(p.address || '').trim(),
      gstin: String(p.gstin || '').trim(),
      gstRate: Number(p.gstRate) || 0,
      phone: String(p.phone || '').trim(),
      igstApplicable: Boolean(p.igstApplicable),
      createdAt: p.createdAt || today(),
      centreId: p.centreId,
      centreKind: p.centreKind === 'osc' ? 'osc' : p.centreKind === 'main' ? 'main' : undefined,
    }))
  parsed.expenses = (parsed.expenses ?? []).map((e) => ({
    ...e,
    mode: e.mode || 'Cash',
    product: e.product || e.category,
    partyName: e.partyName || e.paidTo,
    gstAmount: Number(e.gstAmount) || 0,
    gstRate: Number(e.gstRate) || 0,
    grossAmount:
      Number(e.grossAmount) ||
      Number(((Number(e.amount) || 0) + (Number(e.gstAmount) || 0)).toFixed(2)),
  }))
  parsed.jewelleryCategories = (parsed.jewelleryCategories ?? [])
    .filter((c) => c && String(c.name || '').trim())
    .map((c) => ({
      id: c.id || uid('jc'),
      name: String(c.name).trim(),
    }))
  parsed.fireAssays = (parsed.fireAssays ?? []).map((a) => ({
    ...a,
    assayType: a.assayType ?? 'Manual',
  }))
  parsed.otherServiceTypes = ensureOtherServiceTypes(parsed.otherServiceTypes)
  if (!parsed.otherServices) parsed.otherServices = []
  if (!parsed.otherServiceReceipts) parsed.otherServiceReceipts = []
  if (!parsed.otherServiceAudit) parsed.otherServiceAudit = []
  sanitizeOtherServicesStorePayload(parsed as unknown as Record<string, unknown>)
  const rawRough = parsed.roughSheets ?? []
  const looksLegacy = rawRough.some(
    (r) => 'roughWeight' in r && !('sampleWeight' in r),
  )
  parsed.roughSheets = looksLegacy ? [] : rawRough.map((r) => normalizeRough(r))
  if (!parsed.categories?.length) {
    parsed.categories = seed().categories
  } else {
    // Keep live billing on Schedule IV 2026 rates (no Category rate UI).
    parsed.categories = parsed.categories.map((c) => applyNotifiedHallmarkingRate(c))
  }
  return parsed
}

function load(): StoreShape {
  const tid = getActiveTenantId()
  if (!tid || tid === '__none__') {
    return emptyStore()
  }
  const cached = getStoreCache<StoreShape>()
  if (cached) {
    return normalizeLoaded(cached)
  }
  // Not hydrated yet — empty until API hydrate completes
  const data = emptyStore()
  data.categories = seed().categories
  return data
}

function save(data: StoreShape) {
  setStoreCache(data)
}

function normPartyName(name: string | undefined | null) {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
}

/**
 * Relink requests / day-sheet rows / invoices whose partyId points at a deleted
 * party, when the stored partyName matches the recreated party.
 */
function healOrphanPartyRefs(data: StoreShape, party: Party) {
  const key = normalizePartyName(party.name)
  if (!key) return

  for (const r of data.requests || []) {
    if (!isOrphanPartyId(data.parties, r.partyId)) continue
    if (normalizePartyName(r.partyName) !== key) continue
    r.partyId = party.id
    r.partyName = party.name
  }

  for (const row of data.roughSheets || []) {
    if (!isOrphanPartyId(data.parties, row.partyId)) continue
    if (normalizePartyName(row.partyName) !== key) continue
    row.partyId = party.id
    row.partyName = party.name
  }

  for (const inv of data.invoices || []) {
    if (!isOrphanPartyId(data.parties, inv.partyId)) continue
    if (normalizePartyName(inv.partyName) !== key) continue
    inv.partyId = party.id
    inv.partyName = party.name
  }

  for (const inv of data.monthlyInvoices || []) {
    if (!isOrphanPartyId(data.parties, inv.partyId)) continue
    if (normalizePartyName(inv.partyName) !== key) continue
    inv.partyId = party.id
    inv.partyName = party.name
  }
}

function pushOtherServiceAudit(
  data: StoreShape,
  input: Omit<OtherServiceAudit, 'id' | 'at' | 'centreId' | 'centreKind'> & {
    centreId?: string
    centreKind?: 'main' | 'osc'
  },
) {
  if (!data.otherServiceAudit) data.otherServiceAudit = []
  const stamp = sessionCentreStamp()
  data.otherServiceAudit.unshift({
    id: uid('osa'),
    at: nowIso(),
    centreId: input.centreId || stamp.centreId,
    centreKind: input.centreKind || stamp.centreKind,
    ...input,
  })
}

function createOtherServiceReceiptRow(
  data: StoreShape,
  row: OtherService,
  actor: string,
  stamp: { centreId: string; centreKind: 'main' | 'osc' },
): OtherServiceReceipt {
  if (!data.otherServiceReceipts) data.otherServiceReceipts = []
  const now = nowIso()
  const receiptNo =
    row.receiptNo ||
    nextOtherServiceReceiptNo(data.otherServiceReceipts, data.otherServices || [], data.funds)
  const receipt: OtherServiceReceipt = {
    id: uid('osr'),
    receiptNo,
    serviceId: row.id,
    slipNo: row.slipNo,
    printedAt: now,
    reprintCount: 0,
    createdAt: now,
    updatedAt: now,
    createdBy: actor,
    updatedBy: actor,
    ...stamp,
    ...periodStamp(),
  }
  data.otherServiceReceipts.unshift(receipt)
  return receipt
}

function insertOtherServiceFund(
  data: StoreShape,
  row: OtherService,
  _actor: string,
  stamp: { centreId: string; centreKind: 'main' | 'osc' },
): FundEntry {
  const fund: FundEntry = {
    id: uid('f'),
    date: row.date,
    source: OTHER_SERVICE_FUND_SOURCE,
    amount: row.amountReceived,
    mode: fundModeOf(row.paymentMode),
    remarks: otherServiceFundRemarks(row),
    voucherNo: row.receiptNo,
    ...stamp,
    ...periodStamp(),
  }
  data.funds.unshift(fund)
  return fund
}

function syncOtherServiceFund(
  data: StoreShape,
  row: OtherService,
  actor: string,
  stamp: { centreId: string; centreKind: 'main' | 'osc' },
) {
  const existing = row.fundId ? data.funds.find((f) => f.id === row.fundId) : undefined
  if (row.amountReceived <= 0) {
    if (existing) {
      const session = getSession()
      const centreActor = {
        centreId: stamp.centreId,
        centreKind: stamp.centreKind,
      }
      if (canDeleteFinancialRowForCentre(existing, centreActor)) {
        const tombstone = makeFinancialTombstone(existing, centreActor)
        if (session?.tenantId) {
          rememberPendingFinancialTombstone(
            {
              tenantId: session.tenantId,
              centreId: centreActor.centreId,
              centreKind: centreActor.centreKind,
            },
            'funds',
            tombstone,
          )
        }
        data.deletedFunds = unionFinancialTombstones(data.deletedFunds, [tombstone])
      }
      data.funds = data.funds.filter((f) => f.id !== existing.id)
    }
    row.fundId = undefined
    return
  }
  if (existing && isOtherServiceFund(existing)) {
    existing.date = row.date
    existing.amount = row.amountReceived
    existing.mode = fundModeOf(row.paymentMode)
    existing.remarks = otherServiceFundRemarks(row)
    existing.source = OTHER_SERVICE_FUND_SOURCE
    if ('partyName' in existing) delete existing.partyName
    if ('partyId' in existing) delete existing.partyId
    return
  }
  const fund = insertOtherServiceFund(data, row, actor, stamp)
  row.fundId = fund.id
}

/** Persist Paid/Partial/Unpaid from Fund Entry totals (FIFO). */
function applyInvoicePaymentStatuses(data: StoreShape, partyName?: string) {
  const statuses = computeInvoicePaymentStatuses(data.invoices, data.funds, partyName)
  let changed = false
  const now = new Date().toISOString()
  for (const inv of data.invoices) {
    const next = statuses.get(inv.id)
    if (!next || inv.status === next) continue
    inv.status = next
    inv.updatedAt = now
    changed = true
  }
  return changed
}

let scopedCache: StoreShape | null = null
let scopedCacheKey = ''

function scopedCacheToken() {
  const s = getSession()
  return `${getStoreVersion()}|${s?.tenantId || ''}|${s?.centreId || ''}|${s?.centreKind || ''}|${numberingPeriod()}`
}

function lockedRecordChangeBlocked() {
  return !canChangeLockedRecords()
}

export const store = {
  /** UI lists — OSC sessions are centre-scoped; Main excludes OSC operational data */
  getAll: () => {
    const key = scopedCacheToken()
    if (scopedCache && scopedCacheKey === key) return scopedCache
    scopedCache = scopeStoreForWorkingPeriod(scopeStoreForSession(load()))
    scopedCacheKey = key
    return scopedCache
  },

  /** Unscoped — mutations / Main lab handoff */
  getAllRaw: () => load(),

  /**
   * Party Statement / firm ledger:
   * - OSC login → that outlet only
   * - Main / admin → full firm (Main + OSC) so reports include outlet bills & funds
   */
  getLedgerData() {
    const scoped = scopeStoreForSession(load())
    const session = getSession()
    if (session?.centreKind === 'osc') return scoped
    const raw = load()
    return {
      ...scoped,
      parties: raw.parties,
      invoices: raw.invoices,
      funds: raw.funds,
      requests: raw.requests,
      roughSheets: raw.roughSheets,
      monthlyInvoices: raw.monthlyInvoices || [],
    }
  },

  /** Recompute invoice Paid/Partial/Unpaid from funds (optional party filter). */
  syncInvoicePaymentStatuses(partyName?: string) {
    const data = load()
    if (!applyInvoicePaymentStatuses(data, partyName)) return 0
    save(data)
    return 1
  },

  addParty(input: Omit<Party, 'id' | 'createdAt'>) {
    const data = load()
    const stamp = sessionCentreStamp()
    const party: Party = {
      ...input,
      ...stamp,
      id: uid('p'),
      createdAt: today(),
      discount: Number(input.discount) || 0,
      minBillCalc: Boolean(input.minBillCalc),
      centreId: stamp.centreId,
      centreKind: stamp.centreKind,
    }
    data.parties.unshift(party)
    // After delete+recreate, old requests/invoices still hold the deleted partyId.
    // Relink by exact normalized name so Billing picks up CML / Place of Supply.
    healOrphanPartyRefs(data, party)
    save(data)
    return party
  },

  /**
   * Point an orphaned request at a live party (same name after recreate).
   * No-op when the current partyId still exists.
   */
  healRequestParty(requestId: string, partyId: string) {
    const data = load()
    const req = data.requests.find((r) => r.id === requestId)
    const party = data.parties.find((p) => p.id === partyId)
    if (!req || !party) return null
    if (!isOrphanPartyId(data.parties, req.partyId)) return req
    req.partyId = party.id
    req.partyName = party.name
    healOrphanPartyRefs(data, party)
    save(data)
    return req
  },

  updateParty(id: string, patch: Partial<Omit<Party, 'id' | 'createdAt'>>) {
    if (lockedRecordChangeBlocked()) return null
    const data = load()
    const party = data.parties.find((p) => p.id === id)
    if (!party) return null
    Object.assign(party, patch)
    if (patch.discount !== undefined) party.discount = Number(patch.discount) || 0
    save(data)
    return party
  },

  deleteParty(id: string) {
    if (lockedRecordChangeBlocked()) return false
    const data = load()
    const before = data.parties.length
    data.parties = data.parties.filter((p) => p.id !== id)
    if (data.parties.length === before) return false
    save(data)
    return true
  },

  updatePartyGroup(partyId: string, groupName: string) {
    if (lockedRecordChangeBlocked()) return false
    const data = load()
    const party = data.parties.find((p) => p.id === partyId)
    if (!party) return
    party.groupName = groupName
    save(data)
    return true
  },

  addCategory(input: Omit<Category, 'id'>) {
    const data = load()
    const category: Category = { ...input, id: uid('c') }
    data.categories.unshift(category)
    save(data)
    return category
  },

  addJewelleryCategory(name: string) {
    const data = load()
    const trimmed = name.trim()
    if (!trimmed) return null
    const exists = data.jewelleryCategories.some(
      (c) => c.name.toLowerCase() === trimmed.toLowerCase(),
    )
    if (exists) return null
    const row: JewelleryCategory = { id: uid('jc'), name: trimmed }
    data.jewelleryCategories.unshift(row)
    save(data)
    return row
  },

  updateJewelleryCategory(id: string, name: string) {
    const data = load()
    const row = data.jewelleryCategories.find((c) => c.id === id)
    if (!row) return null
    const trimmed = name.trim()
    if (!trimmed) return null
    const clash = data.jewelleryCategories.some(
      (c) => c.id !== id && c.name.toLowerCase() === trimmed.toLowerCase(),
    )
    if (clash) return null
    row.name = trimmed
    save(data)
    return row
  },

  deleteJewelleryCategory(id: string) {
    const data = load()
    const before = data.jewelleryCategories.length
    data.jewelleryCategories = data.jewelleryCategories.filter((c) => c.id !== id)
    if (data.jewelleryCategories.length === before) return false
    save(data)
    return true
  },

  /**
   * Exact (normalized) Item Master match for an AHC voucher category.
   * Returns the Item Master name, or null — never a silent default like Locket.
   */
  matchJewelleryCategory(voucherItem: string): string | null {
    const names = load().jewelleryCategories.map((c) => c.name)
    return matchItemMasterName(voucherItem, names)
  },

  /**
   * Manual Request: reuse an equivalent Item Master item, or create one in the
   * authenticated tenant store via addJewelleryCategory.
   */
  ensureJewelleryCategory(voucherItem: string): EnsureItemMasterResult {
    return ensureVoucherItemMasterName(
      voucherItem,
      () => load().jewelleryCategories.map((c) => c.name),
      (name) => store.addJewelleryCategory(name),
    )
  },

  /** GoldShark “Sync from Database” — common jewellery types */
  syncJewelleryCategoriesFromDefaults() {
    const defaults = [
      'Necklace',
      'Bangles',
      'Earrings',
      'Ring',
      'Chain',
      'Pendant',
      'Bracelet',
      'Jhumka',
      'Tops',
      'Locket',
      'Mangalsutra',
      'Coin',
      'Kan Tana',
      'Jitiya',
      'Other',
    ]
    const data = load()
    let added = 0
    const existing = new Set(data.jewelleryCategories.map((c) => c.name.toLowerCase()))
    for (const name of defaults) {
      if (existing.has(name.toLowerCase())) continue
      data.jewelleryCategories.push({ id: uid('jc'), name })
      existing.add(name.toLowerCase())
      added += 1
    }
    if (added > 0) save(data)
    return added
  },

  addRequest(input: Omit<HallmarkRequest, 'id' | 'requestNo' | 'date'>) {
    const data = load()
    const date = today()
    const requestNo = nextHmRequestNo(data, date)
    const req: HallmarkRequest = {
      ...sessionCentreStamp(true),
      ...input,
      id: uid('r'),
      requestNo,
      date,
      ...periodStamp(),
    }
    data.requests.unshift(req)
    save(data)
    return req
  },

  updateRequestStatus(id: string, status: HallmarkRequest['status']) {
    const data = load()
    const item = data.requests.find((r) => r.id === id)
    if (!item) return
    item.status = status
    // Mirror day-sheet rough lines (Gold Shark QM ↔ Request List)
    if (item.requestNo) {
      for (const rough of data.roughSheets) {
        if (rough.requestNo !== item.requestNo) continue
        if (status === 'Hallmarked' && rough.status !== 'Rejected') rough.status = 'Completed'
        else if (status === 'In Progress' && rough.status === 'Pending') rough.status = 'Accepted'
        else if (status === 'Assayed' && (rough.status === 'Accepted' || rough.status === 'Pending')) {
          rough.status = 'Accepted'
        }
      }
    }
    save(data)
  },

  /**
   * OSC desk: after sampling, send sample to Main Centre for fire assay.
   * `roughIds` = Request List / QM list row ids.
   */
  sendRoughSamplesToMain(roughIds: string[]): { sent: number; error?: string } {
    const data = load()
    const session = getSession()
    if (session?.centreKind !== 'osc') {
      return { sent: 0, error: 'Only Off-Site Centre can send samples to Main' }
    }
    let sent = 0
    const errors: string[] = []
    for (const rid of roughIds) {
      const rough = data.roughSheets.find((r) => r.id === rid)
      if (!rough?.requestNo) {
        errors.push('Row missing request no')
        continue
      }
      if (!(rough.jobCardNo || '').trim() || !rough.jobCardSaved) {
        errors.push(`${rough.requestNo}: Save Job Card first`)
        continue
      }
      const req = findRequestByNo(data, rough.requestNo)
      if (!req) {
        errors.push(`${rough.requestNo}: Request not found`)
        continue
      }
      if (req.centreKind !== 'osc' && req.oscTransferStatus == null) {
        // Stamp as OSC if created before centre feature
        req.centreKind = 'osc'
        req.centreId = session.centreId || req.centreId || 'osc'
      }
      if (req.centreKind !== 'osc') {
        errors.push(`${req.requestNo}: Not an OSC job`)
        continue
      }
      if (req.oscTransferStatus === 'sent_to_main' || req.oscTransferStatus === 'assay_in_lab') {
        errors.push(`${req.requestNo}: Already at Main`)
        continue
      }
      if (req.oscTransferStatus === 'returned_to_osc' || req.status === 'Assayed') {
        errors.push(`${req.requestNo}: Assay already returned`)
        continue
      }
      if (req.status === 'Billed' || req.status === 'Delivered' || req.status === 'Hallmarked') {
        errors.push(`${req.requestNo}: Already closed`)
        continue
      }
      req.oscTransferStatus = 'sent_to_main'
      req.sentToMainAt = nowIso()
      if (req.status === 'Pending') req.status = 'In Progress'
      sent += 1
    }
    if (sent > 0) save(data)
    return { sent, error: sent === 0 ? errors[0] || 'Nothing sent' : undefined }
  },

  /** Main lab: mark OSC samples as in-lab when loaded on fire assay sheet */
  markOscAssayInLab(requestIds: string[]) {
    const data = load()
    let n = 0
    for (const id of requestIds) {
      const req = data.requests.find((r) => r.id === id)
      if (!req) continue
      if (req.centreKind !== 'osc' && !req.oscTransferStatus) continue
      if (req.oscTransferStatus === 'sent_to_main' || req.oscTransferStatus === 'pending_local') {
        req.oscTransferStatus = 'assay_in_lab'
        n += 1
      }
    }
    if (n > 0) save(data)
    return n
  },

  /**
   * Main lab: after fire assay sheet created — Assayed + return sample result to OSC.
   */
  markOscAssayReturned(requestIdsOrNos: string[]) {
    const data = load()
    let n = 0
    for (const key of requestIdsOrNos) {
      const req =
        data.requests.find((r) => r.id === key) ||
        data.requests.find((r) => r.requestNo === key)
      if (!req) continue
      req.status = 'Assayed'
      if (req.centreKind === 'osc' || req.oscTransferStatus) {
        req.centreKind = req.centreKind || 'osc'
        req.oscTransferStatus = 'returned_to_osc'
        req.returnedToOscAt = nowIso()
      }
      if (req.requestNo) {
        for (const rough of data.roughSheets) {
          if (rough.requestNo === req.requestNo && rough.status !== 'Rejected') {
            rough.status = 'Accepted'
          }
        }
      }
      n += 1
    }
    if (n > 0) save(data)
    return n
  },

  /** Whether laser Complete is allowed for this rough row */
  canCompleteOscLaser(roughId: string): { ok: boolean; reason?: string } {
    const data = load()
    const rough = data.roughSheets.find((r) => r.id === roughId)
    if (!rough?.requestNo) return { ok: true }
    const req = findRequestByNo(data, rough.requestNo)
    if (!req) return { ok: true }
    const isOsc = req.centreKind === 'osc' || Boolean(req.oscTransferStatus)
    if (!isOsc) return { ok: true }
    const session = getSession()
    if (session?.centreKind !== 'osc') {
      return { ok: false, reason: `${req.requestNo}: Laser marking is at Off-Site Centre` }
    }
    if (
      req.oscTransferStatus === 'sent_to_main' ||
      req.oscTransferStatus === 'assay_in_lab' ||
      req.oscTransferStatus === 'pending_local'
    ) {
      return {
        ok: false,
        reason: `${req.requestNo}: Wait for Main fire assay (status: ${oscTransferLabel(req.oscTransferStatus)})`,
      }
    }
    if (req.oscTransferStatus === 'returned_to_osc' || req.status === 'Assayed') {
      return { ok: true }
    }
    return { ok: false, reason: `${req.requestNo}: Assay not returned yet` }
  },

  getRequestByNo(requestNo: string) {
    if (!requestNo) return undefined
    const req = requestsByNo().get(requestNo)
    if (!req) return undefined
    const scopeId = oscDataScopeId()
    if (scopeId && !matchesCentreScope(scopeId, req)) return undefined
    return req
  },

  addRoughSheet(input: Omit<RoughSheetEntry, 'id' | 'date' | 'status'> & { status?: RoughSheetEntry['status'] }) {
    const data = load()
    const entry: RoughSheetEntry = {
      ...sessionCentreStamp(),
      ...input,
      id: uid('rs'),
      date: today(),
      status: input.status ?? 'Pending',
      ...periodStamp(),
    }
    data.roughSheets.unshift(entry)
    save(data)
    return entry
  },

  updateRoughSheetRow(
    id: string,
    patch: Partial<
      Pick<
        RoughSheetEntry,
        | 'sampleWeight'
        | 'sampleQty'
        | 'samplingMethod'
        | 'weight'
        | 'jobCardNo'
        | 'jobCardSaved'
        | 'co'
        | 'sampleTagId'
        | 'cornet'
        | 'rejectPic'
        | 'status'
        | 'pic'
      >
    >,
  ) {
    const data = load()
    const row = data.roughSheets.find((r) => r.id === id)
    if (!row) return
    const cornetEdited =
      patch.cornet !== undefined && Number(patch.cornet) !== Number(row.cornet ?? 0)
    Object.assign(row, patch)
    if (cornetEdited) row.cornetSource = 'manual'
    // Keep HallmarkRequest job card in sync when saved
    if (patch.jobCardNo !== undefined && row.requestNo) {
      const req = findRequestByNo(data, row.requestNo)
      if (req) req.jobCardNo = patch.jobCardNo
    }
    save(data)
  },

  /**
   * Puts a request Job Card back after a sampling import is reverted.
   * Rough-sheet rows are unchanged here. Out-of-scope requests are ignored.
   */
  setScopedRequestJobCardNo(requestNo: string, jobCardNo: string) {
    const needle = requestNo.trim()
    if (!needle) return false
    const visible = store.getAll().requests.find((request) => request.requestNo === needle)
    if (!visible) return false
    const data = load()
    const req = data.requests.find((request) => request.id === visible.id)
    if (!req) return false
    req.jobCardNo = jobCardNo
    save(data)
    return true
  },

  /**
   * Restores individual sampling-import fields on a visible rough-sheet row.
   * Does not change the Hallmark request job card or any other column.
   */
  restoreScopedRoughSheetFields(
    id: string,
    patch: Partial<Pick<RoughSheetEntry, 'jobCardNo' | 'jobCardSaved' | 'sampleTagId'>>,
  ) {
    if (!id) return false
    const visible = store.getAll().roughSheets.find((row) => row.id === id)
    if (!visible) return false
    const data = load()
    const row = data.roughSheets.find((entry) => entry.id === visible.id)
    if (!row) return false
    if (patch.jobCardNo !== undefined) row.jobCardNo = patch.jobCardNo
    if (patch.jobCardSaved !== undefined) row.jobCardSaved = patch.jobCardSaved
    if (patch.sampleTagId !== undefined) row.sampleTagId = patch.sampleTagId
    save(data)
    return true
  },

  updateRoughSheetStatus(ids: string[], status: RoughSheetEntry['status']) {
    const data = load()
    let count = 0
    for (const id of ids) {
      const row = data.roughSheets.find((r) => r.id === id)
      if (!row) continue
      row.status = status
      count += 1

      // Keep HallmarkRequest in sync (Gold Shark day sheet → billable)
      if (row.requestNo) {
        const req = findRequestByNo(data, row.requestNo)
        if (req && req.status !== 'Billed' && req.status !== 'Delivered') {
          if (status === 'Completed') req.status = 'Hallmarked'
          else if (status === 'Accepted' && (req.status === 'Pending' || req.status === 'In Progress')) {
            req.status = 'In Progress'
          } else if (status === 'Rejected' && req.status !== 'Hallmarked') {
            req.status = 'Pending'
          }
        }
      }
    }
    save(data)
    return count
  },

  getRoughSheetRows(filters?: { partyId?: string; shift?: string; date?: string }) {
    return load().roughSheets.filter((r) => {
      if (r.status !== 'Pending') return false
      if (filters?.partyId && r.partyId !== filters.partyId) return false
      if (filters?.shift && r.shift !== filters.shift) return false
      if (filters?.date && r.date !== filters.date) return false
      return true
    })
  },

  acceptRoughSheets(ids: string[]) {
    const data = load()
    const accepted: RoughSheetEntry[] = []
    for (const id of ids) {
      const row = data.roughSheets.find((r) => r.id === id && r.status === 'Pending')
      if (!row) continue
      row.weight = Number((row.weight + row.sampleWeight).toFixed(3))
      row.status = 'Accepted'
      row.purity = normalizePurityCode(row.purity)
      accepted.push(row)

      const category = findCategory(data, row.purity)
      const requestNo =
        row.requestNo ||
        nextHmRequestNo(data, row.date || today())
      row.requestNo = requestNo

      const existing = findRequestByNo(data, requestNo)
      if (existing) {
        existing.status = 'In Progress'
        existing.pieces = row.pic
        existing.weight = row.weight
        existing.purity = row.purity
        existing.item = row.item
        existing.jobCardNo = row.jobCardNo || existing.jobCardNo
        existing.remarks = `Rough accepted · Sample ${row.sampleWeight}g · ${row.samplingMethod}`
      } else {
        data.requests.unshift({
          id: uid('r'),
          requestNo,
          partyId: row.partyId,
          partyName: row.partyName,
          categoryId: category?.id || '',
          categoryName: category?.name || 'Gold Jewellery',
          pieces: row.pic,
          weight: row.weight,
          purity: row.purity,
          status: 'In Progress',
          source: 'Manual',
          date: row.date,
          remarks: `Rough accepted · Sample ${row.sampleWeight}g · ${row.samplingMethod}`,
          item: row.item,
          jobCardNo: row.jobCardNo,
          ...periodStamp(),
        })
      }
    }
    save(data)
    return accepted
  },

  rejectRoughSheets(ids: string[]) {
    const data = load()
    let count = 0
    for (const id of ids) {
      const row = data.roughSheets.find((r) => r.id === id && r.status === 'Pending')
      if (!row) continue
      row.status = 'Rejected'
      count += 1
      if (row.requestNo) {
        const req = findRequestByNo(data, row.requestNo)
        if (req && req.status !== 'Billed' && req.status !== 'Delivered') {
          req.status = 'Pending'
          req.remarks = `${req.remarks || ''} · Rough rejected`.trim()
        }
      }
    }
    save(data)
    return count
  },

  removeRoughSheet(id: string) {
    const data = load()
    data.roughSheets = data.roughSheets.filter((r) => r.id !== id)
    save(data)
  },

  addInvoice(
    input: Omit<Invoice, 'id' | 'invoiceNo' | 'date'> & { invoiceNo?: string; date?: string },
  ) {
    const data = load()
    const stamp = sessionCentreStamp()
    const date = input.date || today()
    const numbering = loadInvoiceNumberingSettings()
    const inv: Invoice = {
      ...input,
      ...stamp,
      centreId: stamp.centreId,
      centreKind: stamp.centreKind,
      id: uid('inv'),
      invoiceNo:
        input.invoiceNo ||
        nextInvoiceNo({
          prefix: numbering.prefix,
          startFrom: numbering.startFrom,
          invoices: data.invoices,
          date,
          periodName: numberingPeriod(),
          centerType: stamp.centreKind === 'osc' ? 'OSC' : 'MAIN',
        }),
      date,
      ...periodStamp(),
      sac: input.sac || '998346',
      updatedAt: new Date().toISOString(),
    }
    data.invoices.unshift(inv)
    save(data)
    return inv
  },

  /** Latest invoice for a request within current centre scope (if any). */
  findInvoiceByRequestNo(requestNo: string) {
    const q = requestNo.trim().toLowerCase()
    if (!q) return null
    return (
      store.getAll().invoices.find((i) => i.requestNo.toLowerCase() === q) || null
    )
  },

  updateInvoice(id: string, patch: Partial<Omit<Invoice, 'id'>>) {
    if (lockedRecordChangeBlocked()) return null
    const data = load()
    const row = data.invoices.find((i) => i.id === id)
    if (!row) return null
    const keptPeriod = row.operationalPeriod
    const keptNo = row.invoiceNo
    Object.assign(row, patch, {
      updatedAt: new Date().toISOString(),
      operationalPeriod: keptPeriod,
      invoiceNo: keptNo,
    })
    if (row.amount != null && (row.cgst != null || row.sgst != null || row.igst != null)) {
      row.tax = Number(((row.cgst || 0) + (row.sgst || 0) + (row.igst || 0)).toFixed(2))
      row.total = Number((row.amount + row.tax).toFixed(2))
    }
    // Total may have changed (e.g. minimum charge applied) — re-derive Paid / Partial.
    applyInvoicePaymentStatuses(data, row.partyName)
    save(data)
    return row
  },

  deleteInvoice(id: string) {
    if (lockedRecordChangeBlocked()) return false
    const data = load()
    const row = data.invoices.find((i) => i.id === id)
    if (!row) return false
    const session = getSession()
    const actor = {
      centreId: session?.centreId || 'main',
      centreKind: (session?.centreKind === 'osc' ? 'osc' : 'main') as 'main' | 'osc',
    }
    if (!canDeleteInvoiceForCentre(row, actor)) {
      console.warn('[invoice-tombstone] delete-rejected', {
        invoiceId: id,
        centreId: actor.centreId,
        reason: 'invoice-not-owned',
      })
      return false
    }
    const tombstone = makeInvoiceTombstone(row, actor)
    if (session?.tenantId) {
      rememberPendingInvoiceTombstone(
        { tenantId: session.tenantId, centreId: actor.centreId, centreKind: actor.centreKind },
        tombstone,
      )
    }
    data.deletedInvoices = unionInvoiceTombstones(data.deletedInvoices, [tombstone])
    const partyName = row.partyName
    if (!removeInvoiceRecord(data, id)) return false
    applyInvoicePaymentStatuses(data, partyName)
    save(data)
    return true
  },

  getInvoiceById(id: string) {
    return store.getAll().invoices.find((i) => i.id === id)
  },

  findInvoices(query: { requestNo?: string; invoiceNo?: string }) {
    const data = store.getAll().invoices
    if (query.invoiceNo) {
      const q = query.invoiceNo.trim().toLowerCase()
      return data.filter((i) => i.invoiceNo.toLowerCase() === q)
    }
    if (query.requestNo) {
      const q = query.requestNo.trim().toLowerCase()
      return data.filter((i) => i.requestNo.toLowerCase() === q)
    }
    return data
  },

  addMonthlyInvoice(
    input: Omit<MonthlyInvoice, 'id' | 'invoiceNo' | 'date'> & {
      invoiceNo?: string
      date?: string
    },
  ) {
    const data = load()
    const date = input.date || today()
    const inv: MonthlyInvoice = {
      ...sessionCentreStamp(),
      ...input,
      id: uid('minv'),
      invoiceNo:
        input.invoiceNo ||
        nextMonthlyInvoiceNo({
          prefix: '',
          startFrom: 1,
          monthlyInvoices: data.monthlyInvoices || [],
          date,
          periodName: numberingPeriod(),
        }),
      date,
      ...periodStamp(),
      sac: input.sac || '998346',
      period: input.period || 'Monthly Summary',
      updatedAt: new Date().toISOString(),
    }
    if (!data.monthlyInvoices) data.monthlyInvoices = []
    data.monthlyInvoices.unshift(inv)
    save(data)
    return inv
  },

  updateMonthlyInvoice(id: string, patch: Partial<Omit<MonthlyInvoice, 'id'>>) {
    if (lockedRecordChangeBlocked()) return null
    const data = load()
    const row = (data.monthlyInvoices || []).find((i) => i.id === id)
    if (!row) return null
    const keptPeriod = row.operationalPeriod
    const keptNo = row.invoiceNo
    Object.assign(row, patch, {
      updatedAt: new Date().toISOString(),
      operationalPeriod: keptPeriod,
      invoiceNo: keptNo,
    })
    row.tax = Number(((row.cgst || 0) + (row.sgst || 0) + (row.igst || 0)).toFixed(2))
    row.total = Number((row.amount + row.tax).toFixed(2))
    save(data)
    return row
  },

  deleteMonthlyInvoice(id: string) {
    if (lockedRecordChangeBlocked()) return false
    const data = load()
    const row = (data.monthlyInvoices || []).find((i) => i.id === id)
    if (!row) return false
    const session = getSession()
    const actor = {
      centreId: session?.centreId || 'main',
      centreKind: (session?.centreKind === 'osc' ? 'osc' : 'main') as 'main' | 'osc',
    }
    if (!canDeleteFinancialRowForCentre(row, actor)) return false
    const tombstone = makeFinancialTombstone(row, actor)
    if (session?.tenantId) {
      rememberPendingFinancialTombstone(
        { tenantId: session.tenantId, centreId: actor.centreId, centreKind: actor.centreKind },
        'monthlyInvoices',
        tombstone,
      )
    }
    data.deletedMonthlyInvoices = unionFinancialTombstones(data.deletedMonthlyInvoices, [tombstone])
    data.monthlyInvoices = (data.monthlyInvoices || []).filter((i) => i.id !== id)
    save(data)
    return true
  },

  getMonthlyInvoiceById(id: string) {
    return (store.getAll().monthlyInvoices || []).find((i) => i.id === id)
  },

  addFund(input: Omit<FundEntry, 'id' | 'voucherNo'> & { voucherNo?: string }) {
    const data = load()
    const stamp = sessionCentreStamp()
    const centreFunds = data.funds.filter(
      (f) =>
        (stamp.centreKind === 'osc' ? f.centreId === stamp.centreId : !isOscRecord(f)) &&
        !isOtherServiceFund(f),
    )
    const n = centreFunds.length + 1
    const entry: FundEntry = {
      ...input,
      tdsAmount: input.tdsAmount == null ? undefined : fundTdsAmount({ tdsAmount: input.tdsAmount }),
      ...stamp,
      centreId: stamp.centreId,
      centreKind: stamp.centreKind,
      id: uid('f'),
      voucherNo: input.voucherNo || String(n),
      ...periodStamp(),
    }
    data.funds.unshift(entry)
    const partyForStatus = entry.partyName || entry.source
    if (partyForStatus) applyInvoicePaymentStatuses(data, partyForStatus)
    save(data)
    return entry
  },

  updateFund(
    id: string,
    patch: Partial<Omit<FundEntry, 'id' | 'voucherNo' | 'centreId' | 'centreKind'>>,
  ) {
    if (lockedRecordChangeBlocked()) return null
    const data = load()
    const row = data.funds.find((f) => f.id === id)
    if (!row) return null
    // Hallmarking Fund Entry must never mutate Other Services cash vouchers.
    if (isOtherServiceFund(row)) return null
    const oldParty = row.partyName || row.source
    const nextPatch = { ...patch }
    if ('tdsAmount' in nextPatch) {
      nextPatch.tdsAmount =
        nextPatch.tdsAmount == null ? 0 : fundTdsAmount({ tdsAmount: nextPatch.tdsAmount })
    }
    Object.assign(row, nextPatch)
    if (patch.partyName !== undefined) {
      row.source = patch.partyName || row.source
    } else if (patch.source !== undefined && !row.partyName) {
      row.source = patch.source
    }
    const newParty = row.partyName || row.source
    if (oldParty) applyInvoicePaymentStatuses(data, oldParty)
    if (newParty && normPartyName(newParty) !== normPartyName(oldParty || '')) {
      applyInvoicePaymentStatuses(data, newParty)
    }
    save(data)
    return row
  },

  deleteFund(id: string) {
    if (lockedRecordChangeBlocked()) return false
    const data = load()
    const row = data.funds.find((f) => f.id === id)
    if (!row) return false
    // Hallmarking Fund Entry must never delete Other Services cash vouchers.
    if (isOtherServiceFund(row)) return false
    const session = getSession()
    const actor = {
      centreId: session?.centreId || 'main',
      centreKind: (session?.centreKind === 'osc' ? 'osc' : 'main') as 'main' | 'osc',
    }
    if (!canDeleteFinancialRowForCentre(row, actor)) return false
    const tombstone = makeFinancialTombstone(row, actor)
    if (session?.tenantId) {
      rememberPendingFinancialTombstone(
        { tenantId: session.tenantId, centreId: actor.centreId, centreKind: actor.centreKind },
        'funds',
        tombstone,
      )
    }
    data.deletedFunds = unionFinancialTombstones(data.deletedFunds, [tombstone])
    const party = row.partyName || row.source
    data.funds = data.funds.filter((f) => f.id !== id)
    if (party) applyInvoicePaymentStatuses(data, party)
    save(data)
    return true
  },

  getFundById(id: string) {
    return store.getAll().funds.find((f) => f.id === id)
  },

  addExpense(input: Omit<ExpenseEntry, 'id'>) {
    const data = load()
    const stamp = sessionCentreStamp()
    const amount = Number(input.amount) || 0
    const gstAmount = Number(input.gstAmount) || 0
    const product = (input.product || input.category || '').trim()
    const partyName = (input.partyName || input.paidTo || '').trim()
    const entry: ExpenseEntry = {
      ...input,
      ...stamp,
      centreId: stamp.centreId,
      centreKind: stamp.centreKind,
      id: uid('e'),
      amount,
      gstAmount,
      gstRate: Number(input.gstRate) || 0,
      grossAmount: Number(input.grossAmount) || Number((amount + gstAmount).toFixed(2)),
      product,
      category: product || input.category,
      partyName,
      paidTo: partyName || input.paidTo,
      mode: input.mode || 'Cash',
      ...periodStamp(),
    }
    data.expenses.unshift(entry)
    save(data)
    return entry
  },

  addPurchaseParty(input: Omit<PurchaseParty, 'id' | 'createdAt'>) {
    const data = load()
    const stamp = sessionCentreStamp()
    if (!data.purchaseParties) data.purchaseParties = []
    const party: PurchaseParty = {
      ...input,
      ...stamp,
      centreId: stamp.centreId,
      centreKind: stamp.centreKind,
      id: uid('pp'),
      createdAt: today(),
      name: String(input.name || '').trim(),
      product: String(input.product || '').trim(),
      address: String(input.address || '').trim(),
      gstin: String(input.gstin || '').trim().toUpperCase(),
      gstRate: Number(input.gstRate) || 0,
      phone: String(input.phone || '').trim(),
      igstApplicable: Boolean(input.igstApplicable),
    }
    data.purchaseParties.unshift(party)
    save(data)
    return party
  },

  updatePurchaseParty(id: string, patch: Partial<Omit<PurchaseParty, 'id' | 'createdAt'>>) {
    if (lockedRecordChangeBlocked()) return null
    const data = load()
    const row = (data.purchaseParties || []).find((p) => p.id === id)
    if (!row) return null
    Object.assign(row, patch)
    if (patch.name !== undefined) row.name = String(patch.name).trim()
    if (patch.product !== undefined) row.product = String(patch.product).trim()
    if (patch.gstRate !== undefined) row.gstRate = Number(patch.gstRate) || 0
    save(data)
    return row
  },

  deletePurchaseParty(id: string) {
    if (lockedRecordChangeBlocked()) return false
    const data = load()
    const before = (data.purchaseParties || []).length
    data.purchaseParties = (data.purchaseParties || []).filter((p) => p.id !== id)
    if (data.purchaseParties.length === before) return false
    save(data)
    return true
  },

  deleteExpense(id: string) {
    if (lockedRecordChangeBlocked()) return false
    const data = load()
    const row = data.expenses.find((e) => e.id === id)
    if (!row) return false
    const session = getSession()
    const actor = {
      centreId: session?.centreId || 'main',
      centreKind: (session?.centreKind === 'osc' ? 'osc' : 'main') as 'main' | 'osc',
    }
    if (!canDeleteFinancialRowForCentre(row, actor)) return false
    const tombstone = makeFinancialTombstone(row, actor)
    if (session?.tenantId) {
      rememberPendingFinancialTombstone(
        { tenantId: session.tenantId, centreId: actor.centreId, centreKind: actor.centreKind },
        'expenses',
        tombstone,
      )
    }
    data.deletedExpenses = unionFinancialTombstones(data.deletedExpenses, [tombstone])
    data.expenses = data.expenses.filter((e) => e.id !== id)
    save(data)
    return true
  },

  /**
   * Fire Assay → day sheet: copy each job card's cornet (WOTGCAA, mg) onto its
   * rough row. Job Card No is the item-level key, so items sharing one Request
   * No each keep their own bead, and several strips of one job card add up.
   */
  applyFireAssayCornet(entries: { jobCardNo?: string; requestNo?: string; cornet: number }[]) {
    const data = load()
    const byJobCard = new Map<string, { cornet: number; requestNos: Set<string> }>()
    for (const entry of entries) {
      const key = normalizeJobCardKey(entry.jobCardNo)
      const cornet = Number(entry.cornet) || 0
      if (!key || cornet <= 0) continue
      const bucket = byJobCard.get(key) ?? { cornet: 0, requestNos: new Set<string>() }
      bucket.cornet += cornet
      if (entry.requestNo) bucket.requestNos.add(entry.requestNo)
      byJobCard.set(key, bucket)
    }
    if (byJobCard.size === 0) return 0

    let updated = 0
    for (const row of data.roughSheets) {
      const bucket = byJobCard.get(normalizeJobCardKey(row.jobCardNo))
      if (!bucket) continue
      // Never cross a Request No boundary when both sides know it
      if (row.requestNo && bucket.requestNos.size > 0 && !bucket.requestNos.has(row.requestNo)) {
        continue
      }
      if (row.cornetSource === 'manual' && Number(row.cornet) > 0) continue
      const next = Number(bucket.cornet.toFixed(3))
      if (Number(row.cornet ?? 0) === next && row.cornetSource === 'fire-assay') continue
      row.cornet = next
      row.cornetSource = 'fire-assay'
      updated += 1
    }
    if (updated) save(data)
    return updated
  },

  /**
   * Fire Assay Sheet → day sheet Sample Weight (and unused sample return).
   * Exact Job Card: current Fire Assay sample rows, summed (count follows the sheet).
   * Incomplete (only one sample) is not written — never invents a missing value.
   */
  applyFireAssaySampleWeights(
    entries: {
      jobCardNo?: string
      requestNo?: string
      sampleWeight?: number | null
      sampleDrawn?: number | null
    }[],
  ) {
    const data = load()
    const byJobCard = new Map<
      string,
      { weights: Array<number | null>; drawns: number[]; requestNos: Set<string> }
    >()
    for (const entry of entries) {
      const key = normalizeJobCardKey(entry.jobCardNo)
      if (!key) continue
      const bucket = byJobCard.get(key) ?? {
        weights: [],
        drawns: [],
        requestNos: new Set<string>(),
      }
      bucket.weights.push(parseFireAssaySampleWeight(entry.sampleWeight))
      const drawn = parseFireAssaySampleWeight(entry.sampleDrawn)
      if (drawn != null && drawn > 0) bucket.drawns.push(drawn)
      if (entry.requestNo) bucket.requestNos.add(entry.requestNo)
      byJobCard.set(key, bucket)
    }
    if (byJobCard.size === 0) return 0

    let updated = 0
    for (const row of data.roughSheets) {
      const bucket = byJobCard.get(normalizeJobCardKey(row.jobCardNo))
      if (!bucket) continue
      if (row.requestNo && bucket.requestNos.size > 0 && !bucket.requestNos.has(row.requestNo)) {
        continue
      }
      const result = totalFromFireAssaySamples(bucket.weights)
      if (result.status !== 'ready' || result.total == null) continue
      const drawn = bucket.drawns.find((d) => d > 0) || 0
      const unusedGrams =
        drawn > 0 ? unusedSampleWeightGrams(unusedSampleWeightMg(drawn, bucket.weights)) : undefined
      const sampleChanged = Number(row.sampleWeight) !== result.total
      const unusedChanged =
        unusedGrams != null && Number(row.unusedSample || 0) !== unusedGrams
      if (!sampleChanged && !unusedChanged) continue
      row.sampleWeight = result.total
      if (unusedGrams != null) row.unusedSample = unusedGrams
      updated += 1
    }
    if (updated) save(data)
    return updated
  },

  /**
   * Authoritative Sample Weight for an exact Job Card from current Fire Assay
   * sheet rows (both samples). Tenant KV is already scoped; request/centre
   * filters prevent another outlet's job from being used.
   */
  getFireAssaySampleWeight(
    jobCardNo?: string,
    requestNo?: string,
    centreId?: string,
  ) {
    if (!normalizeJobCardKey(jobCardNo)) {
      return fireAssaySampleWeightFromArchive('')
    }
    return fireAssaySampleWeightFromArchive(jobCardNo || '', fireAssayLookupOpts(requestNo, centreId))
  },

  /**
   * Authoritative Cornet Weight (mg) from the same Fire Assay archive sheet
   * as Sample Weight. Newest sheet that contains the Job Card; Request No is
   * a boundary when both sides have one; centre via allowed request numbers.
   */
  getFireAssayCornet(
    jobCardNo?: string,
    requestNo?: string,
    centreId?: string,
  ) {
    if (!normalizeJobCardKey(jobCardNo)) {
      return fireAssayCornetFromArchive('')
    }
    return fireAssayCornetFromArchive(jobCardNo || '', fireAssayLookupOpts(requestNo, centreId))
  },

  /**
   * Unused sample return (grams) from the same Fire Assay archive sheet as
   * Sample Weight / Cornet. Ready + 0 is legitimate (strips consumed drawn).
   */
  getFireAssayUnused(
    jobCardNo?: string,
    requestNo?: string,
    centreId?: string,
  ) {
    if (!normalizeJobCardKey(jobCardNo)) {
      return fireAssayUnusedFromArchive('')
    }
    return fireAssayUnusedFromArchive(jobCardNo || '', fireAssayLookupOpts(requestNo, centreId))
  },

  addFireAssay(input: Omit<FireAssay, 'id' | 'assayNo' | 'date'> & { assayNo?: string; date?: string }) {
    const data = load()
    const date = input.date || today()
    const entry: FireAssay = {
      ...input,
      id: uid('fa'),
      assayNo:
        input.assayNo ||
        nextKeyedDocumentNo({
          key: 'FA',
          existing: data.fireAssays.map((a) => ({
            no: a.assayNo,
            date: a.date,
            operationalPeriod: a.operationalPeriod,
          })),
          date,
          periodName: numberingPeriod(),
        }),
      date,
      ...periodStamp(),
    }
    data.fireAssays.unshift(entry)
    save(data)
    return entry
  },

  updateFireAssay(
    id: string,
    patch: Partial<
      Pick<FireAssay, 'sampleWeight' | 'purityFound' | 'declaredPurity' | 'status' | 'analyst' | 'assayType'>
    >,
  ) {
    const data = load()
    const row = data.fireAssays.find((a) => a.id === id)
    if (!row) return false
    Object.assign(row, patch)
    save(data)
    return true
  },

  updateFireAssayByRequestNo(
    requestNo: string,
    patch: Partial<Pick<FireAssay, 'sampleWeight' | 'purityFound' | 'declaredPurity' | 'status'>>,
  ) {
    const data = load()
    const rows = data.fireAssays.filter((a) => a.requestNo === requestNo)
    if (rows.length === 0) return 0
    for (const row of rows) Object.assign(row, patch)
    save(data)
    return rows.length
  },

  updateStock(id: string, quantity: number) {
    const data = load()
    const item = data.stock.find((s) => s.id === id)
    if (item) {
      item.quantity = quantity
      save(data)
    }
  },

  addStock(input: Omit<StockItem, 'id'>) {
    const data = load()
    const item: StockItem = { ...input, id: uid('s') }
    data.stock.unshift(item)
    save(data)
    return item
  },

  /** Sync QM/Lab ledger balance into centre stock summary (reports / dashboard). */
  upsertStockByName(name: string, location: StockItem['location'], quantity: number, unit = 'g') {
    const data = load()
    const existing = data.stock.find((s) => s.name === name && s.location === location)
    if (existing) {
      existing.quantity = quantity
      existing.unit = unit
    } else {
      data.stock.unshift({
        id: uid('s'),
        name,
        unit,
        quantity,
        minLevel: 0,
        location,
      })
    }
    save(data)
  },

  addTouch(input: Omit<TouchRecord, 'id' | 'touchNo' | 'date'>) {
    const data = load()
    const date = today()
    const entry: TouchRecord = {
      ...sessionCentreStamp(),
      ...input,
      id: uid('t'),
      touchNo: nextKeyedDocumentNo({
        key: 'TH',
        existing: data.touches.map((t) => ({
          no: t.touchNo,
          date: t.date,
          operationalPeriod: t.operationalPeriod,
        })),
        date,
        periodName: numberingPeriod(),
      }),
      date,
      ...periodStamp(),
    }
    data.touches.unshift(entry)
    save(data)
    return entry
  },

  addXray(input: Omit<XrayEntry, 'id' | 'sheetNo' | 'date'>) {
    const data = load()
    const date = today()
    const entry: XrayEntry = {
      ...sessionCentreStamp(),
      ...input,
      id: uid('x'),
      sheetNo: nextKeyedDocumentNo({
        key: 'XRF',
        existing: data.xray.map((x) => ({
          no: x.sheetNo,
          date: x.date,
          operationalPeriod: x.operationalPeriod,
        })),
        date,
        periodName: numberingPeriod(),
      }),
      date,
      ...periodStamp(),
    }
    data.xray.unshift(entry)
    save(data)
    return entry
  },

  getXrfStandardSettings(): XrfStandardSettings {
    const data = load()
    return normalizeXrfStandardSettings(data.xrfStandardSettings)
  },

  updateXrfStandardSettings(patch: Partial<XrfStandardSettings>): XrfStandardSettings {
    const data = load()
    data.xrfStandardSettings = normalizeXrfStandardSettings({
      ...data.xrfStandardSettings,
      ...patch,
    })
    save(data)
    return data.xrfStandardSettings
  },

  addXrfStandard(input: { name: string; purity: number | string; carat: number | string }) {
    const data = load()
    if (!data.xrfStandards) data.xrfStandards = []
    const settings = normalizeXrfStandardSettings(data.xrfStandardSettings)
    const decimals = settings.valueDecimals
    const name = String(input.name || '').trim()
    const purity = parseXrfNumber(input.purity)
    const carat = parseXrfNumber(input.carat)
    if (!name) return { ok: false as const, error: 'Enter standard name' }
    if (purity == null || purity <= 0 || purity > 1000) {
      return { ok: false as const, error: 'Enter a valid purity / reference value' }
    }
    if (carat == null || carat <= 0 || carat > 24.9) {
      return { ok: false as const, error: 'Enter a valid carat' }
    }
    const clash = data.xrfStandards.some((s) => s.name.toLowerCase() === name.toLowerCase())
    if (clash) return { ok: false as const, error: 'Standard name already exists' }
    const maxSort = data.xrfStandards.reduce((m, s) => Math.max(m, Number(s.sortOrder) || 0), 0)
    const row: XrfStandard = {
      id: uid('xstdm'),
      name,
      purity: roundXrfValue(purity, decimals),
      carat: roundXrfValue(carat, decimals),
      sortOrder: maxSort + 1,
    }
    data.xrfStandards.push(row)
    data.xrfStandards = sortXrfStandards(data.xrfStandards)
    data.xrfStandardSettings = { ...settings, standardsInitialized: true }
    save(data)
    return { ok: true as const, entry: row }
  },

  updateXrfStandard(
    id: string,
    input: { name: string; purity: number | string; carat: number | string },
  ) {
    const data = load()
    if (!data.xrfStandards) data.xrfStandards = []
    const settings = normalizeXrfStandardSettings(data.xrfStandardSettings)
    const decimals = settings.valueDecimals
    const row = data.xrfStandards.find((s) => s.id === id)
    if (!row) return { ok: false as const, error: 'Standard not found' }
    const name = String(input.name || '').trim()
    const purity = parseXrfNumber(input.purity)
    const carat = parseXrfNumber(input.carat)
    if (!name) return { ok: false as const, error: 'Enter standard name' }
    if (purity == null || purity <= 0 || purity > 1000) {
      return { ok: false as const, error: 'Enter a valid purity / reference value' }
    }
    if (carat == null || carat <= 0 || carat > 24.9) {
      return { ok: false as const, error: 'Enter a valid carat' }
    }
    const clash = data.xrfStandards.some(
      (s) => s.id !== id && s.name.toLowerCase() === name.toLowerCase(),
    )
    if (clash) return { ok: false as const, error: 'Standard name already exists' }
    row.name = name
    row.purity = roundXrfValue(purity, decimals)
    row.carat = roundXrfValue(carat, decimals)
    data.xrfStandards = sortXrfStandards(data.xrfStandards)
    data.xrfStandardSettings = { ...settings, standardsInitialized: true }
    save(data)
    return { ok: true as const, entry: row }
  },

  deleteXrfStandard(id: string) {
    const data = load()
    if (!data.xrfStandards) data.xrfStandards = []
    const before = data.xrfStandards.length
    data.xrfStandards = data.xrfStandards.filter((s) => s.id !== id)
    if (data.xrfStandards.length === before) return false
    data.xrfStandardSettings = {
      ...normalizeXrfStandardSettings(data.xrfStandardSettings),
      standardsInitialized: true,
    }
    save(data)
    return true
  },

  restoreDefaultXrfStandards() {
    const data = load()
    if (!data.xrfStandards) data.xrfStandards = []
    let added = 0
    const existingNames = new Set(data.xrfStandards.map((s) => s.name.toLowerCase()))
    const existingIds = new Set(data.xrfStandards.map((s) => s.id))
    for (const row of defaultXrfStandards()) {
      if (existingIds.has(row.id) || existingNames.has(row.name.toLowerCase())) continue
      data.xrfStandards.push(row)
      existingNames.add(row.name.toLowerCase())
      existingIds.add(row.id)
      added += 1
    }
    data.xrfStandardSettings = {
      ...normalizeXrfStandardSettings(data.xrfStandardSettings),
      standardsInitialized: true,
    }
    if (added > 0) {
      data.xrfStandards = sortXrfStandards(data.xrfStandards)
    }
    save(data)
    return added
  },

  addXrfStandardCheck(input: {
    date: string
    time: string
    type?: string
    standardId: string
    purity?: number | string
    reading1: number | string
    reading2: number | string
    average?: number | string
  }): XrfCheckSaveResult {
    const data = load()
    if (!data.xrfStandardChecks) data.xrfStandardChecks = []
    if (!data.xrfStandards) data.xrfStandards = []
    const settings = normalizeXrfStandardSettings(data.xrfStandardSettings)
    const decimals = settings.valueDecimals
    const standard = data.xrfStandards.find((s) => s.id === String(input.standardId || '').trim())
    if (!standard) {
      return { ok: false, error: 'Select a standard', field: 'standardId' }
    }
    const purity = settings.allowManualPurity
      ? (parseXrfNumber(input.purity) ?? standard.purity)
      : standard.purity
    const validated = validateXrfCheckInput({
      date: input.date,
      time: input.time,
      type: input.type || DEFAULT_XRF_TYPE,
      standardId: standard.id,
      standardName: standard.name,
      purity,
      reading1: input.reading1,
      reading2: input.reading2,
    })
    if (!validated.ok) {
      const field = (Object.keys(validated.errors)[0] || 'standardId') as keyof typeof validated.errors
      return { ok: false, error: validated.errors[field] || 'Invalid standard check', field }
    }
    const reading1 = roundXrfValue(parseXrfNumber(input.reading1)!, decimals)
    const reading2 = roundXrfValue(parseXrfNumber(input.reading2)!, decimals)
    const date = String(input.date).trim()
    const time = normalizeXrfTime(input.time)
    const type = String(input.type || DEFAULT_XRF_TYPE).trim() || DEFAULT_XRF_TYPE
    if (settings.duplicateMode !== 'none') {
      const stampPreview = sessionCentreStamp()
      const centreRows = data.xrfStandardChecks.filter((c) =>
        stampPreview.centreKind === 'osc' ? c.centreId === stampPreview.centreId : !isOscRecord(c),
      )
      if (
        isDuplicateXrfStandard(
          centreRows,
          {
            date,
            time,
            standardId: standard.id,
            standardName: standard.name,
          },
          settings.duplicateMode,
        )
      ) {
        return {
          ok: false,
          error: xrfDuplicateError(standard.name, settings.duplicateMode),
          field: 'standardId',
        }
      }
    }
    const stamp = sessionCentreStamp()
    const centreRows = data.xrfStandardChecks.filter((c) =>
      stamp.centreKind === 'osc' ? c.centreId === stamp.centreId : !isOscRecord(c),
    )
    const n = centreRows.length + 1
    const entry: XrfStandardCheck = {
      ...stamp,
      id: uid('xstd'),
      checkNo: `XRF-STD-${String(n).padStart(3, '0')}`,
      date,
      time,
      type,
      standardId: standard.id,
      standardName: standard.name,
      purity: roundXrfValue(purity, decimals),
      carat: roundXrfValue(standard.carat, decimals),
      reading1,
      reading2,
      average: calcXrfAverage(reading1, reading2, decimals),
    }
    data.xrfStandardChecks.unshift(entry)
    save(data)
    return { ok: true, entry }
  },

  updateXrfStandardCheck(
    id: string,
    input: {
      date: string
      time: string
      type?: string
      standardId?: string
      purity?: number | string
      reading1: number | string
      reading2: number | string
      average?: number | string
    },
  ): XrfCheckSaveResult {
    const data = load()
    if (!data.xrfStandardChecks) data.xrfStandardChecks = []
    const row = data.xrfStandardChecks.find((c) => c.id === id)
    if (!row) return { ok: false, error: 'Record not found' }
    const settings = normalizeXrfStandardSettings(data.xrfStandardSettings)
    const decimals = settings.valueDecimals
    const standard = (data.xrfStandards || []).find(
      (s) => s.id === String(input.standardId || row.standardId || '').trim(),
    )
    const standardId = standard?.id || row.standardId
    const standardName = standard?.name || row.standardName
    const carat = standard ? roundXrfValue(standard.carat, decimals) : row.carat
    const purity = settings.allowManualPurity
      ? (parseXrfNumber(input.purity) ?? (standard ? standard.purity : row.purity))
      : standard
        ? standard.purity
        : row.purity
    const validated = validateXrfCheckInput({
      date: input.date,
      time: input.time,
      type: input.type || row.type || DEFAULT_XRF_TYPE,
      standardId,
      standardName,
      purity,
      reading1: input.reading1,
      reading2: input.reading2,
    })
    if (!validated.ok) {
      const field = (Object.keys(validated.errors)[0] || 'standardId') as keyof typeof validated.errors
      return { ok: false, error: validated.errors[field] || 'Invalid standard check', field }
    }
    const reading1 = roundXrfValue(parseXrfNumber(input.reading1)!, decimals)
    const reading2 = roundXrfValue(parseXrfNumber(input.reading2)!, decimals)
    const date = String(input.date).trim()
    const time = normalizeXrfTime(input.time)
    const type = String(input.type || row.type || DEFAULT_XRF_TYPE).trim() || DEFAULT_XRF_TYPE
    if (settings.duplicateMode !== 'none') {
      const centreRows = data.xrfStandardChecks.filter((c) =>
        row.centreKind === 'osc' ? c.centreId === row.centreId : !isOscRecord(c),
      )
      if (
        isDuplicateXrfStandard(
          centreRows,
          { date, time, standardId, standardName },
          settings.duplicateMode,
          row.id,
        )
      ) {
        return {
          ok: false,
          error: xrfDuplicateError(standardName, settings.duplicateMode),
          field: 'standardId',
        }
      }
    }
    row.date = date
    row.time = time
    row.type = type
    row.standardId = standardId
    row.standardName = standardName
    row.purity = roundXrfValue(purity, decimals)
    row.carat = carat
    row.reading1 = reading1
    row.reading2 = reading2
    row.average = calcXrfAverage(reading1, reading2, decimals)
    save(data)
    return { ok: true, entry: row }
  },

  deleteXrfStandardCheck(id: string) {
    const data = load()
    if (!data.xrfStandardChecks) data.xrfStandardChecks = []
    const before = data.xrfStandardChecks.length
    data.xrfStandardChecks = data.xrfStandardChecks.filter((c) => c.id !== id)
    if (data.xrfStandardChecks.length === before) return false
    save(data)
    return true
  },

  nextRequestNo() {
    const data = load()
    return nextHmRequestNo(data, today())
  },

  /**
   * Which of `candidates` are already used by a saved request.
   * Compared case-insensitively and trimmed. Multi-item vouchers legitimately
   * share one Request No inside a single save batch, so this only reports
   * numbers that existed before the current save.
   * Deleted requests are omitted because they are removed from `requests`.
   */
  findExistingRequestNos(candidates: string[]) {
    return existingRequestNosAmong(load().requests, candidates)
  },

  /** Authoritative per-request invoice check (full tenant store, not UI-filtered). */
  hasGeneratedBillForRequest(requestNo: string) {
    return invoicesExistForRequest(load().invoices, requestNo)
  },

  /**
   * Remove request-side billing workflow rows for the given Request Number(s).
   * Does not touch Lab / Fire Assay / XRF data. Blocked if an invoice exists.
   */
  deleteRequestsFromBillingWorkflow(requestNos: string[]) {
    const data = load()
    const session = getSession()
    const scope = session
      ? {
          centreId: session.centreId || 'main',
          centreKind: (session.centreKind === 'osc' ? 'osc' : 'main') as 'main' | 'osc',
        }
      : null

    const unique: string[] = []
    const seen = new Set<string>()
    for (const raw of requestNos) {
      const value = String(raw || '').trim()
      const key = value.toLowerCase()
      if (!key || seen.has(key)) continue
      seen.add(key)
      unique.push(value)
    }
    if (unique.length === 0) {
      return { ok: false as const, error: 'Request number is required' }
    }

    for (const no of unique) {
      if (invoicesExistForRequest(data.invoices, no)) {
        return {
          ok: false as const,
          error: BILL_GENERATED_DELETE_BLOCKED,
          blockedByBill: true as const,
        }
      }
    }

    const fireAssays = data.fireAssays
    const xray = data.xray
    let deleted = 0
    for (const no of unique) {
      const result = removeRequestBillingRecords(data, no, scope)
      if (result.ok) deleted += 1
    }
    data.fireAssays = fireAssays
    data.xray = xray
    if (deleted > 0) save(data)
    return { ok: true as const, deleted }
  },

  getPendingRough(partyId?: string) {
    const rows = store.getAll().pendingRough.filter((r) => r.status === 'Pending')
    if (!partyId) return rows
    return rows.filter((r) => r.partyId === partyId)
  },

  /** Remove incomplete Manak stubs (PIC/weight 0, date-as-request, metal-dropdown junk). */
  pruneIncompletePendingRough() {
    const data = load()
    const before = data.pendingRough.length
    data.pendingRough = data.pendingRough.filter((r) => {
      if (r.status !== 'Pending') return true
      const req = String(r.requestNo || '')
      if (/^\d{2}[-/]\d{2}[-/]\d{4}$/.test(req)) return false
      if (/^\d{1,4}$/.test(String(r.partyName || '').trim())) return false
      if ((Number(r.pic) || 0) <= 0 && (Number(r.weight) || 0) <= 0) return false
      if (r.purity === '100' || r.purity === '10' || r.purity === '0') return false
      if (/^gold$/i.test(String(r.item || '')) && (Number(r.pic) || 0) <= 0) return false
      const reqDigits = req.replace(/\D/g, '')
      if (reqDigits.length > 0 && reqDigits.length < 6) return false
      return true
    })
    const removed = before - data.pendingRough.length
    if (removed) save(data)
    return removed
  },

  saveManualRequest(input: {
    partyId: string
    partyName: string
    night: string
    date: string
    ahcFileName?: string
    selectedIds: string[]
    source?: 'Manual' | 'Auto'
  }) {
    const data = load()
    const selected = data.pendingRough.filter(
      (r) => input.selectedIds.includes(r.id) && r.status === 'Pending',
    )
    if (selected.length === 0) return []

    // A Request No already saved before this batch must not be reused; rows
    // inside one batch may share a number (multi-item AHC voucher).
    const requestNosBeforeSave = new Set(
      data.requests
        .map((r) => String(r.requestNo || '').trim().toLowerCase())
        .filter(Boolean),
    )
    const usable = selected.filter(
      (row) => !requestNosBeforeSave.has(String(row.requestNo || '').trim().toLowerCase()),
    )
    if (usable.length === 0) return []

    const partyAddr = data.parties.find((p) => p.id === input.partyId)?.address || ''

    const created = usable.map((row) => {
      row.status = 'Saved'
      row.night = input.night
      row.date = input.date
      row.ahcFileName = input.ahcFileName
      row.partyId = input.partyId
      row.partyName = input.partyName

      const purity = normalizePurityCode(row.purity)
      row.purity = purity
      const category = findCategory(data, purity)
      const requestNo =
        (row.requestNo && String(row.requestNo).trim()) ||
        nextHmRequestNo(data, input.date || today())

      let req = findRequestByNo(data, requestNo)
      if (!req) {
        req = {
          id: uid('r'),
          requestNo,
          partyId: input.partyId,
          partyName: input.partyName,
          categoryId: category?.id || '',
          categoryName: category?.name || 'Gold Jewellery',
          pieces: row.pic,
          weight: row.weight,
          purity,
          status: 'Pending',
          source: input.source ?? 'Manual',
          date: input.date,
          remarks: `Night: ${input.night}${input.ahcFileName ? ` · AHC: ${input.ahcFileName}` : ''} · ${row.item}`,
          item: row.item,
          receiptNo: row.receiptNo,
          jobCardNo: row.jobCardNo,
          night: input.night,
          ...sessionCentreStamp(true),
          ...periodStamp(),
        }
        data.requests.unshift(req)
      }

      // One day-sheet line per item (same Request No can have many Job Cards).
      // Keep the imported/selected item name; never substitute Locket or another category.
      data.roughSheets.unshift({
        id: uid('rs'),
        partyId: input.partyId,
        partyName: input.partyName,
        item: String(row.item || '').trim() || 'Jewellery',
        pic: row.pic,
        weight: row.weight,
        purity,
        sampleWeight: 0,
        sampleQty: 1,
        samplingMethod: '',
        cml: row.cml || '',
        status: 'Accepted',
        shift: input.night === 'Night' ? 'Night' : 'Day',
        date: input.date,
        address: partyAddr,
        requestNo,
        jobCardNo: row.jobCardNo || '',
        jobCardSaved: false,
        cornet: 0,
        rejectPic: 0,
        ...sessionCentreStamp(),
        ...periodStamp(),
      })

      return req
    })

    save(data)
    return created
  },

  saveAutoRequests(input: { night: string; selectedIds: string[] }) {
    const data = load()
    const selected = data.pendingRough.filter(
      (r) => input.selectedIds.includes(r.id) && r.status === 'Pending',
    )
    if (selected.length === 0) return []

    const partyAddr = (partyId: string) =>
      data.parties.find((p) => p.id === partyId)?.address || ''

    const created = selected.map((row) => {
      row.status = 'Saved'
      row.night = input.night

      const purity = normalizePurityCode(row.purity)
      row.purity = purity
      const category = findCategory(data, purity)
      const requestNo =
        (row.requestNo && String(row.requestNo).trim()) ||
        nextHmRequestNo(data, row.date || today())

      // Upsert HallmarkRequest — keep Manak request number
      let req = findRequestByNo(data, requestNo)
      if (!req) {
        req = {
          id: uid('r'),
          requestNo,
          partyId: row.partyId,
          partyName: row.partyName,
          categoryId: category?.id || '',
          categoryName: category?.name || 'Gold Jewellery',
          pieces: row.pic,
          weight: row.weight,
          purity,
          status: 'Pending',
          source: 'Auto',
          date: row.date || today(),
          remarks: `Auto · Night: ${input.night} · ${row.item}`,
          item: row.item,
          receiptNo: row.receiptNo,
          jobCardNo: row.jobCardNo,
          night: input.night,
          ...sessionCentreStamp(true),
          ...periodStamp(),
        }
        data.requests.unshift(req)
      } else {
        req.pieces = row.pic
        req.weight = row.weight
        req.purity = purity
        req.item = row.item
        req.receiptNo = row.receiptNo || req.receiptNo
        req.jobCardNo = row.jobCardNo || req.jobCardNo
        req.night = input.night
        if (req.status === 'Billed' || req.status === 'Delivered') {
          /* leave terminal */
        } else {
          req.status = 'Pending'
        }
      }

      // One day-sheet line per Auto item
      data.roughSheets.unshift({
        id: uid('rs'),
        partyId: row.partyId,
        partyName: row.partyName,
        item: row.item || 'Jewellery',
        pic: row.pic,
        weight: row.weight,
        purity,
        sampleWeight: 0,
        sampleQty: 1,
        samplingMethod: '',
        cml: row.cml || '',
        status: 'Accepted',
        shift: input.night === 'Night' ? 'Night' : 'Day',
        date: row.date || today(),
        address: partyAddr(row.partyId),
        requestNo,
        jobCardNo: row.jobCardNo || '',
        jobCardSaved: false,
        cornet: 0,
        rejectPic: 0,
        ...sessionCentreStamp(),
        ...periodStamp(),
      })

      return req
    })

    save(data)
    return created
  },

  fetchAutoRoughBatch(night: string) {
    const data = load()
    const party = data.parties[Math.floor(Math.random() * data.parties.length)] ?? {
      id: 'p-demo',
      name: 'Demo Party',
    }
    const category = data.categories[Math.floor(Math.random() * data.categories.length)]
    const n = data.pendingRough.length + 1
    const items = ['Necklace', 'Bangles', 'Earrings', 'Ring Set', 'Chain', 'Pendant']
    const entry: PendingRoughRequest = {
      id: uid('pr'),
      partyId: party.id,
      partyName: party.name,
      item: items[n % items.length],
      pic: 4 + (n % 20),
      weight: Number((15 + Math.random() * 90).toFixed(2)),
      purity: category?.purity || '916',
      requestNo: `AR-${today().replace(/-/g, '').slice(2)}-${String(n).padStart(2, '0')}`,
      receiptNo: `RC-${1100 + n}`,
      jobCardNo: `JC-${4600 + n}`,
      cml: `CML-${78000 + n}`,
      night,
      date: today(),
      status: 'Pending',
      ...sessionCentreStamp(),
      ...periodStamp(),
    }
    data.pendingRough.unshift(entry)
    save(data)
    return entry
  },

  /** Merge Manak Online rows into pendingRough (dedupe by requestNo). */
  importManakRequests(
    night: string,
    rows: Array<{
      partyName: string
      item: string
      pic: number
      weight: number
      purity: string
      requestNo: string
      receiptNo: string
      jobCardNo: string
      cml: string
      date?: string
    }>,
  ) {
    const data = load()
    const existingNos = new Set(
      data.pendingRough.filter((r) => r.status === 'Pending').map((r) => r.requestNo),
    )
    const created: PendingRoughRequest[] = []

    for (const row of rows) {
      const requestNo = String(row.requestNo || '').trim()
      const partyName = String(row.partyName || '').trim()
      const pic = Number(row.pic) || 0
      const weight = Number(row.weight) || 0
      const purity = normalizePurityCode(row.purity)

      // Drop junk parses (list stubs / metal dropdown / date-as-request)
      if (!requestNo && !partyName) continue
      if (/^\d{1,4}$/.test(partyName)) continue
      if (/^\d{2}[-/]\d{2}[-/]\d{4}$/.test(requestNo)) continue
      if (purity === '100' || purity === '10' || purity === '0') continue
      if (/^gold$/i.test(String(row.item || '')) && pic <= 0 && weight <= 0) continue
      // Must have real PIC or weight — request-only rows are incomplete Manak list stubs
      if (pic <= 0 && weight <= 0) continue
      const reqDigits = requestNo.replace(/\D/g, '')
      if (reqDigits.length < 6) continue
      if (!requestNo || existingNos.has(requestNo)) continue
      existingNos.add(requestNo)

      const name = partyName || 'Unknown Party'
      let party = data.parties.find((p) => p.name.toLowerCase() === name.toLowerCase())
      if (!party) {
        party = {
          id: uid('p'),
          name,
          phone: '',
          address: '',
          gstin: '',
          createdAt: today(),
          transactionType: 'Cash',
          licenseNo: '',
          state: '',
          stateCode: '',
          groupName: '',
          skipMinBill: false,
          skipRejectedPics: false,
          skipCutting: false,
          igstApplicable: false,
          discount: 0,
          minBillCalc: false,
          ...sessionCentreStamp(),
        }
        data.parties.unshift(party)
      }

      const entry: PendingRoughRequest = {
        id: uid('pr'),
        partyId: party.id,
        partyName: party.name,
        item: row.item || 'Jewellery',
        pic,
        weight,
        purity,
        requestNo,
        receiptNo: row.receiptNo || '',
        jobCardNo: row.jobCardNo || '',
        cml: row.cml || '',
        night,
        date: row.date || today(),
        status: 'Pending',
        ...sessionCentreStamp(),
        ...periodStamp(),
      }
      data.pendingRough.unshift(entry)
      created.push(entry)
    }

    if (created.length) save(data)
    return created
  },

  addPendingRough(input: Omit<PendingRoughRequest, 'id' | 'status'>) {
    const data = load()
    const item = String(input.item || '').trim()
    // Persist the provided item as-is. Unmatched voucher categories must not be
    // rewritten to another Item Master value (e.g. Locket).
    const entry: PendingRoughRequest = {
      ...sessionCentreStamp(),
      ...input,
      item,
      id: uid('pr'),
      status: 'Pending',
      ...periodStamp(),
    }
    data.pendingRough.unshift(entry)
    save(data)
    return entry
  },

  getOtherServiceTypes(includeInactive = false) {
    const types = store.getAll().otherServiceTypes || []
    return includeInactive ? types : types.filter((t) => t.active)
  },

  addOtherServiceType(input: {
    name: string
    kind?: OtherServiceKind
    slipPrefix?: string
  }) {
    if (lockedRecordChangeBlocked()) {
      return { ok: false as const, error: LOCKED_RECORD_MESSAGE }
    }
    const data = load()
    data.otherServiceTypes = ensureOtherServiceTypes(data.otherServiceTypes)
    const name = String(input.name || '').trim()
    if (!name) return { ok: false as const, error: 'Service name is required' }
    if (data.otherServiceTypes.some((t) => t.name.toLowerCase() === name.toLowerCase())) {
      return { ok: false as const, error: 'A service with this name already exists' }
    }
    const kind: OtherServiceKind = input.kind || 'manual'
    const now = nowIso()
    const actor = getSession()?.username || 'user'
    const row: OtherServiceType = {
      id: uid('ost'),
      name,
      kind,
      slipPrefix: normalizeSlipPrefix(input.slipPrefix || 'MS', kind),
      builtIn: false,
      active: true,
      createdAt: now,
      updatedAt: now,
      createdBy: actor,
      updatedBy: actor,
    }
    data.otherServiceTypes.unshift(row)
    pushOtherServiceAudit(data, {
      action: 'type_created',
      typeId: row.id,
      detail: `Created service type ${row.name}`,
      createdBy: actor,
    })
    save(data)
    return { ok: true as const, type: row }
  },

  updateOtherServiceType(
    id: string,
    patch: Partial<Pick<OtherServiceType, 'name' | 'kind' | 'slipPrefix' | 'active'>>,
  ) {
    if (lockedRecordChangeBlocked()) {
      return { ok: false as const, error: LOCKED_RECORD_MESSAGE }
    }
    const data = load()
    data.otherServiceTypes = ensureOtherServiceTypes(data.otherServiceTypes)
    const row = data.otherServiceTypes.find((t) => t.id === id)
    if (!row) return { ok: false as const, error: 'Service type not found' }
    if (patch.name != null) {
      const name = String(patch.name).trim()
      if (!name) return { ok: false as const, error: 'Service name is required' }
      const clash = data.otherServiceTypes.some(
        (t) => t.id !== id && t.name.toLowerCase() === name.toLowerCase(),
      )
      if (clash) return { ok: false as const, error: 'A service with this name already exists' }
      row.name = name
    }
    if (patch.kind && !row.builtIn) row.kind = patch.kind
    if (patch.slipPrefix && !row.builtIn) {
      row.slipPrefix = normalizeSlipPrefix(patch.slipPrefix, row.kind)
    }
    if (patch.active != null) row.active = Boolean(patch.active)
    const actor = getSession()?.username || 'user'
    row.updatedAt = nowIso()
    row.updatedBy = actor
    pushOtherServiceAudit(data, {
      action: 'type_changed',
      typeId: row.id,
      detail: `Updated service type ${row.name} (${row.active ? 'active' : 'inactive'})`,
      createdBy: actor,
    })
    save(data)
    return { ok: true as const, type: row }
  },

  addOtherService(input: {
    typeId: string
    customerName: string
    address?: string
    contactNo: string
    date?: string
    unit?: OtherServiceUnit
    quantity?: number
    rate?: number
    rateBasis?: OtherServiceRateBasis
    item?: string
    productDescription?: string
    remark?: string
    amountReceived?: number
    paymentMode?: OtherServicePaymentMode
    items?: OtherServiceLineItemInput[]
  }) {
    const data = load()
    data.otherServiceTypes = ensureOtherServiceTypes(data.otherServiceTypes)
    data.otherServices = data.otherServices || []
    data.otherServiceReceipts = data.otherServiceReceipts || []
    const type = data.otherServiceTypes.find((t) => t.id === input.typeId)
    if (!type || !type.active) return { ok: false as const, error: 'Select an active service type' }
    const unit = type.kind === 'piece' ? 'Piece' : input.unit || defaultUnitForKind(type.kind)
    const rateBasis =
      type.kind === 'weight' ? 'Per KG' : input.rateBasis || defaultRateBasisForUnit(unit)
    let quantity = Number(input.quantity) || 0
    let rate = Number(input.rate) || 0
    let item = String(input.item || '').trim()
    let items: OtherServiceLineItem[] | undefined
    if (type.kind === 'piece') {
      const normalized = normalizeOtherServiceLineItems(input.items)
      if (!normalized.ok) return { ok: false as const, error: normalized.error }
      items = normalized.items.map((row) => ({ ...row, id: row.id || uid('osi') }))
      quantity = totalPiecesOf(items)
      rate = items.length === 1 ? items[0].rate : 0
      item = summarizeOtherServiceItems(items)
    } else if (type.kind === 'weight') {
      const normalized = normalizeOtherServiceWeightLineItems(input.items)
      if (!normalized.ok) return { ok: false as const, error: normalized.error }
      items = normalized.items.map((row) => ({ ...row, id: row.id || uid('osi') }))
      const weight = totalWeightOf(items)
      quantity = weight.quantity
      rate = items.every((row) => row.rate === items![0].rate) ? items[0].rate : 0
      item = summarizeOtherServiceItems(items)
    }
    const amountReceived = money2(Number(input.amountReceived) || 0)
    const err = validateOtherServiceInput({
      typeId: type.id,
      customerName: input.customerName,
      contactNo: input.contactNo,
      kind: type.kind,
      unit: type.kind === 'weight' && items?.length ? totalWeightOf(items).unit : unit,
      rateBasis,
      quantity,
      rate,
      amountReceived,
      items,
    })
    if (err) return { ok: false as const, error: err }
    const savedUnit = type.kind === 'weight' && items?.length ? totalWeightOf(items).unit : unit
    const calc = calculateOtherServiceTotal({
      kind: type.kind,
      unit: savedUnit,
      rateBasis,
      quantity,
      rate,
      items,
    })
    if (!calc.ok) return { ok: false as const, error: calc.error }
    const stamp = sessionCentreStamp()
    const actor = getSession()?.username || 'user'
    const now = nowIso()
    const date = input.date || today()
    const prefix = normalizeSlipPrefix(type.slipPrefix, type.kind)
    const slipNo = nextOtherServiceSlipNo(prefix, data.otherServices)
    const receiptNo = nextOtherServiceReceiptNo(
      data.otherServiceReceipts,
      data.otherServices,
      data.funds,
    )
    const totalAmount = calc.total
    const pendingAmount = pendingAmountOf(totalAmount, amountReceived)
    const paymentMode = input.paymentMode || 'Cash'
    const row: OtherService = {
      id: uid('os'),
      slipNo,
      typeId: type.id,
      typeName: type.name,
      kind: type.kind,
      customerName: String(input.customerName).trim(),
      address: String(input.address || '').trim(),
      contactNo: String(input.contactNo).trim(),
      date,
      dateTime: now,
      unit: savedUnit,
      quantity,
      rate: money2(rate),
      rateBasis,
      totalAmount,
      amountReceived,
      pendingAmount,
      paymentMode,
      paymentStatus: paymentStatusOf(totalAmount, amountReceived),
      item,
      productDescription: String(input.productDescription || '').trim(),
      remark: String(input.remark || '').trim(),
      receiptNo,
      status: 'Open',
      createdAt: now,
      updatedAt: now,
      createdBy: actor,
      updatedBy: actor,
      ...stamp,
      ...periodStamp(),
    }
    if (items?.length) row.items = items
    const receipt = createOtherServiceReceiptRow(data, row, actor, stamp)
    row.receiptNo = receipt.receiptNo
    if (amountReceived > 0) {
      const fund = insertOtherServiceFund(data, row, actor, stamp)
      row.fundId = fund.id
    }
    data.otherServices.unshift(row)
    pushOtherServiceAudit(data, {
      action: 'service_created',
      serviceId: row.id,
      detail: `Created ${row.typeName} slip ${row.slipNo}`,
      createdBy: actor,
    })
    if (amountReceived > 0) {
      pushOtherServiceAudit(data, {
        action: 'payment_recorded',
        serviceId: row.id,
        detail: `Received ₹${row.amountReceived} for ${row.slipNo}`,
        createdBy: actor,
      })
    }
    pushOtherServiceAudit(data, {
      action: 'receipt_generated',
      serviceId: row.id,
      detail: `Receipt ${row.receiptNo} for ${row.slipNo}`,
      createdBy: actor,
    })
    save(data)
    return { ok: true as const, service: row, receipt }
  },

  updateOtherService(
    id: string,
    patch: {
      customerName?: string
      address?: string
      contactNo?: string
      date?: string
      unit?: OtherServiceUnit
      quantity?: number
      rate?: number
      rateBasis?: OtherServiceRateBasis
      item?: string
      productDescription?: string
      remark?: string
      amountReceived?: number
      paymentMode?: OtherServicePaymentMode
      items?: OtherServiceLineItemInput[]
    },
  ) {
    const data = load()
    const row = (data.otherServices || []).find((s) => s.id === id)
    if (!row) return { ok: false as const, error: 'Service not found' }
    if (row.status === 'Cancelled') return { ok: false as const, error: 'Cancelled services cannot be edited' }
    const unit = row.kind === 'piece' ? 'Piece' : patch.unit ?? row.unit
    const touchingAmounts =
      patch.unit != null ||
      patch.quantity != null ||
      patch.rate != null ||
      patch.rateBasis != null ||
      patch.items != null
    const rateBasis =
      row.kind === 'weight' && touchingAmounts ? 'Per KG' : patch.rateBasis ?? row.rateBasis
    let quantity = patch.quantity != null ? Number(patch.quantity) : row.quantity
    let rate = patch.rate != null ? Number(patch.rate) : row.rate
    let item = patch.item != null ? String(patch.item).trim() : row.item
    let items = row.items
    let savedUnit = unit
    if (row.kind === 'piece') {
      if (patch.items != null) {
        const normalized = normalizeOtherServiceLineItems(patch.items)
        if (!normalized.ok) return { ok: false as const, error: normalized.error }
        items = normalized.items.map((line) => ({ ...line, id: line.id || uid('osi') }))
      } else if (!items?.length) {
        items = undefined
      }
      if (items?.length) {
        quantity = totalPiecesOf(items)
        rate = items.length === 1 ? items[0].rate : 0
        item = summarizeOtherServiceItems(items)
      }
    } else if (row.kind === 'weight') {
      if (patch.items != null) {
        const normalized = normalizeOtherServiceWeightLineItems(patch.items)
        if (!normalized.ok) return { ok: false as const, error: normalized.error }
        items = normalized.items.map((line) => ({ ...line, id: line.id || uid('osi') }))
      }
      if (items?.length) {
        const weight = totalWeightOf(items)
        quantity = weight.quantity
        savedUnit = weight.unit
        rate = items.every((line) => line.rate === items![0].rate) ? items[0].rate : 0
        item = summarizeOtherServiceItems(items)
      }
    }
    const amountReceived =
      patch.amountReceived != null ? money2(Number(patch.amountReceived) || 0) : row.amountReceived
    const customerName = patch.customerName != null ? String(patch.customerName).trim() : row.customerName
    const contactNo = patch.contactNo != null ? String(patch.contactNo).trim() : row.contactNo
    const err = validateOtherServiceInput({
      typeId: row.typeId,
      customerName,
      contactNo,
      kind: row.kind,
      unit: savedUnit,
      rateBasis,
      quantity,
      rate,
      amountReceived,
      items: row.kind === 'weight' || row.kind === 'piece' ? items : undefined,
    })
    if (err) return { ok: false as const, error: err }
    const calc = calculateOtherServiceTotal({
      kind: row.kind,
      unit: savedUnit,
      rateBasis,
      quantity,
      rate,
      items: row.kind === 'weight' || row.kind === 'piece' ? items : undefined,
    })
    if (!calc.ok) return { ok: false as const, error: calc.error }
    const actor = getSession()?.username || 'user'
    const stamp = sessionCentreStamp()
    row.customerName = customerName
    row.contactNo = contactNo
    if (patch.address != null) row.address = String(patch.address).trim()
    if (patch.date) row.date = patch.date
    row.item = item
    if (patch.productDescription != null) row.productDescription = String(patch.productDescription).trim()
    if (patch.remark != null) row.remark = String(patch.remark).trim()
    if (patch.paymentMode) row.paymentMode = patch.paymentMode
    row.unit = savedUnit
    row.quantity = quantity
    row.rate = money2(rate)
    row.rateBasis = rateBasis
    if (row.kind === 'piece' || row.kind === 'weight') {
      if (items?.length) row.items = items
      else if (row.kind === 'piece') delete row.items
    }
    row.totalAmount = calc.total
    row.amountReceived = amountReceived
    row.pendingAmount = pendingAmountOf(calc.total, amountReceived)
    row.paymentStatus = paymentStatusOf(calc.total, amountReceived)
    row.updatedAt = nowIso()
    row.updatedBy = actor
    syncOtherServiceFund(data, row, actor, stamp)
    pushOtherServiceAudit(data, {
      action: 'service_edited',
      serviceId: row.id,
      detail: `Edited slip ${row.slipNo}`,
      createdBy: actor,
    })
    if (patch.amountReceived != null) {
      pushOtherServiceAudit(data, {
        action: 'payment_recorded',
        serviceId: row.id,
        detail: `Payment updated for ${row.slipNo}: received ₹${row.amountReceived}`,
        createdBy: actor,
      })
    }
    save(data)
    return { ok: true as const, service: row }
  },

  recordOtherServicePayment(
    id: string,
    input: { amountReceived: number; paymentMode?: OtherServicePaymentMode },
  ) {
    return store.updateOtherService(id, {
      amountReceived: input.amountReceived,
      paymentMode: input.paymentMode,
    })
  },

  cancelOtherService(id: string) {
    const data = load()
    const row = (data.otherServices || []).find((s) => s.id === id)
    if (!row) return { ok: false as const, error: 'Service not found' }
    if (row.status === 'Cancelled') return { ok: false as const, error: 'Service is already cancelled' }
    const actor = getSession()?.username || 'user'
    const session = getSession()
    const centreActor = {
      centreId: session?.centreId || 'main',
      centreKind: (session?.centreKind === 'osc' ? 'osc' : 'main') as 'main' | 'osc',
    }
    if (row.fundId) {
      const fund = data.funds.find((f) => f.id === row.fundId)
      if (fund && canDeleteFinancialRowForCentre(fund, centreActor)) {
        const tombstone = makeFinancialTombstone(fund, centreActor)
        if (session?.tenantId) {
          rememberPendingFinancialTombstone(
            {
              tenantId: session.tenantId,
              centreId: centreActor.centreId,
              centreKind: centreActor.centreKind,
            },
            'funds',
            tombstone,
          )
        }
        data.deletedFunds = unionFinancialTombstones(data.deletedFunds, [tombstone])
      }
      data.funds = data.funds.filter((f) => f.id !== row.fundId)
      row.fundId = undefined
    }
    row.status = 'Cancelled'
    row.cancelledAt = nowIso()
    row.cancelledBy = actor
    row.updatedAt = row.cancelledAt
    row.updatedBy = actor
    pushOtherServiceAudit(data, {
      action: 'service_cancelled',
      serviceId: row.id,
      detail: `Cancelled slip ${row.slipNo}`,
      createdBy: actor,
    })
    save(data)
    return { ok: true as const, service: row }
  },

  markOtherServiceReceiptPrinted(id: string, reprint: boolean) {
    const data = load()
    const row = (data.otherServices || []).find((s) => s.id === id)
    if (!row) return { ok: false as const, error: 'Service not found' }
    const actor = getSession()?.username || 'user'
    const stamp = sessionCentreStamp()
    let receipt = (data.otherServiceReceipts || []).find((r) => r.serviceId === row.id)
    if (!receipt) {
      receipt = createOtherServiceReceiptRow(data, row, actor, stamp)
      row.receiptNo = receipt.receiptNo
    } else if (reprint) {
      receipt.reprintCount += 1
      receipt.printedAt = nowIso()
      receipt.updatedAt = receipt.printedAt
      receipt.updatedBy = actor
    } else {
      return { ok: true as const, service: row, receipt }
    }
    pushOtherServiceAudit(data, {
      action: reprint ? 'receipt_reprinted' : 'receipt_generated',
      serviceId: row.id,
      detail: `${reprint ? 'Reprinted' : 'Printed'} ${row.receiptNo} for ${row.slipNo}`,
      createdBy: actor,
    })
    save(data)
    return { ok: true as const, service: row, receipt }
  },

  getOtherServiceById(id: string) {
    return (store.getAll().otherServices || []).find((s) => s.id === id)
  },
}
