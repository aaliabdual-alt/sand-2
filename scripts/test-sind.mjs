import { after, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const ts = require('typescript')

const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'sind-tests-'))

async function loadLibModule() {
  const modules = ['types', 'business-types', 'business-inventory', 'business-sales', 'business-parties', 'business-vouchers', 'business-search', 'business-reports', 'business-ai', 'offline-voice-parser', 'crypto', 'calculations', 'integrity', 'search', 'offline-ai', 'invoice-pdf', 'batch']
  for (const name of modules) {
    const source = await readFile(path.resolve(`lib/sind/${name}.ts`), 'utf8')
    const result = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
      },
      fileName: `${name}.ts`,
    })
    await writeFile(path.join(tmpDir, `${name}.cjs`), result.outputText, 'utf8')
  }

  // Rewrite relative require('./x') calls to './x.cjs' so Node CJS resolves cleanly
  for (const name of modules) {
    const filePath = path.join(tmpDir, `${name}.cjs`)
    let code = await readFile(filePath, 'utf8')
    code = code.replace(/require\("\.\/([^"]+)"\)/g, 'require("./$1.cjs")')
    await writeFile(filePath, code, 'utf8')
  }

  return {
    types: require(path.join(tmpDir, 'types.cjs')),
    businessTypes: require(path.join(tmpDir, 'business-types.cjs')),
    businessInv: require(path.join(tmpDir, 'business-inventory.cjs')),
    businessSales: require(path.join(tmpDir, 'business-sales.cjs')),
    businessParties: require(path.join(tmpDir, 'business-parties.cjs')),
    businessVouchers: require(path.join(tmpDir, 'business-vouchers.cjs')),
    businessSearch: require(path.join(tmpDir, 'business-search.cjs')),
    businessReports: require(path.join(tmpDir, 'business-reports.cjs')),
    businessAi: require(path.join(tmpDir, 'business-ai.cjs')),
    voiceParser: require(path.join(tmpDir, 'offline-voice-parser.cjs')),
    crypto: require(path.join(tmpDir, 'crypto.cjs')),
    calc: require(path.join(tmpDir, 'calculations.cjs')),
    integrity: require(path.join(tmpDir, 'integrity.cjs')),
    search: require(path.join(tmpDir, 'search.cjs')),
    offlineAi: require(path.join(tmpDir, 'offline-ai.cjs')),
    invoicePdf: require(path.join(tmpDir, 'invoice-pdf.cjs')),
    batch: require(path.join(tmpDir, 'batch.cjs')),
  }
}

const sind = await loadLibModule()

after(async () => {
  await rm(tmpDir, { recursive: true, force: true })
})

