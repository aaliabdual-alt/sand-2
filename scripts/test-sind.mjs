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
  const modules = ['types', 'crypto', 'calculations', 'integrity', 'search', 'offline-ai', 'invoice-pdf', 'batch']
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
})