describe('SIND Financial Core — Smart People, Accounting, Crypto & Integrity', () => {
  it('1. Creates empty v4 vault with primary cash account and initial activity log', () => {
    const vault = sind.types.createEmptyVault('مؤسسة السند', 'sinduser')
    assert.equal(vault.version, 4)
    assert.equal(vault.accounts.length, 1)
    assert.equal(vault.accounts[0].currency, 'YER')
    assert.ok(Array.isArray(vault.activityLog) && vault.activityLog.length === 0)
    assert.equal(vault.accounts[0].openingBalance, 0)
    assert.equal(sind.calc.currentBalance(vault, 'YER'), 0)
  })

  it('2. Ranks smart person suggestions: exact > prefix > partial with Arabic normalization', () => {
    const people = [
      { id: 'p1', name: 'محمد علي صالح', phone: '777111222', address: '', notes: '', openingBalance: 0, openingDirection: 'receivable', code: 'P-001', category: 'عميل', pinned: false, createdAt: '2026-01-01T00:00:00Z' },
      { id: 'p2', name: 'أحمد سالم', phone: '770000111', address: '', notes: '', openingBalance: 0, openingDirection: 'receivable', code: 'P-002', category: 'مورد', pinned: true, createdAt: '2026-01-02T00:00:00Z' },
      { id: 'p3', name: 'احمد', phone: '733333444', address: '', notes: '', openingBalance: 0, openingDirection: 'receivable', code: 'P-003', category: 'عميل', pinned: false, createdAt: '2026-01-03T00:00:00Z' },
      { id: 'p4', name: 'ياسر أحمد', phone: '711111999', address: '', notes: '', openingBalance: 0, openingDirection: 'receivable', code: 'P-004', category: 'صديق', archived: true, createdAt: '2026-01-04T00:00:00Z' },
    ]
    const results = sind.calc.rankPeopleSuggestions(people, 'أحمد')
    assert.equal(results.length, 2, 'excludes archived people by default')
    assert.equal(results[0].person.id, 'p3', 'exact normalized match ranks first even without hamza')
    assert.equal(results[0].matchKind, 'exact')
    assert.equal(results[1].person.id, 'p2', 'prefix match ranks second')
    assert.equal(results[1].matchKind, 'prefix')

    const byCode = sind.calc.rankPeopleSuggestions(people, 'P-001')
    assert.equal(byCode[0].person.id, 'p1')
    assert.equal(byCode[0].matchKind, 'exact')
  })

  it('3. Allows distinct individuals sharing the exact same name without balance collision', () => {
    const vault = sind.types.createEmptyVault('اختبار', 'tester')
    const p1 = { id: 'person-a', name: 'خالد محمد', phone: '777100100', address: '', notes: '', openingBalance: 0, openingDirection: 'receivable', currency: 'YER', createdAt: '2026-01-01T00:00:00Z' }
    const p2 = { id: 'person-b', name: 'خالد محمد', phone: '733200200', address: '', notes: '', openingBalance: 0, openingDirection: 'receivable', currency: 'YER', createdAt: '2026-01-02T00:00:00Z' }
    vault.people.push(p1, p2)
    vault.debts.push({
      id: 'd1', personId: 'person-a', accountId: vault.accounts[0].id, currency: 'YER', personName: 'خالد محمد',
      direction: 'receivable', originalAmount: 5000, date: '2026-01-05', dueDate: '2026-02-01', note: '', attachments: [],
      payments: [], history: [], isOpeningBalance: false, createdAt: '2026-01-05T00:00:00Z', updatedAt: '2026-01-05T00:00:00Z',
    })
    vault.debts.push({
      id: 'd2', personId: 'person-b', accountId: vault.accounts[0].id, currency: 'YER', personName: 'خالد محمد',
      direction: 'payable', originalAmount: 2000, date: '2026-01-06', dueDate: '2026-02-01', note: '', attachments: [],
      payments: [], history: [], isOpeningBalance: false, createdAt: '2026-01-06T00:00:00Z', updatedAt: '2026-01-06T00:00:00Z',
    })
    assert.equal(sind.calc.personBalance(vault, 'person-a', 'YER'), 5000)
    assert.equal(sind.calc.personBalance(vault, 'person-b', 'YER'), -2000)
  })

  it('4. Records receivable/payable debts, partial & full repayments, and accurate cash deltas', () => {
    const vault = sind.types.createEmptyVault('اختبار', 'tester')
    const accId = vault.accounts[0].id
    vault.accounts[0].openingBalance = 10000
    vault.accounts[0].openingBalances = { YER: 10000 }

    const debt = {
      id: 'debt-1', personId: 'p1', accountId: accId, currency: 'YER', personName: 'سمير',
      direction: 'receivable', originalAmount: 3000, date: '2026-01-10', dueDate: '2026-01-20',
      note: '', attachments: [], payments: [], history: [], isOpeningBalance: false,
      createdAt: '2026-01-10T10:00:00Z', updatedAt: '2026-01-10T10:00:00Z',
    }
    vault.debts.push(debt)
    vault.transactions.push({
      id: 'tx-debt-out', kind: 'debt-out', amount: 3000, date: '2026-01-10', accountId: accId, currency: 'YER',
      status: 'active', category: 'دين مستحق لي', description: 'إقراض سمير', method: 'cash', debtId: 'debt-1',
      attachments: [], createdAt: '2026-01-10T10:00:00Z', updatedAt: '2026-01-10T10:00:00Z',
    })
    assert.equal(sind.calc.accountBalance(vault, accId, 'YER'), 7000)
    assert.equal(sind.calc.remainingDebt(debt), 3000)

    // Partial payment of 1200
    debt.payments.push({ id: 'pay-1', amount: 1200, date: '2026-01-12', note: 'دفعة أولى', accountId: accId, transactionId: 'tx-rep-1' })
    vault.transactions.push({
      id: 'tx-rep-1', kind: 'repayment-in', amount: 1200, date: '2026-01-12', accountId: accId, currency: 'YER',
      status: 'active', category: 'تسديد دين', description: 'سداد سمير', method: 'cash', debtId: 'debt-1',
      attachments: [], createdAt: '2026-01-12T10:00:00Z', updatedAt: '2026-01-12T10:00:00Z',
    })
    assert.equal(sind.calc.remainingDebt(debt), 1800)
    assert.equal(sind.calc.accountBalance(vault, accId, 'YER'), 8200)
    assert.equal(sind.calc.debtStatus(debt, '2026-01-15'), 'active')
    assert.equal(sind.calc.debtStatus(debt, '2026-01-25'), 'overdue')

    // Remaining payment of 1800 -> full repayment
    debt.payments.push({ id: 'pay-2', amount: 1800, date: '2026-01-18', note: 'دفعة أخيرة', accountId: accId, transactionId: 'tx-rep-2' })
    vault.transactions.push({
      id: 'tx-rep-2', kind: 'repayment-in', amount: 1800, date: '2026-01-18', accountId: accId, currency: 'YER',
      status: 'active', category: 'تسديد دين', description: 'إغلاق دين سمير', method: 'cash', debtId: 'debt-1',
      attachments: [], createdAt: '2026-01-18T10:00:00Z', updatedAt: '2026-01-18T10:00:00Z',
    })
    assert.equal(sind.calc.remainingDebt(debt), 0)
    assert.equal(sind.calc.debtStatus(debt, '2026-01-25'), 'paid')
    assert.equal(sind.calc.accountBalance(vault, accId, 'YER'), 10000)
  })

  it('5. Reversing a payment or debt via correction entry restores remaining debt & cash balance cleanly', () => {
    const vault = sind.types.createEmptyVault('اختبار', 'tester')
    const accId = vault.accounts[0].id
    vault.accounts[0].openingBalance = 5000
    vault.accounts[0].openingBalances = { YER: 5000 }

    const debt = {
      id: 'debt-rev', personId: 'p1', accountId: accId, currency: 'YER', personName: 'عادل',
      direction: 'receivable', originalAmount: 1000, date: '2026-02-01', dueDate: '',
      note: '', attachments: [],
      payments: [{ id: 'pay-a', amount: 400, date: '2026-02-02', note: '', accountId: accId, transactionId: 'tx-pay-a', reversed: true, reversalTransactionId: 'tx-rev-a' }],
      history: [], isOpeningBalance: false, createdAt: '2026-02-01T00:00:00Z', updatedAt: '2026-02-02T00:00:00Z',
    }
    vault.debts.push(debt)
    vault.transactions.push(
      { id: 'tx-debt-a', kind: 'debt-out', amount: 1000, date: '2026-02-01', accountId: accId, currency: 'YER', status: 'active', category: 'دين', description: '', method: 'cash', debtId: 'debt-rev', attachments: [], createdAt: '2026-02-01T00:00:00Z', updatedAt: '2026-02-01T00:00:00Z' },
      { id: 'tx-pay-a', kind: 'repayment-in', amount: 400, date: '2026-02-02', accountId: accId, currency: 'YER', status: 'active', category: 'سداد', description: '', method: 'cash', debtId: 'debt-rev', attachments: [], createdAt: '2026-02-02T00:00:00Z', updatedAt: '2026-02-02T00:00:00Z' },
      { id: 'tx-rev-a', kind: 'correction', direction: 'out', amount: 400, date: '2026-02-03', accountId: accId, currency: 'YER', status: 'active', category: 'قيد عكسي', description: '', reversalOf: 'tx-pay-a', method: 'transfer', debtId: 'debt-rev', attachments: [], createdAt: '2026-02-03T00:00:00Z', updatedAt: '2026-02-03T00:00:00Z' },
    )
    assert.equal(sind.calc.remainingDebt(debt), 1000, 'reversed payment does not reduce remaining debt')
    assert.equal(sind.calc.accountBalance(vault, accId, 'YER'), 4000, 'cash reflects original lending -400 +400 = -1000')

    // Now reverse the debt itself
    debt.reversed = true
    vault.transactions.push({
      id: 'tx-rev-debt', kind: 'correction', direction: 'in', amount: 1000, date: '2026-02-04', accountId: accId, currency: 'YER', status: 'active', category: 'قيد عكسي', description: '', reversalOf: 'tx-debt-a', method: 'transfer', debtId: 'debt-rev', attachments: [], createdAt: '2026-02-04T00:00:00Z', updatedAt: '2026-02-04T00:00:00Z',
    })
    assert.equal(sind.calc.remainingDebt(debt), 0)
    assert.equal(sind.calc.debtStatus(debt), 'reversed')
    assert.equal(sind.calc.debtTotals(vault, 'YER').receivable, 0)
    assert.equal(sind.calc.accountBalance(vault, accId, 'YER'), 5000, 'cash fully restored')
  })

  it('6. Keeps internal transfers out of income/expense totals while updating account balances', () => {
    const vault = sind.types.createEmptyVault('اختبار', 'tester')
    const cashId = vault.accounts[0].id
    const bankId = 'bank-1'
    vault.accounts[0].openingBalance = 2000
    vault.accounts[0].openingBalances = { YER: 2000 }
    vault.accounts.push({ id: bankId, name: 'البنك', type: 'bank', currency: 'YER', currencies: ['YER'], openingBalance: 0, openingBalances: { YER: 0 }, color: '#2563eb', order: 1, hidden: false, archived: false, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' })
    vault.transactions.push(
      { id: 't-out', kind: 'transfer-out', amount: 500, date: '2026-03-01', accountId: cashId, relatedAccountId: bankId, transferId: 'tr-1', currency: 'YER', status: 'active', category: 'تحويل', description: '', method: 'transfer', attachments: [], createdAt: '2026-03-01T00:00:00Z', updatedAt: '2026-03-01T00:00:00Z' },
      { id: 't-in', kind: 'transfer-in', amount: 500, date: '2026-03-01', accountId: bankId, relatedAccountId: cashId, transferId: 'tr-1', currency: 'YER', status: 'active', category: 'تحويل', description: '', method: 'transfer', attachments: [], createdAt: '2026-03-01T00:00:00Z', updatedAt: '2026-03-01T00:00:00Z' },
    )
    assert.equal(sind.calc.accountBalance(vault, cashId, 'YER'), 1500)
    assert.equal(sind.calc.accountBalance(vault, bankId, 'YER'), 500)
    assert.equal(sind.calc.currentBalance(vault, 'YER'), 2000)
    const movement = sind.calc.periodMovement(vault, '2026-03-01', '2026-03-31', { currency: 'YER' })
    assert.equal(movement.input, 0)
    assert.equal(movement.output, 0)
  })

  it('7. Computes invoice subtotal, discount, tax, and rounded net total accurately', () => {
    const result = sind.calc.invoiceTotals({
      lines: [
        { quantity: 2, unitPrice: 150.25 },
        { quantity: 3, unitPrice: 99.5 },
      ],
      discount: 20,
      taxRate: 15,
    })
    assert.equal(result.subtotal, 599)
    assert.equal(result.tax, 86.85)
    assert.equal(result.total, 665.85)
  })

  it('8. Filters searchVault across Arabic normalization, entity type, date range, and amounts', () => {
    const vault = sind.types.createEmptyVault('اختبار', 'tester')
    vault.people.push({ id: 'p1', name: 'إبراهيم التاجر', phone: '777999000', address: '', notes: '', openingBalance: 0, openingDirection: 'receivable', code: 'P-010', createdAt: '2026-04-01T00:00:00Z' })
    vault.invoices.push({
      id: 'inv-1', number: 'PUR-2026-0001', documentType: 'purchase', customer: 'ابراهيم التاجر', accountId: vault.accounts[0].id,
      currency: 'YER', date: '2026-04-05', time: '10:30', lines: [{ id: 'l1', description: 'بضاعة', quantity: 10, unitPrice: 250 }],
      discount: 0, taxRate: 0, notes: 'مشتريات مخزن', signature: '', status: 'issued', history: [], createdAt: '2026-04-05T10:30:00Z', updatedAt: '2026-04-05T10:30:00Z',
    })
    const hits = sind.search.searchVault(vault, { query: 'ابراهيم', minAmount: 1000, dateFrom: '2026-04-01', dateTo: '2026-04-30' })
    assert.equal(hits.length, 1)
    assert.equal(hits[0].entityType, 'invoice')
    assert.equal(hits[0].kindLabel, 'فاتورة مشتريات')

    const personHits = sind.search.searchVault(vault, { query: 'ابراهيم', entityType: 'person' })
    assert.equal(personHits.length, 1)
    assert.equal(personHits[0].id, 'p1')
  })

  it('9. AES-GCM encryption roundtrip uses random IVs and rejects wrong key or tampered ciphertext', async () => {
    const salt = sind.crypto.randomBytes(16)
    const key = await sind.crypto.deriveEncryptionKey('StrongPass#2026', salt)
    const wrongKey = await sind.crypto.deriveEncryptionKey('WrongPass#2026', salt)
    const payload = { secret: 'سجل مالي سري', amount: 12345.67 }

    const enc1 = await sind.crypto.encryptJson(key, payload)
    const enc2 = await sind.crypto.encryptJson(key, payload)
    assert.notEqual(enc1.iv, enc2.iv, 'each encryption generates a fresh random IV')

    const decrypted = await sind.crypto.decryptJson(key, enc1.iv, enc1.ciphertext)
    assert.deepEqual(decrypted, payload)

    await assert.rejects(sind.crypto.decryptJson(wrongKey, enc1.iv, enc1.ciphertext))
    const tampered = `${enc1.ciphertext.slice(0, -4)}AAAA`
    await assert.rejects(sind.crypto.decryptJson(key, enc1.iv, tampered))
  })

  it('10. PIN PBKDF2 hashing and verification works and rejects wrong PINs', async () => {
    const hashed = await sind.crypto.hashPin('2580')
    assert.ok(hashed.salt && hashed.hash)
    assert.equal(await sind.crypto.verifyPin('2580', hashed.salt, hashed.hash), true)
    assert.equal(await sind.crypto.verifyPin('9999', hashed.salt, hashed.hash), false)
  })

  it('11. SHA-256 integrity hash detects payload tampering deterministically', async () => {
    const vault = sind.types.createEmptyVault('أمان', 'sec')
    const hashA = await sind.crypto.sha256Hex(JSON.stringify(vault))
    const tampered = structuredClone(vault)
    tampered.accounts[0].openingBalance = 999999
    const hashB = await sind.crypto.sha256Hex(JSON.stringify(tampered))
    assert.notEqual(hashA, hashB)
  })

  it('12. Migrates v1 legacy vault data cleanly to v4 with references, codes, and defaults', () => {
    const legacy = {
      version: 1,
      profile: { displayName: 'مستخدم قديم', username: 'legacy' },
      settings: {
        currency: 'SAR', openingBalance: 1500, theme: 'light',
        incomeCategories: ['راتب'], expenseCategories: ['طعام'],
        remindersEnabled: true, nextInvoiceNumber: 3,
      },
      people: [{ id: 'p-old', name: 'سالم', phone: '777', address: '', notes: '', openingBalance: 0, openingDirection: 'receivable', createdAt: '2024-01-01T00:00:00Z' }],
      debts: [{ id: 'd-old', personName: 'سالم', direction: 'receivable', originalAmount: 200, date: '2024-01-02', dueDate: '', note: '', attachments: [], payments: [{ id: 'pay-old', amount: 50, date: '2024-01-03', note: '', transactionId: 'tx-old' }], history: [], isOpeningBalance: false, createdAt: '2024-01-02T00:00:00Z', updatedAt: '2024-01-03T00:00:00Z' }],
      transactions: [{ id: 'tx-old', kind: 'income', amount: 300, date: '2024-01-05', category: 'راتب', description: 'دفعة', method: 'cash', attachments: [], createdAt: '2024-01-05T00:00:00Z', updatedAt: '2024-01-05T00:00:00Z' }],
      invoices: [],
      reminders: [],
      customTables: [],
      documents: [],
    }
    assert.equal(sind.types.isVaultData(legacy), true)
    const migrated = sind.types.migrateVaultData(legacy)
    assert.equal(migrated.version, 4)
    assert.equal(migrated.accounts.length, 1)
    assert.equal(migrated.accounts[0].openingBalance, 1500)
    assert.equal(migrated.accounts[0].currency, 'SAR')
    assert.equal(migrated.people[0].code, 'P-001')
    assert.equal(migrated.transactions[0].reference, 'TX-0001')
    assert.equal(migrated.transactions[0].accountId, 'legacy-main-account')
  })

  it('13. Integrity audit detects broken links and repairIntegrityIssues fixes them cleanly', () => {
    const vault = sind.types.createEmptyVault('تدقيق', 'audit')
    vault.transactions.push({
      id: 'tx-orphan', kind: 'income', amount: 100, date: '2026-05-01', accountId: 'missing-acc',
      currency: 'USD', status: 'active', category: 'مبيعات', description: 'يتيمة', method: 'cash',
      attachments: [], createdAt: '2026-05-01T00:00:00Z', updatedAt: '2026-05-01T00:00:00Z',
    })
    const before = sind.integrity.runIntegrityAudit(vault)
    assert.equal(before.healthy, false)
    assert.ok(before.summary.issuesCount >= 1)

    const fixed = sind.integrity.repairIntegrityIssues(vault)
    assert.ok(fixed >= 1)
    const afterAudit = sind.integrity.runIntegrityAudit(vault)
    assert.equal(afterAudit.healthy, true)
    assert.ok(vault.accounts[0].currencies.includes('USD'))
  })

  it('14. Offline AI extracts person statement and strict date range from natural Arabic request', () => {
    const vault = sind.types.createEmptyVault('تاجر', 'merchant')
    const mainAcc = vault.accounts[0].id
    vault.people.push(
      {
        id: 'p-1', name: 'محمد بن صالح المري', phone: '777111222', address: 'صنعاء', notes: '',
        openingBalance: 0, openingDirection: 'receivable', currency: 'YER', code: 'P-001',
        createdAt: '2026-01-01T00:00:00Z',
      },
      {
        id: 'p-2', name: 'خالد عبد الله', phone: '777333444', address: '', notes: '',
        openingBalance: 0, openingDirection: 'receivable', currency: 'YER', code: 'P-002',
        createdAt: '2026-01-01T00:00:00Z',
      },
    )
    vault.transactions.push(
      {
        id: 'tx-in-range-1', kind: 'income', amount: 5000, date: '2026-02-10', accountId: mainAcc,
        currency: 'YER', status: 'active', category: 'مبيعات', description: 'دفعة أولى', method: 'cash',
        personId: 'p-1', personName: 'محمد بن صالح المري', attachments: [],
        createdAt: '2026-02-10T10:00:00Z', updatedAt: '2026-02-10T10:00:00Z',
      },
      {
        id: 'tx-in-range-2', kind: 'expense', amount: 1200, date: '2026-03-15', accountId: mainAcc,
        currency: 'YER', status: 'active', category: 'مصروف', description: 'شحن بضاعة', method: 'cash',
        personId: 'p-1', personName: 'محمد بن صالح المري', attachments: [],
        createdAt: '2026-03-15T10:00:00Z', updatedAt: '2026-03-15T10:00:00Z',
      },
      {
        id: 'tx-outside', kind: 'income', amount: 9000, date: '2026-05-20', accountId: mainAcc,
        currency: 'YER', status: 'active', category: 'مبيعات', description: 'خارج الفترة', method: 'cash',
        personId: 'p-1', personName: 'محمد بن صالح المري', attachments: [],
        createdAt: '2026-05-20T10:00:00Z', updatedAt: '2026-05-20T10:00:00Z',
      },
    )
    vault.debts.push({
      id: 'd-1', personId: 'p-1', personName: 'محمد بن صالح المري', direction: 'receivable',
      originalAmount: 4000, date: '2026-02-15', dueDate: '2026-04-01', accountId: mainAcc, currency: 'YER',
      note: 'دين بضاعة', attachments: [], payments: [], history: [], isOpeningBalance: false,
      createdAt: '2026-02-15T00:00:00Z', updatedAt: '2026-02-15T00:00:00Z',
    })

    const res = sind.offlineAi.runOfflineAssistantQuery(
      vault,
      'ارسلي بيانات وحساب الشخص محمد بن صالح المري من تاريخ 2026-01-01 الى تاريخ 2026-03-31',
      new Date('2026-06-01T12:00:00Z'),
    )
    assert.equal(res.kind, 'person_statement')
    assert.equal(res.personReport.person.id, 'p-1')
    assert.equal(res.personReport.dateFrom, '2026-01-01')
    assert.equal(res.personReport.dateTo, '2026-03-31')
    assert.equal(res.personReport.transactions.length, 2)
    assert.equal(res.personReport.debts.length, 1)
    assert.equal(res.personReport.summaries[0].inflow, 5000)
    assert.equal(res.personReport.summaries[0].outflow, 1200)
    assert.equal(res.personReport.summaries[0].currentNetBalance, 4000)
    assert.ok(res.personReport.shareText.includes('محمد بن صالح المري'))
    assert.ok(!res.personReport.shareText.includes('خارج الفترة'))
  })

  it('15. Offline AI parses Arabic-Indic numerals, slash dates, and relative periods accurately', () => {
    const refDate = new Date('2026-06-15T12:00:00Z')
    const r1 = sind.offlineAi.parseArabicDateRange('من تاريخ ٠١/٠٢/٢٠٢٦ إلى ٢٨/٠٢/٢٠٢٦', refDate)
    assert.equal(r1.from, '2026-02-01')
    assert.equal(r1.to, '2026-02-28')

    const r2 = sind.offlineAi.parseArabicDateRange('كشف حساب أحمد من بداية الشهر إلى اليوم', refDate)
    assert.equal(r2.from, '2026-06-01')
    assert.equal(r2.to, '2026-06-15')

    const r3 = sind.offlineAi.parseArabicDateRange('ملخص الشهر الماضي', refDate)
    assert.equal(r3.from, '2026-05-01')
    assert.equal(r3.to, '2026-05-31')
  })

  it('16. Offline AI handles balances, overdue debts, period summary, and integrity audit intents', () => {
    const vault = sind.types.createEmptyVault('فحص', 'check')
    vault.accounts[0].openingBalances = { YER: 25000 }
    vault.accounts[0].openingBalance = 25000
    const accId = vault.accounts[0].id
    vault.debts.push({
      id: 'd-late', personId: 'p-x', personName: 'طارق', direction: 'receivable',
      originalAmount: 3000, date: '2026-01-10', dueDate: '2026-02-01', accountId: accId, currency: 'YER',
      note: '', attachments: [], payments: [], history: [], isOpeningBalance: false,
      createdAt: '2026-01-10T00:00:00Z', updatedAt: '2026-01-10T00:00:00Z',
    })

    const refNow = new Date('2026-06-15T12:00:00Z')
    const bal = sind.offlineAi.runOfflineAssistantQuery(vault, 'كم رصيد الصندوق والحسابات الآن؟', refNow)
    assert.equal(bal.kind, 'balances')
    assert.equal(bal.currencyTotals[0].balance, 25000)

    const overdue = sind.offlineAi.runOfflineAssistantQuery(vault, 'أظهر الديون المتأخرة', refNow)
    assert.equal(overdue.kind, 'overdue_debts')
    assert.equal(overdue.overdueDebts.length, 1)

    const audit = sind.offlineAi.runOfflineAssistantQuery(vault, 'فحص سلامة الحسابات', refNow)
    assert.equal(audit.kind, 'integrity_audit')
    assert.ok(audit.integrityReport)
  })

  it('17. Converts monetary numbers into accurate Arabic words (tafqeet) across currencies', () => {
    assert.equal(sind.calc.amountToArabicWords(300, 'YER'), 'ثلاث مائة ريال يمني')
    assert.equal(sind.calc.amountToArabicWords('300', 'YER'), 'ثلاث مائة ريال يمني')
    assert.equal(sind.calc.amountToArabicWords('٣٠٠', 'YER'), 'ثلاث مائة ريال يمني')
    assert.equal(sind.calc.amountToArabicWords(1, 'YER'), 'ريال يمني واحد')
    assert.equal(sind.calc.amountToArabicWords(2, 'YER'), 'ريالان يمنيان')
    assert.equal(sind.calc.amountToArabicWords(5, 'YER'), 'خمسة ريالات يمنية')
    assert.equal(sind.calc.amountToArabicWords(15, 'SAR'), 'خمسة عشر ريالاً سعودياً')
    assert.equal(sind.calc.amountToArabicWords(1250, 'USD'), 'ألف ومائتان وخمسون دولاراً أمريكياً')
    assert.equal(sind.calc.amountToArabicWords(25000, 'YER'), 'خمسة وعشرون ألف ريال يمني')
    assert.equal(sind.calc.amountToArabicWords(250.5, 'YER'), 'مائتان وخمسون ريالاً يمنياً وخمسون فلساً')
    assert.equal(sind.calc.amountToArabicWords(0, 'YER'), 'صفر ريال يمني')
    assert.equal(sind.calc.amountToArabicWords(3, 'TRY'), 'ثلاث ليرات تركية')
    assert.equal(sind.calc.amountToArabicWords('', 'YER'), '')
  })

  it('18. Builds valid multi-page PDF 1.4 binary with exact xref byte offsets', () => {
    const fakeJpegA = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0xff, 0xd9])
    const fakeJpegB = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0xaa, 0xbb, 0xff, 0xd9])
    const pdfBytes = sind.invoicePdf.buildPdfFromJpegPages([
      { data: fakeJpegA, width: 1240, height: 1754 },
      { data: fakeJpegB, width: 1240, height: 1754 },
    ])
    const pdfText = new TextDecoder('latin1').decode(pdfBytes)
    assert.ok(pdfText.startsWith('%PDF-1.4\n'))
    assert.ok(pdfText.endsWith('%%EOF'))
    assert.ok(pdfText.includes('/Type /Pages /Kids [3 0 R 6 0 R] /Count 2'))
    assert.ok(pdfText.includes('/Subtype /Image'))

    const xrefSection = pdfText.slice(pdfText.indexOf('xref\n'))
    const offsetLines = xrefSection.split('\n').slice(3, 11)
    assert.equal(offsetLines.length, 8)
    offsetLines.forEach((line, idx) => {
      const byteOffset = Number.parseInt(line.slice(0, 10), 10)
      const objHeader = `${idx + 1} 0 obj`
      assert.equal(pdfText.slice(byteOffset, byteOffset + objHeader.length), objHeader, `object ${idx + 1} xref offset must match byte position`)
    })
  })

  it('19. applyBatchEntries records mixed expenses, incomes, and debts with per-row custom dates', () => {
    const vault = sind.types.createEmptyVault('سند متعدد', 'batch')
    const accId = vault.accounts[0].id
    vault.accounts[0].openingBalance = 10000
    vault.accounts[0].openingBalances = { YER: 10000 }

    const summary = sind.batch.applyBatchEntries(vault, [
      {
        entryType: 'income',
        accountId: accId,
        currency: 'YER',
        amount: 5000,
        date: '2026-07-01',
        time: '09:00',
        category: 'مبيعات',
        description: 'مبيعات صباحية',
        method: 'cash',
      },
      {
        entryType: 'expense',
        accountId: accId,
        currency: 'YER',
        amount: 1500,
        date: '2026-07-02',
        time: '11:30',
        category: 'إيجار',
        description: 'مصروف يومي',
        method: 'cash',
      },
      {
        entryType: 'debt-receivable',
        accountId: accId,
        currency: 'YER',
        amount: 2000,
        date: '2026-07-03',
        time: '14:00',
        dueDate: '2026-07-20',
        category: 'إقراض',
        description: 'بضاعة بالآجل',
        method: 'credit',
        personName: 'سالم بن علي',
      },
      {
        entryType: 'debt-payable',
        accountId: accId,
        currency: 'YER',
        amount: 1000,
        date: '2026-07-04',
        time: '16:15',
        category: 'اقتراض',
        description: 'توريد آجل',
        method: 'credit',
        personName: 'مورد الجملة',
      },
    ])

    assert.equal(summary.savedCount, 4)
    assert.equal(summary.createdTransactions, 4)
    assert.equal(summary.createdDebts, 2)
    assert.equal(summary.createdPeople, 2)
    // 10000 + 5000 - 1500 - 2000 + 1000 = 12500
    assert.equal(sind.calc.currentBalance(vault, 'YER'), 12500)
    const totals = sind.calc.debtTotals(vault, 'YER')
    assert.equal(totals.receivable, 2000)
    assert.equal(totals.payable, 1000)
  })

  it('20. applyDebtUpdate updates unpaid debt atomically and applyDebtDeletion rejects paid debts', () => {
    const vault = sind.types.createEmptyVault('تعديل الديون', 'debt-edit')
    const accId = vault.accounts[0].id
    vault.accounts[0].openingBalance = 8000
    vault.accounts[0].openingBalances = { YER: 8000 }

    sind.batch.applyBatchEntries(vault, [
      {
        entryType: 'debt-receivable',
        accountId: accId,
        currency: 'YER',
        amount: 2000,
        date: '2026-08-01',
        time: '10:00',
        category: 'إقراض',
        description: 'دين أولي',
        method: 'cash',
        personName: 'ناصر',
      },
    ])

    const debt = vault.debts[0]
    assert.equal(sind.calc.currentBalance(vault, 'YER'), 6000)

    // Update date, amount, and direction on unpaid debt
    sind.batch.applyDebtUpdate(vault, {
      ...debt,
      date: '2026-08-05',
      originalAmount: 3000,
      direction: 'payable',
      note: 'تم تعديل المبلغ والاتجاه',
    })

    const updatedDebt = vault.debts[0]
    const linkedTx = vault.transactions.find((t) => t.debtId === updatedDebt.id)
    assert.equal(updatedDebt.date, '2026-08-05')
    assert.equal(updatedDebt.originalAmount, 3000)
    assert.equal(updatedDebt.direction, 'payable')
    assert.equal(linkedTx.date, '2026-08-05')
    assert.equal(linkedTx.amount, 3000)
    assert.equal(linkedTx.kind, 'debt-in')
    assert.equal(sind.calc.currentBalance(vault, 'YER'), 11000)

    // Deleting unpaid debt removes both debt and linked transaction and restores balance
    sind.batch.applyDebtDeletion(vault, updatedDebt.id)
    assert.equal(vault.debts.length, 0)
    assert.equal(vault.transactions.length, 0)
    assert.equal(sind.calc.currentBalance(vault, 'YER'), 8000)

    // Add a debt with an active payment and verify deletion is rejected
    sind.batch.applyBatchEntries(vault, [
      {
        entryType: 'debt-receivable',
        accountId: accId,
        currency: 'YER',
        amount: 1500,
        date: '2026-08-10',
        time: '12:00',
        category: 'إقراض',
        description: 'دين مسدد جزئياً',
        method: 'cash',
        personName: 'فهد',
      },
    ])
    vault.debts[0].payments.push({
      id: 'pay-block',
      amount: 500,
      date: '2026-08-11',
      note: 'دفعة',
      accountId: accId,
      transactionId: 'tx-pay-block',
    })
    assert.throws(() => sind.batch.applyDebtDeletion(vault, vault.debts[0].id))
  })

  it('21. collectOperationsInDateRange filters strictly and buildDateRangeInvoice creates accurate invoice lines', () => {
    const vault = sind.types.createEmptyVault('فواتير الفترة', 'range-inv')
    const accId = vault.accounts[0].id

    sind.batch.applyBatchEntries(vault, [
      {
        entryType: 'income',
        accountId: accId,
        currency: 'YER',
        amount: 1000,
        date: '2026-09-01',
        time: '09:00',
        category: 'مبيعات',
        description: 'عملية قبل الفترة',
        method: 'cash',
      },
      {
        entryType: 'income',
        accountId: accId,
        currency: 'YER',
        amount: 2500,
        date: '2026-09-10',
        time: '10:00',
        category: 'مبيعات',
        description: 'بيع بضاعة',
        method: 'cash',
        personName: 'عميل أول',
      },
      {
        entryType: 'expense',
        accountId: accId,
        currency: 'YER',
        amount: 750,
        date: '2026-09-15',
        time: '14:00',
        category: 'شحن',
        description: 'نقل بضاعة',
        method: 'cash',
      },
      {
        entryType: 'income',
        accountId: accId,
        currency: 'YER',
        amount: 4000,
        date: '2026-09-25',
        time: '16:00',
        category: 'مبيعات',
        description: 'عملية بعد الفترة',
        method: 'cash',
      },
    ])

    const ops = sind.batch.collectOperationsInDateRange(vault, {
      dateFrom: '2026-09-05',
      dateTo: '2026-09-20',
      currency: 'YER',
    })
    assert.equal(ops.length, 2)
    assert.equal(ops[0].date, '2026-09-10')
    assert.equal(ops[1].date, '2026-09-15')

    const invoice = sind.batch.buildDateRangeInvoice(vault, {
      operations: ops,
      dateFrom: '2026-09-05',
      dateTo: '2026-09-20',
      documentType: 'sales',
      customer: 'عميل أول',
      accountId: accId,
      currency: 'YER',
      accent: 'rose',
      notes: 'كشف مفصل',
    })
    assert.equal(invoice.lines.length, 2)
    assert.equal(invoice.accent, 'rose')
    assert.equal(invoice.currency, 'YER')
    const totals = sind.calc.invoiceTotals(invoice)
    assert.equal(totals.total, 3250)
    assert.ok(invoice.notes.includes('2026-09-05'))
    assert.ok(invoice.notes.includes('2026-09-20'))
  })

  it('22. Creates isolated v1 business vault from 13-step wizard input with strict accounting defaults', async () => {
    const pinCreds = await sind.crypto.hashPin('2468')
    const vault = sind.businessTypes.createEmptyBusinessVault(
      {
        facilityName: 'مؤسسة النور التجارية',
        activityType: 'wholesale',
        ownerName: 'أحمد سالم',
        phone: '771234567',
        city: 'صنعاء',
        address: 'شارع حدة',
        baseCurrency: 'YER',
        multiCurrencyEnabled: true,
        extraCurrencies: [
          { code: 'SAR', name: 'الريال السعودي', rateToBase: 140 },
          { code: 'USD', name: 'الدولار الأمريكي', rateToBase: 530 },
        ],
        warehouses: [
          { name: 'المستودع الرئيسي', location: 'حدة', isDefault: true },
          { name: 'مستودع الجملة', location: 'السبعين', isDefault: false },
        ],
        cashboxes: [
          { name: 'الصندوق الرئيسي', type: 'cash', currency: 'YER', openingBalance: 150000, isDefault: true },
          { name: 'خزينة الدولار', type: 'safe', currency: 'USD', openingBalance: 500, isDefault: false },
        ],
        priceTiers: [
          { id: 'retail', label: 'تجزئة', enabled: true, isDefault: true },
          { id: 'semi_wholesale', label: 'نصف جملة', enabled: true, isDefault: false },
          { id: 'wholesale', label: 'جملة', enabled: true, isDefault: false },
        ],
        invoice: {
          prefix: 'noor',
          nextNumber: 100,
          paperSize: '80mm',
          headerNote: 'أهلاً بكم',
          footerNote: 'شكراً لتعاملكم',
          showLogo: true,
          showTax: true,
          showPhone: true,
          showAddress: true,
        },
        tax: { enabled: true, defaultRate: 5, inclusive: false, taxNumber: 'TX-99' },
        creditPolicy: 'warn_override',
        username: 'alnoor-shop',
        password: 'StrongPassword123',
      },
      'alnoor-shop',
      pinCreds,
    )

    assert.equal(vault.version, 1)
    assert.equal(vault.accountType, 'business')
    assert.equal(vault.profile.facilityName, 'مؤسسة النور التجارية')
    assert.equal(vault.warehouses.length, 2)
    assert.equal(vault.cashboxes.length, 2)
    assert.equal(vault.cashboxes[0].openingBalances.YER, 150000)
    assert.equal(vault.cashboxes[1].openingBalances.USD, 500)
    assert.equal(vault.currencies.length, 3)
    assert.equal(vault.settings.allowNegativeStock, false)
    assert.equal(vault.settings.costingMethod, 'weighted_average_per_warehouse')
    assert.equal(vault.settings.invoice.prefix, 'NOOR')
    assert.equal(vault.settings.invoice.nextNumber, 100)
    assert.equal(vault.settings.tax.enabled, true)
    assert.equal(vault.settings.tax.defaultRate, 5)
    assert.equal(vault.activityLog.length, 1)
    assert.equal(await sind.crypto.verifyPin('2468', vault.settings.pinSalt, vault.settings.pinHash), true)
    assert.equal(await sind.crypto.verifyPin('0000', vault.settings.pinSalt, vault.settings.pinHash), false)
  })

  it('23. Strictly isolates Personal and Business vault schemas against cross-type confusion', () => {
    const personal = sind.types.createEmptyVault('حساب شخصي', 'personal-user')
    const business = sind.businessTypes.createEmptyBusinessVault(
      {
        facilityName: 'متجر السلام',
        activityType: 'grocery',
        ownerName: 'خالد',
        phone: '',
        city: '',
        address: '',
        baseCurrency: 'YER',
        multiCurrencyEnabled: false,
        extraCurrencies: [],
        warehouses: [],
        cashboxes: [],
        priceTiers: [],
        invoice: {
          prefix: 'INV',
          nextNumber: 1,
          paperSize: '80mm',
          headerNote: '',
          footerNote: '',
          showLogo: true,
          showTax: false,
          showPhone: true,
          showAddress: true,
        },
        tax: { enabled: false, defaultRate: 0, inclusive: false, taxNumber: '' },
        username: 'salam-store',
        password: 'StrongPassword123',
      },
      'salam-store',
    )

    assert.equal(sind.types.isVaultData(personal), true)
    assert.equal(sind.businessTypes.isBusinessVaultData(personal), false)

    assert.equal(sind.businessTypes.isBusinessVaultData(business), true)
    assert.equal(sind.types.isVaultData(business), false)
  })

  it('24. Normalizes business vault defaults and enforces non-negative stock & weighted average costing', () => {
    const raw = sind.businessTypes.createEmptyBusinessVault(
      {
        facilityName: 'مخازن الأمل',
        activityType: 'electronics',
        ownerName: 'عمر',
        phone: '',
        city: 'عدن',
        address: '',
        baseCurrency: 'USD',
        multiCurrencyEnabled: false,
        extraCurrencies: [],
        warehouses: [{ name: 'رئيسي', location: 'عدن', isDefault: true }],
        cashboxes: [{ name: 'صندوق USD', type: 'cash', currency: 'USD', openingBalance: -500, isDefault: true }],
        priceTiers: [{ id: 'retail', label: 'تجزئة', enabled: false, isDefault: false }],
        invoice: {
          prefix: 'bad prefix!!',
          nextNumber: 0,
          paperSize: 'a4',
          headerNote: '',
          footerNote: '',
          showLogo: true,
          showTax: false,
          showPhone: true,
          showAddress: true,
        },
        tax: { enabled: false, defaultRate: 15, inclusive: false, taxNumber: '' },
        username: 'alamal',
        password: 'StrongPassword123',
      },
      'alamal',
    )

    const normalized = sind.businessTypes.normalizeBusinessVaultData({
      ...raw,
      settings: { ...raw.settings, creditPolicy: 'unknown' },
    })
    assert.equal(normalized.cashboxes[0].openingBalances.USD, 0)
    assert.equal(normalized.settings.invoice.prefix, 'INV')
    assert.equal(normalized.settings.invoice.nextNumber, 1)
    assert.equal(normalized.settings.tax.defaultRate, 0)
    assert.equal(normalized.settings.allowNegativeStock, false)
    assert.equal(normalized.settings.costingMethod, 'weighted_average_per_warehouse')
    assert.equal(normalized.settings.creditPolicy, 'warn_override')
    assert.equal(normalized.priceTiers[0].enabled, true)
    assert.equal(normalized.priceTiers[0].isDefault, true)
  })

  function makeTestBusinessVault() {
    const vault = sind.businessTypes.createEmptyBusinessVault(
      {
        facilityName: 'مخازن سند للاختبار',
        activityType: 'wholesale',
        ownerName: 'أحمد',
        phone: '',
        city: 'صنعاء',
        address: '',
        baseCurrency: 'YER',
        multiCurrencyEnabled: false,
        extraCurrencies: [],
        warehouses: [
          { name: 'المستودع الرئيسي', location: 'حدة', isDefault: true },
          { name: 'مستودع الفرع', location: 'التحرير', isDefault: false },
        ],
        cashboxes: [{ name: 'الصندوق', type: 'cash', currency: 'YER', openingBalance: 0, isDefault: true }],
        priceTiers: [
          { id: 'retail', label: 'تجزئة', enabled: true, isDefault: true },
          { id: 'semi_wholesale', label: 'نصف جملة', enabled: true, isDefault: false },
          { id: 'wholesale', label: 'جملة', enabled: true, isDefault: false },
        ],
        invoice: {
          prefix: 'INV',
          nextNumber: 1,
          paperSize: '80mm',
          headerNote: '',
          footerNote: '',
          showLogo: true,
          showTax: false,
          showPhone: true,
          showAddress: true,
        },
        tax: { enabled: false, defaultRate: 0, inclusive: false, taxNumber: '' },
        username: 'inv-test',
        password: 'StrongPassword123',
      },
      'inv-test',
    )
    const item = {
      id: 'item-rice',
      code: 'ITM-0001',
      barcode: '6280000111',
      name: 'أرز بسمتي 5 كجم',
      categoryId: '',
      unitId: '',
      description: '',
      defaultCost: 1000,
      prices: { retail: 1600, semi_wholesale: 1450, wholesale: 1300 },
      reorderPoint: 10,
      trackExpiry: true,
      hasVariants: false,
      variants: [],
      archived: false,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    }
    vault.items.push(item)
    return { vault, whMain: vault.warehouses[0].id, whBranch: vault.warehouses[1].id, itemId: item.id }
  }

  it('25. Computes weighted average cost independently per item per warehouse', () => {
    const { vault, whMain, whBranch, itemId } = makeTestBusinessVault()

    // Main warehouse: 10 @ 1000 + 10 @ 2000 => qty 20, avgCost 1500
    sind.businessInv.applyStockMovement(vault, { type: 'opening', itemId, warehouseId: whMain, qty: 10, unitCost: 1000, date: '2026-01-01' })
    sind.businessInv.applyStockMovement(vault, { type: 'purchase_in', itemId, warehouseId: whMain, qty: 10, unitCost: 2000, date: '2026-01-02' })

    // Branch warehouse: 5 @ 1200 => qty 5, avgCost 1200 (independent from main!)
    sind.businessInv.applyStockMovement(vault, { type: 'purchase_in', itemId, warehouseId: whBranch, qty: 5, unitCost: 1200, date: '2026-01-02' })

    const mainBal = sind.businessInv.getStockBalanceRecord(vault, itemId, whMain)
    const branchBal = sind.businessInv.getStockBalanceRecord(vault, itemId, whBranch)
    assert.equal(mainBal.qtyOnHand, 20)
    assert.equal(mainBal.avgCost, 1500)
    assert.equal(branchBal.qtyOnHand, 5)
    assert.equal(branchBal.avgCost, 1200)
    assert.equal(sind.businessInv.getItemTotalQty(vault, itemId), 25)
  })

  it('26. Enforces strict no-negative-stock rule on outgoing movements and transfers', () => {
    const { vault, whMain, whBranch, itemId } = makeTestBusinessVault()
    sind.businessInv.applyStockMovement(vault, { type: 'opening', itemId, warehouseId: whMain, qty: 4, unitCost: 1000 })

    assert.throws(() => {
      sind.businessInv.applyStockMovement(vault, { type: 'sale_out', itemId, warehouseId: whMain, qty: 5 })
    })
    assert.throws(() => {
      sind.businessInv.applyWarehouseTransfer(vault, { fromWarehouseId: whMain, toWarehouseId: whBranch, itemId, qty: 10 })
    })
    assert.equal(sind.businessInv.getItemAvailableQty(vault, itemId, whMain), 4)
    assert.equal(vault.stockMovements.length, 1, 'rejected movements do not pollute immutable ledger')
  })

  it('27. Performs atomic inter-warehouse transfer preserving total qty and updating destination weighted average cost', () => {
    const { vault, whMain, whBranch, itemId } = makeTestBusinessVault()
    sind.businessInv.applyStockMovement(vault, { type: 'opening', itemId, warehouseId: whMain, qty: 10, unitCost: 1000 })
    sind.businessInv.applyStockMovement(vault, { type: 'opening', itemId, warehouseId: whBranch, qty: 10, unitCost: 2000 })

    // Transfer 10 @ 1000 from Main to Branch => Branch becomes 20 @ 1500
    const transfer = sind.businessInv.applyWarehouseTransfer(vault, {
      fromWarehouseId: whMain,
      toWarehouseId: whBranch,
      itemId,
      qty: 10,
      date: '2026-02-01',
    })
    assert.equal(transfer.unitCost, 1000)
    assert.equal(sind.businessInv.getItemTotalQty(vault, itemId, whMain), 0)
    assert.equal(sind.businessInv.getItemTotalQty(vault, itemId, whBranch), 20)
    assert.equal(sind.businessInv.getStockBalanceRecord(vault, itemId, whBranch).avgCost, 1500)
    assert.equal(vault.transfers.length, 1)
    assert.equal(vault.stockMovements.length, 4)
  })

  it('28. Posts stocktake variance adjustments and computes valuation with low-stock, out-of-stock, and expiry alerts', () => {
    const { vault, whMain, itemId } = makeTestBusinessVault()
    // Add a second item with zero stock to test outOfStockCount
    vault.items.push({
      id: 'item-oil',
      code: 'ITM-0002',
      barcode: '',
      name: 'زيت طبخ',
      categoryId: '',
      unitId: '',
      description: '',
      defaultCost: 500,
      prices: { retail: 800, semi_wholesale: 700, wholesale: 650 },
      reorderPoint: 5,
      trackExpiry: false,
      hasVariants: false,
      variants: [],
      archived: false,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    })

    sind.businessInv.applyStockMovement(vault, {
      type: 'purchase_in',
      itemId,
      warehouseId: whMain,
      qty: 12,
      unitCost: 1000,
      batchNumber: 'LOT-A',
      expiryDate: '2026-06-20',
      date: '2026-06-01',
    })

    // Stocktake counts 8 instead of 12 => adjustment_out of 4, diffValue -4000
    const st = sind.businessInv.applyStocktake(vault, {
      warehouseId: whMain,
      date: '2026-06-05',
      note: 'جرد فعلي',
      counts: [{ itemId, countedQty: 8 }],
    })
    assert.equal(st.totalVarianceValue, -4000)
    assert.equal(sind.businessInv.getItemTotalQty(vault, itemId, whMain), 8)
    assert.throws(() =>
      sind.businessInv.applyStocktake(vault, {
        warehouseId: whMain,
        counts: [{ itemId, countedQty: -1 }],
      }),
    )

    const val = sind.businessInv.getInventoryValuation(vault, whMain, '2026-06-10')
    assert.equal(val.totalItems, 2)
    assert.equal(val.totalUnits, 8)
    assert.equal(val.totalCostValue, 8000)
    assert.equal(val.totalRetailValue, 12800)
    assert.equal(val.lowStockCount, 1) // 8 <= reorderPoint 10
    assert.equal(val.outOfStockCount, 1) // item-oil has 0
    assert.equal(val.expiringSoonCount, 1) // LOT-A expires in 10 days
    assert.equal(val.expiringBatches[0].daysLeft, 10)
  })

  it('29. Issues POS sale invoice deducting stock, computing weighted-average COGS/profit, and updating live cashbox balance', () => {
    const { vault, whMain, itemId } = makeTestBusinessVault()
    const cbId = vault.cashboxes[0].id
    vault.cashboxes[0].openingBalances = { YER: 5000 }
    sind.businessInv.applyStockMovement(vault, { type: 'opening', itemId, warehouseId: whMain, qty: 10, unitCost: 1000 })

    // Sell 3 units at retail 1600 = 4800, discount 300 => total 4500, COGS 3000, profit 1500
    const inv = sind.businessSales.applySaleInvoice(vault, {
      warehouseId: whMain,
      cashboxId: cbId,
      customerName: 'عميل نقدي',
      priceTierId: 'retail',
      paymentMethod: 'cash',
      discount: 300,
      date: '2026-07-01',
      lines: [{ itemId, qty: 3, unitPrice: 1600 }],
    })
    assert.equal(inv.total, 4500)
    assert.equal(inv.cogsTotal, 3000)
    assert.equal(inv.grossProfit, 1500)
    assert.equal(sind.businessInv.getItemTotalQty(vault, itemId, whMain), 7)
    assert.equal(sind.businessSales.getCashboxLiveBalance(vault, cbId, 'YER'), 9500)
    assert.equal(vault.settings.invoice.nextNumber, 2)
  })

  it('30. Rejects sale invoice exceeding available warehouse stock without mutating inventory or cashbox', () => {
    const { vault, whMain, itemId } = makeTestBusinessVault()
    const cbId = vault.cashboxes[0].id
    sind.businessInv.applyStockMovement(vault, { type: 'opening', itemId, warehouseId: whMain, qty: 2, unitCost: 1000 })

    assert.throws(() => {
      sind.businessSales.applySaleInvoice(vault, {
        warehouseId: whMain,
        cashboxId: cbId,
        priceTierId: 'retail',
        paymentMethod: 'cash',
        lines: [{ itemId, qty: 3, unitPrice: 1600 }],
      })
    })
    assert.equal(sind.businessInv.getItemTotalQty(vault, itemId, whMain), 2)
    assert.equal(vault.invoices.length, 0)
    assert.equal(vault.cashMovements.length, 0)
  })

  it('31. Handles partial and full sales returns restoring warehouse stock and cashbox balance', () => {
    const { vault, whMain, itemId } = makeTestBusinessVault()
    const cbId = vault.cashboxes[0].id
    sind.businessInv.applyStockMovement(vault, { type: 'opening', itemId, warehouseId: whMain, qty: 10, unitCost: 1000 })

    const sale = sind.businessSales.applySaleInvoice(vault, {
      warehouseId: whMain,
      cashboxId: cbId,
      priceTierId: 'retail',
      paymentMethod: 'cash',
      date: '2026-07-02',
      lines: [{ itemId, qty: 4, unitPrice: 1600 }],
    })
    assert.equal(sind.businessSales.getCashboxLiveBalance(vault, cbId, 'YER'), 6400)

    // Partial return of 1 unit
    sind.businessSales.applySaleReturn(vault, {
      originalInvoiceId: sale.id,
      cashboxId: cbId,
      date: '2026-07-03',
      items: [{ itemId, qty: 1 }],
    })
    assert.equal(sale.status, 'posted')
    assert.equal(sind.businessInv.getItemTotalQty(vault, itemId, whMain), 7)
    assert.equal(sind.businessSales.getCashboxLiveBalance(vault, cbId, 'YER'), 4800)

    // Cannot return more than remaining 3
    assert.throws(() => {
      sind.businessSales.applySaleReturn(vault, {
        originalInvoiceId: sale.id,
        cashboxId: cbId,
        items: [{ itemId, qty: 4 }],
      })
    })

    // Return remaining 3 => marks original returned
    sind.businessSales.applySaleReturn(vault, {
      originalInvoiceId: sale.id,
      cashboxId: cbId,
      date: '2026-07-04',
      items: [{ itemId, qty: 3 }],
    })
    assert.equal(sale.status, 'returned')
    assert.equal(sind.businessInv.getItemTotalQty(vault, itemId, whMain), 10)
    assert.equal(sind.businessSales.getCashboxLiveBalance(vault, cbId, 'YER'), 0)

    const summary = sind.businessSales.getSalesSummary(vault)
    assert.equal(summary.netSales, 0)
    assert.equal(summary.netProfit, 0)
  })

  it('32. Computes tax-exclusive and tax-inclusive sales totals accurately', () => {
    const ex = sind.businessSales.calculateSaleTotals({
      lines: [{ qty: 2, unitPrice: 100, unitCost: 60 }],
      taxEnabled: true,
      taxRate: 15,
      taxInclusive: false,
    })
    assert.equal(ex.subtotal, 200)
    assert.equal(ex.taxAmount, 30)
    assert.equal(ex.total, 230)
    assert.equal(ex.grossProfit, 80)

    const inc = sind.businessSales.calculateSaleTotals({
      lines: [{ qty: 1, unitPrice: 115, unitCost: 60 }],
      taxEnabled: true,
      taxRate: 15,
      taxInclusive: true,
    })
    assert.equal(inc.taxableAmount, 100)
    assert.equal(inc.taxAmount, 15)
    assert.equal(inc.total, 115)
    assert.equal(inc.grossProfit, 40)
  })

  it('33. Posts purchase invoice updating warehouse stock, weighted average cost, cashbox, and supplier ledger', () => {
    const { vault, whMain, itemId } = makeTestBusinessVault()
    const cbId = vault.cashboxes[0].id
    vault.cashboxes[0].openingBalances = { YER: 50000 }
    sind.businessInv.applyStockMovement(vault, { type: 'opening', itemId, warehouseId: whMain, qty: 10, unitCost: 1000 })

    const supplier = sind.businessParties.upsertBusinessParty(vault, {
      name: 'مؤسسة التوريد',
      role: 'supplier',
      phone: '777000111',
    })

    // Purchase 10 @ 1400 = 14000, pay 4000 cash + 10000 credit
    const pur = sind.businessParties.applyPurchaseInvoice(vault, {
      warehouseId: whMain,
      cashboxId: cbId,
      partyId: supplier.id,
      paymentMethod: 'mixed',
      paidAmount: 4000,
      date: '2026-08-01',
      lines: [{ itemId, qty: 10, unitCost: 1400, batchNumber: 'SUP-1', expiryDate: '2027-01-01' }],
    })
    assert.equal(pur.number, 'PUR-0001')
    assert.equal(pur.total, 14000)
    assert.equal(pur.remainingAmount, 10000)
    const bal = sind.businessInv.getStockBalanceRecord(vault, itemId, whMain)
    assert.equal(bal.qtyOnHand, 20)
    assert.equal(bal.avgCost, 1200) // (10*1000 + 10*1400)/20
    assert.equal(sind.businessSales.getCashboxLiveBalance(vault, cbId, 'YER'), 46000)
    assert.equal(sind.businessParties.getPartyBalance(vault, supplier.id).netBalance, -10000)
  })

  it('34. Enforces returnable qty and strict no-negative-stock guard on purchase returns', () => {
    const { vault, whMain, itemId } = makeTestBusinessVault()
    const cbId = vault.cashboxes[0].id
    vault.cashboxes[0].openingBalances = { YER: 20000 }
    const supplier = sind.businessParties.upsertBusinessParty(vault, { name: 'مورد الجملة', role: 'supplier' })

    const pur = sind.businessParties.applyPurchaseInvoice(vault, {
      warehouseId: whMain,
      cashboxId: cbId,
      partyId: supplier.id,
      paymentMethod: 'cash',
      date: '2026-08-02',
      lines: [{ itemId, qty: 5, unitCost: 1000 }],
    })
    // Sell 3 leaving only 2 in warehouse
    sind.businessSales.applySaleInvoice(vault, {
      warehouseId: whMain,
      cashboxId: cbId,
      priceTierId: 'retail',
      paymentMethod: 'cash',
      lines: [{ itemId, qty: 3, unitPrice: 1500 }],
    })

    // Cannot return 3 to supplier when only 2 exist in warehouse
    assert.throws(() => {
      sind.businessParties.applyPurchaseReturn(vault, {
        originalInvoiceId: pur.id,
        cashboxId: cbId,
        items: [{ itemId, qty: 3 }],
      })
    })
    assert.equal(sind.businessInv.getItemTotalQty(vault, itemId, whMain), 2)

    // Returning 2 succeeds, restores cashbox refund of 2000, and leaves warehouse at 0
    const pret = sind.businessParties.applyPurchaseReturn(vault, {
      originalInvoiceId: pur.id,
      cashboxId: cbId,
      date: '2026-08-03',
      items: [{ itemId, qty: 2 }],
    })
    assert.equal(pret.number, 'PRET-0001')
    assert.equal(sind.businessInv.getItemTotalQty(vault, itemId, whMain), 0)
    // Cash: 20000 - 5000 (purchase) + 4500 (sale) + 2000 (return refund) = 21500
    assert.equal(sind.businessSales.getCashboxLiveBalance(vault, cbId, 'YER'), 21500)
  })

  it('35. Tracks unified net balance for dual-role party across sales, purchases, receipts, and payments', () => {
    const { vault, whMain, itemId } = makeTestBusinessVault()
    const cbId = vault.cashboxes[0].id
    vault.cashboxes[0].openingBalances = { YER: 10000 }

    const dual = sind.businessParties.upsertBusinessParty(vault, {
      name: 'شركة الأفق (عميل ومورد)',
      role: 'both',
      openingBalance: 1000, // they owe us 1000
    })

    // Purchase 5 @ 1000 credit => we owe 5000 (net: 1000 - 5000 = -4000)
    sind.businessParties.applyPurchaseInvoice(vault, {
      warehouseId: whMain,
      partyId: dual.id,
      paymentMethod: 'credit',
      lines: [{ itemId, qty: 5, unitCost: 1000 }],
    })
    assert.equal(sind.businessParties.getPartyBalance(vault, dual.id).netBalance, -4000)

    // Sale 2 @ 1800 credit => they owe +3600 (net: -4000 + 3600 = -400)
    sind.businessSales.applySaleInvoice(vault, {
      warehouseId: whMain,
      partyId: dual.id,
      priceTierId: 'retail',
      paymentMethod: 'credit',
      lines: [{ itemId, qty: 2, unitPrice: 1800 }],
    })
    assert.equal(sind.businessParties.getPartyBalance(vault, dual.id).netBalance, -400)

    // Payment voucher of 1500 to party => net becomes -400 + 1500 = +1100 (receivable)
    sind.businessParties.applyPartyReceiptOrPayment(vault, {
      partyId: dual.id,
      cashboxId: cbId,
      kind: 'payment',
      amount: 1500,
    })
    // Receipt voucher of 300 from party => net becomes +1100 - 300 = +800
    sind.businessParties.applyPartyReceiptOrPayment(vault, {
      partyId: dual.id,
      cashboxId: cbId,
      kind: 'receipt',
      amount: 300,
    })
    assert.equal(sind.businessParties.getPartyBalance(vault, dual.id).netBalance, 800)
    const allTotals = sind.businessParties.getAllPartiesTotals(vault)
    assert.equal(allTotals.totalReceivable, 800)
    assert.equal(allTotals.totalPayable, 0)
  })

  it('36. Enforces customer credit limit in both warn_override and block modes without mutating stock', () => {
    const { vault, whMain, itemId } = makeTestBusinessVault()
    sind.businessInv.applyStockMovement(vault, { type: 'opening', itemId, warehouseId: whMain, qty: 10, unitCost: 1000 })
    const customer = sind.businessParties.upsertBusinessParty(vault, {
      name: 'عميل بحد ائتماني',
      role: 'customer',
      creditLimit: 2000,
    })

    // Default warn_override throws CREDIT_LIMIT_EXCEEDED and leaves stock untouched
    assert.throws(
      () => {
        sind.businessSales.applySaleInvoice(vault, {
          warehouseId: whMain,
          partyId: customer.id,
          priceTierId: 'retail',
          paymentMethod: 'credit',
          lines: [{ itemId, qty: 2, unitPrice: 1500 }], // 3000 > 2000
        })
      },
      /CREDIT_LIMIT_EXCEEDED/,
    )
    assert.equal(sind.businessInv.getItemTotalQty(vault, itemId, whMain), 10)
    assert.equal(vault.invoices.length, 0)

    // With explicit allowCreditOverride: true, it succeeds
    sind.businessSales.applySaleInvoice(vault, {
      warehouseId: whMain,
      partyId: customer.id,
      priceTierId: 'retail',
      paymentMethod: 'credit',
      allowCreditOverride: true,
      lines: [{ itemId, qty: 2, unitPrice: 1500 }],
    })
    assert.equal(sind.businessInv.getItemTotalQty(vault, itemId, whMain), 8)

    // Switching policy to 'block' blocks even with allowCreditOverride
    vault.settings.creditPolicy = 'block'
    assert.throws(() => {
      sind.businessSales.applySaleInvoice(vault, {
        warehouseId: whMain,
        partyId: customer.id,
        priceTierId: 'retail',
        paymentMethod: 'credit',
        allowCreditOverride: true,
        lines: [{ itemId, qty: 1, unitPrice: 1500 }],
      })
    })
    assert.equal(sind.businessInv.getItemTotalQty(vault, itemId, whMain), 8)
  })

  it('37. Records general income and expense vouchers updating live cashbox balance and summary', () => {
    const { vault } = makeTestBusinessVault()
    const cbId = vault.cashboxes[0].id
    vault.cashboxes[0].openingBalances = { YER: 5000 }

    const inc = sind.businessVouchers.applyGeneralVoucher(vault, {
      kind: 'income',
      cashboxId: cbId,
      amount: 2500,
      category: 'عمولات',
      date: '2026-09-01',
    })
    const exp = sind.businessVouchers.applyGeneralVoucher(vault, {
      kind: 'expense',
      cashboxId: cbId,
      amount: 1200,
      category: 'كهرباء ومياه',
      date: '2026-09-02',
    })
    assert.equal(inc.reference, 'INC-0001')
    assert.equal(exp.reference, 'EXP-0001')
    assert.equal(sind.businessSales.getCashboxLiveBalance(vault, cbId, 'YER'), 6300)

    const summary = sind.businessVouchers.getCashMovementSummary(vault)
    assert.equal(summary.totalIn, 2500)
    assert.equal(summary.totalOut, 1200)
    assert.equal(summary.netFlow, 1300)
  })

  it('38. Executes atomic inter-cashbox transfer preserving combined balance and excluding it from net business flow', () => {
    const { vault } = makeTestBusinessVault()
    const cbA = vault.cashboxes[0].id
    vault.cashboxes[0].openingBalances = { YER: 10000 }
    const cbB = 'safe-2'
    vault.cashboxes.push({
      id: cbB,
      name: 'الخزينة الرئيسية',
      type: 'safe',
      currency: 'YER',
      currencies: ['YER'],
      openingBalances: { YER: 2000 },
      isDefault: false,
      archived: false,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    })

    // Reject transfer to same cashbox
    assert.throws(() => {
      sind.businessVouchers.applyCashboxTransfer(vault, {
        fromCashboxId: cbA,
        toCashboxId: cbA,
        amount: 500,
      })
    })

    const tr = sind.businessVouchers.applyCashboxTransfer(vault, {
      fromCashboxId: cbA,
      toCashboxId: cbB,
      amount: 3500,
      date: '2026-09-03',
    })
    assert.equal(tr.reference, 'TRF-0001')
    assert.equal(sind.businessSales.getCashboxLiveBalance(vault, cbA, 'YER'), 6500)
    assert.equal(sind.businessSales.getCashboxLiveBalance(vault, cbB, 'YER'), 5500)

    // Combined summary ignores internal transfer in totalIn/totalOut
    const allSummary = sind.businessVouchers.getCashMovementSummary(vault)
    assert.equal(allSummary.totalIn, 0)
    assert.equal(allSummary.totalOut, 0)
    assert.equal(allSummary.transfersCount, 1)
  })

  it('39. Syncs party-linked receipt and payment vouchers with both cashbox and party ledger', () => {
    const { vault } = makeTestBusinessVault()
    const cbId = vault.cashboxes[0].id
    vault.cashboxes[0].openingBalances = { YER: 5000 }
    const customer = sind.businessParties.upsertBusinessParty(vault, {
      name: 'عميل السندات',
      role: 'customer',
      openingBalance: 4000,
    })

    sind.businessVouchers.applyGeneralVoucher(vault, {
      kind: 'receipt',
      cashboxId: cbId,
      partyId: customer.id,
      amount: 1500,
      date: '2026-09-04',
    })
    assert.equal(sind.businessSales.getCashboxLiveBalance(vault, cbId, 'YER'), 6500)
    assert.equal(sind.businessParties.getPartyBalance(vault, customer.id).netBalance, 2500)

    sind.businessVouchers.applyGeneralVoucher(vault, {
      kind: 'payment',
      cashboxId: cbId,
      partyId: customer.id,
      amount: 500,
      date: '2026-09-05',
    })
    assert.equal(sind.businessSales.getCashboxLiveBalance(vault, cbId, 'YER'), 6000)
    assert.equal(sind.businessParties.getPartyBalance(vault, customer.id).netBalance, 3000)
  })

  it('40. Computes cashbox closing variance accurately and optionally posts reconciliation adjustment', () => {
    const { vault } = makeTestBusinessVault()
    const cbId = vault.cashboxes[0].id
    vault.cashboxes[0].openingBalances = { YER: 10000 }

    // Shortage without posting adjustment
    const c1 = sind.businessVouchers.applyCashboxClosing(vault, {
      cashboxId: cbId,
      countedAmount: 9600,
      postAdjustment: false,
      date: '2026-09-06',
    })
    assert.equal(c1.status, 'shortage')
    assert.equal(c1.variance, -400)
    assert.equal(c1.adjustmentPosted, false)
    assert.equal(sind.businessSales.getCashboxLiveBalance(vault, cbId, 'YER'), 10000)

    // Overage WITH posting adjustment aligns live book balance to counted amount
    const c2 = sind.businessVouchers.applyCashboxClosing(vault, {
      cashboxId: cbId,
      countedAmount: 10250,
      postAdjustment: true,
      date: '2026-09-07',
    })
    assert.equal(c2.status, 'overage')
    assert.equal(c2.variance, 250)
    assert.equal(c2.adjustmentPosted, true)
    assert.equal(sind.businessSales.getCashboxLiveBalance(vault, cbId, 'YER'), 10250)

    // Re-closing at 10250 is balanced
    const c3 = sind.businessVouchers.applyCashboxClosing(vault, {
      cashboxId: cbId,
      countedAmount: 10250,
      postAdjustment: true,
      date: '2026-09-07',
    })
    assert.equal(c3.status, 'balanced')
    assert.equal(c3.variance, 0)
  })

  it('41. Parses Personal offline Arabic voice commands with digits and spoken Arabic number words', () => {
    const p1 = sind.voiceParser.parseArabicVoiceEntry('صرفت ٥٠٠ ريال غداء', 'personal', 'YER')
    assert.equal(p1.intent, 'expense')
    assert.equal(p1.amount, 500)
    assert.equal(p1.category, 'طعام ومشروبات')
    assert.equal(p1.confidence, 'high')

    const p2 = sind.voiceParser.parseArabicVoiceEntry('استلمت راتب خمسة آلاف ريال سعودي', 'personal', 'YER')
    assert.equal(p2.intent, 'income')
    assert.equal(p2.amount, 5000)
    assert.equal(p2.currency, 'SAR')
    assert.equal(p2.category, 'رواتب وأجور')

    const p3 = sind.voiceParser.parseArabicVoiceEntry('لي دين عند محمد علي ألفين وخمسمائة', 'personal', 'YER')
    assert.equal(p3.intent, 'debt-receivable')
    assert.equal(p3.amount, 2500)
    assert.ok(p3.partyName.includes('محمد'))
  })

  it('42. Parses Business offline Arabic voice commands for receipts, payments, expenses, and sales', () => {
    const b1 = sind.voiceParser.parseArabicVoiceEntry('سند قبض من خالد 3000 ريال', 'business', 'YER')
    assert.equal(b1.intent, 'receipt')
    assert.equal(b1.amount, 3000)
    assert.ok(b1.partyName.includes('خالد'))
    assert.equal(b1.confidence, 'high')

    const b2 = sind.voiceParser.parseArabicVoiceEntry('سند صرف للمورد النور ألف وخمسمائة دولار', 'business', 'YER')
    assert.equal(b2.intent, 'payment')
    assert.equal(b2.amount, 1500)
    assert.equal(b2.currency, 'USD')
    assert.ok(b2.partyName.includes('النور'))

    const b3 = sind.voiceParser.parseArabicVoiceEntry('مصروف إيجار ألفين', 'business', 'YER')
    assert.equal(b3.intent, 'expense')
    assert.equal(b3.amount, 2000)
    assert.equal(b3.category, 'إيجار')
  })

  it('43. Searches across Business vault items, parties, invoices, vouchers, warehouses, and drafts with Arabic normalization', () => {
    const { vault, whMain, itemId } = makeTestBusinessVault()
    const cbId = vault.cashboxes[0].id
    sind.businessInv.applyStockMovement(vault, { type: 'opening', itemId, warehouseId: whMain, qty: 10, unitCost: 1000 })
    const customer = sind.businessParties.upsertBusinessParty(vault, { name: 'إبراهيم التاجر', role: 'customer' })
    sind.businessSales.applySaleInvoice(vault, {
      warehouseId: whMain,
      cashboxId: cbId,
      partyId: customer.id,
      priceTierId: 'retail',
      paymentMethod: 'cash',
      lines: [{ itemId, qty: 2, unitPrice: 1500 }],
    })

    const itemHits = sind.businessSearch.searchBusinessVault(vault, 'ارز', 'item')
    assert.equal(itemHits.length, 1)
    const partyHits = sind.businessSearch.searchBusinessVault(vault, 'ابراهيم', 'all')
    assert.ok(partyHits.some((h) => h.entity === 'party'))
    assert.ok(partyHits.some((h) => h.entity === 'invoice'))
  })

  it('44. Builds smart offline business alerts for stock, expiry, credit limits, drafts, and overdue backup', () => {
    const { vault, whMain, itemId } = makeTestBusinessVault()
    sind.businessInv.applyStockMovement(vault, {
      type: 'purchase_in',
      itemId,
      warehouseId: whMain,
      qty: 5,
      unitCost: 1000,
      batchNumber: 'EXP-1',
      expiryDate: '2026-06-15',
      date: '2026-06-01',
    })
    const customer = sind.businessParties.upsertBusinessParty(vault, {
      name: 'عميل متجاوز',
      role: 'customer',
      creditLimit: 1000,
      openingBalance: 1500,
    })
    assert.ok(customer.id)
    vault.drafts.push({
      id: 'draft-1',
      label: 'مسودة انتظار',
      warehouseId: whMain,
      cashboxId: vault.cashboxes[0].id,
      customerName: '',
      customerPhone: '',
      priceTierId: 'retail',
      paymentMethod: 'cash',
      discount: 0,
      note: '',
      lines: [],
      createdAt: '2026-06-10T00:00:00Z',
    })

    const alerts = sind.businessSearch.buildBusinessAlerts(vault, '2026-06-10')
    assert.ok(alerts.some((a) => a.category === 'stock'))
    assert.ok(alerts.some((a) => a.category === 'expiry'))
    assert.ok(alerts.some((a) => a.category === 'credit'))
    assert.ok(alerts.some((a) => a.category === 'drafts'))
    assert.ok(alerts.some((a) => a.category === 'backup'))
  })

  it('45. Computes Phase 7 P&L report accurately including sales returns, other income, and operating expenses', () => {
    const { vault, whMain, itemId } = makeTestBusinessVault()
    const cbId = vault.cashboxes[0].id
    vault.cashboxes[0].openingBalances = { YER: 5000 }
    sind.businessInv.applyStockMovement(vault, { type: 'opening', itemId, warehouseId: whMain, qty: 20, unitCost: 1000, date: '2026-10-01' })

    const sale = sind.businessSales.applySaleInvoice(vault, {
      warehouseId: whMain,
      cashboxId: cbId,
      priceTierId: 'retail',
      paymentMethod: 'cash',
      date: '2026-10-02',
      lines: [{ itemId, qty: 5, unitPrice: 1600 }],
    })
    sind.businessSales.applySaleReturn(vault, {
      originalInvoiceId: sale.id,
      cashboxId: cbId,
      date: '2026-10-03',
      items: [{ itemId, qty: 1 }],
    })
    sind.businessVouchers.applyGeneralVoucher(vault, {
      kind: 'income',
      cashboxId: cbId,
      amount: 300,
      date: '2026-10-04',
    })
    sind.businessVouchers.applyGeneralVoucher(vault, {
      kind: 'expense',
      cashboxId: cbId,
      amount: 900,
      date: '2026-10-05',
    })

    const pnl = sind.businessReports.getProfitAndLossReport(vault, '2026-10-01', '2026-10-31')
    assert.equal(pnl.grossSales, 8000)
    assert.equal(pnl.salesReturns, 1600)
    assert.equal(pnl.netSales, 6400)
    assert.equal(pnl.cogs, 4000)
    assert.equal(pnl.grossProfit, 2400)
    assert.equal(pnl.otherIncome, 300)
    assert.equal(pnl.operatingExpenses, 900)
    assert.equal(pnl.netProfit, 1800)
    assert.equal(pnl.salesCount, 1)
    assert.equal(pnl.returnsCount, 1)
  })

  it('46. Summarizes purchases, purchase returns, cash paid, and remaining credit accurately', () => {
    const { vault, whMain, itemId } = makeTestBusinessVault()
    const cbId = vault.cashboxes[0].id
    vault.cashboxes[0].openingBalances = { YER: 20000 }
    const supplier = sind.businessParties.upsertBusinessParty(vault, { name: 'مورد الخليج', role: 'supplier' })

    const pur = sind.businessParties.applyPurchaseInvoice(vault, {
      warehouseId: whMain,
      cashboxId: cbId,
      partyId: supplier.id,
      paymentMethod: 'mixed',
      paidAmount: 4000,
      date: '2026-11-01',
      lines: [{ itemId, qty: 10, unitCost: 1000 }],
    })
    sind.businessParties.applyPurchaseReturn(vault, {
      originalInvoiceId: pur.id,
      cashboxId: cbId,
      date: '2026-11-02',
      items: [{ itemId, qty: 2 }],
    })

    const summary = sind.businessReports.getPurchaseSummary(vault, '2026-11-01', '2026-11-30')
    assert.equal(summary.purchaseCount, 1)
    assert.equal(summary.returnCount, 1)
    assert.equal(summary.grossPurchases, 10000)
    assert.equal(summary.returnsTotal, 2000)
    assert.equal(summary.netPurchases, 8000)
    assert.equal(summary.paidCash, 2000)
    assert.equal(summary.creditRemaining, 6000)
  })

  it('47. Ranks top-selling items by net revenue after deducting sales returns', () => {
    const { vault, whMain, itemId } = makeTestBusinessVault()
    const cbId = vault.cashboxes[0].id
    const teaItem = {
      id: 'item-tea',
      code: 'ITM-0002',
      barcode: '6280000222',
      name: 'شاي أخضر فاخر',
      categoryId: '',
      unitId: '',
      description: '',
      defaultCost: 500,
      prices: { retail: 1000, semi_wholesale: 900, wholesale: 800 },
      reorderPoint: 5,
      trackExpiry: false,
      hasVariants: false,
      variants: [],
      archived: false,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    }
    vault.items.push(teaItem)
    sind.businessInv.applyStockMovement(vault, { type: 'opening', itemId, warehouseId: whMain, qty: 10, unitCost: 1000, date: '2026-12-01' })
    sind.businessInv.applyStockMovement(vault, { type: 'opening', itemId: teaItem.id, warehouseId: whMain, qty: 20, unitCost: 500, date: '2026-12-01' })

    const s1 = sind.businessSales.applySaleInvoice(vault, {
      warehouseId: whMain,
      cashboxId: cbId,
      priceTierId: 'retail',
      paymentMethod: 'cash',
      date: '2026-12-02',
      lines: [
        { itemId, qty: 4, unitPrice: 1500 },
        { itemId: teaItem.id, qty: 10, unitPrice: 1000 },
      ],
    })
    sind.businessSales.applySaleReturn(vault, {
      originalInvoiceId: s1.id,
      cashboxId: cbId,
      date: '2026-12-03',
      items: [{ itemId: teaItem.id, qty: 2 }],
    })

    const top = sind.businessReports.getTopSellingItems(vault, '2026-12-01', '2026-12-31', 5)
    assert.equal(top.length, 2)
    assert.equal(top[0].itemId, teaItem.id)
    assert.equal(top[0].qtySold, 8)
    assert.equal(top[0].revenue, 8000)
    assert.equal(top[0].profit, 4000)
    assert.equal(top[1].itemId, itemId)
    assert.equal(top[1].qtySold, 4)
    assert.equal(top[1].revenue, 6000)
    assert.equal(top[1].profit, 2000)
  })

  it('48. Business AI answers today sales and month profit queries using live vault figures', () => {
    const { vault, whMain, itemId } = makeTestBusinessVault()
    const cbId = vault.cashboxes[0].id
    const now = new Date('2026-12-27T10:00:00Z')
    sind.businessInv.applyStockMovement(vault, { type: 'opening', itemId, warehouseId: whMain, qty: 20, unitCost: 1000, date: '2026-12-01' })
    sind.businessSales.applySaleInvoice(vault, {
      warehouseId: whMain,
      cashboxId: cbId,
      priceTierId: 'retail',
      paymentMethod: 'cash',
      date: '2026-12-27',
      lines: [{ itemId, qty: 4, unitPrice: 1500 }],
    })
    sind.businessVouchers.applyGeneralVoucher(vault, {
      kind: 'expense',
      cashboxId: cbId,
      amount: 500,
      date: '2026-12-27',
    })

    const salesReply = sind.businessAi.runOfflineBusinessAi(vault, 'طلع لي مبيعات اليوم', now)
    assert.equal(salesReply.intent, 'today_sales')
    assert.equal(salesReply.navigateTo, 'sales')
    assert.ok(salesReply.summary.includes('6,000'))
    assert.ok(salesReply.summary.includes('1 فاتورة'))

    const profitReply = sind.businessAi.runOfflineBusinessAi(vault, 'كم أرباح هذا الشهر؟', now)
    assert.equal(profitReply.intent, 'month_profit')
    assert.equal(profitReply.navigateTo, 'reports')
    // Revenue 6000 - COGS 4000 - Expense 500 = 1500
    assert.ok(profitReply.summary.includes('1,500'))
  })

  it('49. Business AI checks low/out-of-stock inventory and summarizes receivables/payables', () => {
    const { vault, whMain, itemId } = makeTestBusinessVault()
    const cbId = vault.cashboxes[0].id
    vault.cashboxes[0].openingBalances = { YER: 50000 }
    vault.items[0].reorderPoint = 5
    sind.businessInv.applyStockMovement(vault, { type: 'opening', itemId, warehouseId: whMain, qty: 3, unitCost: 1000, date: '2026-12-01' })

    const customer = sind.businessParties.upsertBusinessParty(vault, { name: 'سالم العميل', role: 'customer' })
    const supplier = sind.businessParties.upsertBusinessParty(vault, { name: 'شركة النور', role: 'supplier' })
    sind.businessSales.applySaleInvoice(vault, {
      warehouseId: whMain,
      cashboxId: cbId,
      partyId: customer.id,
      priceTierId: 'retail',
      paymentMethod: 'credit',
      date: '2026-12-20',
      lines: [{ itemId, qty: 2, unitPrice: 2000 }],
    })
    sind.businessParties.applyPurchaseInvoice(vault, {
      warehouseId: whMain,
      cashboxId: cbId,
      partyId: supplier.id,
      paymentMethod: 'credit',
      date: '2026-12-21',
      lines: [{ itemId, qty: 1, unitCost: 1200 }],
    })

    const invReply = sind.businessAi.runOfflineBusinessAi(vault, 'اجرد المخزون')
    assert.equal(invReply.intent, 'inventory_check')
    assert.equal(invReply.navigateTo, 'inventory')
    assert.ok(invReply.rows.length >= 1)

    const debtReply = sind.businessAi.runOfflineBusinessAi(vault, 'اعرض الديون')
    assert.equal(debtReply.intent, 'debts_summary')
    assert.equal(debtReply.navigateTo, 'parties')
    assert.ok(debtReply.summary.includes('4,000'))
    assert.ok(debtReply.summary.includes('1,200'))
  })

  it('50. Business AI matches Arabic-normalized party statements and falls back to vault search', () => {
    const { vault, whMain, itemId } = makeTestBusinessVault()
    const cbId = vault.cashboxes[0].id
    sind.businessInv.applyStockMovement(vault, { type: 'opening', itemId, warehouseId: whMain, qty: 10, unitCost: 1000, date: '2026-12-01' })
    const party = sind.businessParties.upsertBusinessParty(vault, { name: 'أحمد العلي', role: 'customer' })
    sind.businessSales.applySaleInvoice(vault, {
      warehouseId: whMain,
      cashboxId: cbId,
      partyId: party.id,
      priceTierId: 'retail',
      paymentMethod: 'credit',
      date: '2026-12-22',
      lines: [{ itemId, qty: 2, unitPrice: 1500 }],
    })

    // Query without hamza ('احمد') matches 'أحمد العلي'
    const stmtReply = sind.businessAi.runOfflineBusinessAi(vault, 'كشف حساب احمد العلي')
    assert.equal(stmtReply.intent, 'party_statement')
    assert.equal(stmtReply.navigateTo, 'parties')
    assert.ok(stmtReply.summary.includes('3,000'))

    const itemName = vault.items[0].name
    const searchReply = sind.businessAi.runOfflineBusinessAi(vault, `ابحث عن ${itemName}`)
    assert.equal(searchReply.intent, 'search_results')
    assert.ok(searchReply.rows.length >= 1)
    assert.equal(searchReply.navigateTo, 'search')
  })
})

