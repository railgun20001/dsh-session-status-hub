/**
 * 状态栏 / 任务栏纯逻辑单测。
 *
 * 运行：node --test test/hub-model-test.mjs
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
  aggregateTaskbarState,
  currentSessionIdOf,
  DEFAULT_RECENT_ROWS,
  deriveHubRows,
  deriveRecentRows,
  failureKindOf,
  hasDraftContent,
  hasLocalUnread,
  hasRunningJobs,
  isArchivedSession,
  isUnackedFailure,
  MAX_RECENT_ROWS,
  MIN_RECENT_ROWS,
  normalizeAckErrors,
  normalizeLocalUnread,
  normalizeRecentRows,
  projectionOf,
  runningJobEntryOf,
  runningSubagentCountOf,
  STATE_ORDER,
  subagentCatalogOf,
} from '../src/hub-model.js'

/**
 * 造一个会话行。
 * @param {string} id 会话 id。
 * @param {object} [patch] 覆盖字段。
 * @returns {object} 会话行。
 */
function row(id, patch = {}) {
  return { id, displayTitle: `会话 ${id}`, running: false, blank: false, updatedAt: 1, ...patch }
}

/**
 * 造一个回合结局投影。
 * @param {number} seq 事件序号。
 * @param {string} outcome 结局。
 * @returns {object} 投影值。
 */
function outcome(seq, outcomeKind) {
  return { outcome: outcomeKind, turn: seq, seq, time: 1_700_000_000_000, code: null, message: null }
}

/**
 * 造一个会话列表快照。
 * @param {object[]} rows 会话行。
 * @param {object} [projections] 每个会话的投影值。
 * @returns {object} 列表快照。
 */
function listOf(rows, projections = {}) {
  return {
    byId: Object.fromEntries(rows.map((item) => [item.id, item])),
    projectionsBySession: Object.fromEntries(Object.entries(projections).map(([id, value]) => [id, { values: { hubTurnOutcome: value } }])),
  }
}

test('四类状态都能推导出来', () => {
  const list = listOf([
    row('answer'),
    row('error'),
    row('running', { running: true }),
    row('unread'),
  ], {
    answer: outcome(3, 'completed'),
    error: outcome(4, 'error'),
    running: outcome(5, 'completed'),
    unread: outcome(6, 'completed'),
  })
  const statuses = new Map([
    ['answer', { pendingInteraction: { kind: 'question' } }],
    ['unread', { completionUnread: true }],
  ])
  const rows = deriveHubRows({ list, statuses })
  // 四类都能推导出来，且按颜色顺序（红 > 黄 > 绿 > 蓝）排列。
  assert.deepEqual(rows.map((item) => [item.id, item.state]), [
    ['error', 'error'],
    ['answer', 'answer'],
    ['unread', 'unread'],
    ['running', 'running'],
  ])
})

test('显示顺序：红（报错）> 黄（等待回答）> 绿（待查看）> 蓝（运行中）> 灰（未开始）> 青（后台任务）', () => {
  const list = listOf([
    row('running', { running: true, updatedAt: 400 }),
    row('unread', { updatedAt: 300 }),
    row('answer', { updatedAt: 200 }),
    row('error', { updatedAt: 100 }),
  ], { error: outcome(2, 'interrupted') })
  const statuses = new Map([
    ['answer', { pendingInteraction: { kind: 'approval' } }],
    ['unread', { completionUnread: true }],
  ])
  // 颜色顺序优先于更新时间：更新的运行中/待查看仍排在旧报错之后。
  assert.deepEqual(deriveHubRows({ list, statuses }).map((item) => item.id), [
    'error', 'answer', 'unread', 'running',
  ])
  assert.deepEqual(STATE_ORDER, { error: 0, answer: 1, unread: 2, running: 3, draft: 4, jobs: 5 })
})

test('未发送草稿归为「未开始」，显示在所有状态之后（运行中之后）', () => {
  const list = listOf([
    row('draft', { updatedAt: 100 }),
    row('running', { running: true, updatedAt: 400 }),
    row('unread', { updatedAt: 300 }),
    row('answer', { updatedAt: 200 }),
    row('error', { updatedAt: 100 }),
  ], { error: outcome(2, 'error') })
  const statuses = new Map([
    ['answer', { pendingInteraction: { kind: 'question' } }],
    ['unread', { completionUnread: true }],
  ])
  const drafts = {
    draft: { chars: 4 },
    running: { chars: 1 },
    unread: { chars: 1 },
    answer: { chars: 1 },
    error: { chars: 1 },
  }
  // 草稿不能盖住等待回答 / 报错 / 待查看 / 运行中；只有本身没有更高优先状态的
  // 那个会话落到「未开始」。
  assert.deepEqual(deriveHubRows({ list, statuses, drafts }).map((item) => [item.id, item.state]), [
    ['error', 'error'],
    ['answer', 'answer'],
    ['unread', 'unread'],
    ['running', 'running'],
    ['draft', 'draft'],
  ])
})

test('hasDraftContent 兼容扫描结果、字符串、Set / Map 与坏值', () => {
  assert.equal(hasDraftContent({ s1: { chars: 2 } }, 's1'), true)
  assert.equal(hasDraftContent({ s1: { chars: 0 } }, 's1'), false)
  assert.equal(hasDraftContent({ s1: ' hi ' }, 's1'), true)
  assert.equal(hasDraftContent({ s1: '   ' }, 's1'), false)
  assert.equal(hasDraftContent({ s1: true }, 's1'), true)
  assert.equal(hasDraftContent({ s1: null }, 's1'), false)
  assert.equal(hasDraftContent(new Set(['s1']), 's1'), true)
  assert.equal(hasDraftContent(new Map([['s1', { chars: 1 }]]), 's1'), true)
  assert.equal(hasDraftContent(undefined, 's1'), false)
  assert.equal(hasDraftContent(null, 's1'), false)
})

test('同一状态内按更新时间倒序，时间相同用 id 兜底', () => {
  const list = listOf([
    row('old', { running: true, updatedAt: 10 }),
    row('new', { running: true, updatedAt: 20 }),
    row('same-a', { running: true, updatedAt: 5 }),
    row('same-b', { running: true, updatedAt: 5 }),
  ])
  assert.deepEqual(deriveHubRows({ list, statuses: new Map() }).map((item) => item.id), [
    'new', 'old', 'same-a', 'same-b',
  ])
})

test('空白新会话有草稿时显示为未开始，没有草稿时与子代理会话都不进状态栏', () => {
  const list = listOf([
    row('blank', { blank: true }),
    row('sub', { origin: 'subagent', running: true }),
    row('normal', { running: true }),
  ])
  assert.deepEqual(deriveHubRows({ list, statuses: new Map() }).map((item) => item.id), ['normal'])
  // 空白「新会话」一旦输入框里有非空草稿，就是一个真实的「未开始」会话；
  // 子代理会话即使有草稿也不进状态栏。
  const withDrafts = deriveHubRows({
    list,
    statuses: new Map(),
    drafts: { blank: { chars: 1 }, sub: { chars: 1 } },
    blankTitle: 'New Session',
  })
  assert.deepEqual(withDrafts.map((item) => [item.id, item.state]), [
    ['normal', 'running'],
    ['blank', 'draft'],
  ])
  assert.equal(withDrafts.find((item) => item.id === 'blank').title, 'New Session')
  assert.deepEqual(
    deriveHubRows({ list, statuses: new Map(), includeSubagents: true }).map((item) => item.id).sort(),
    ['normal', 'sub'],
  )
})

test('已确认的报错不再显示，新 seq 会重新出现', () => {
  const list = listOf([row('s1')], { s1: outcome(7, 'error') })
  assert.equal(deriveHubRows({ list, statuses: new Map() }).length, 1)
  assert.equal(deriveHubRows({ list, statuses: new Map(), ackErrors: { s1: 7 } }).length, 0)
  assert.equal(deriveHubRows({ list, statuses: new Map(), ackErrors: { s1: 6 } }).length, 1)
  assert.equal(isUnackedFailure(outcome(7, 'completed'), 0), false)
  assert.equal(isUnackedFailure(outcome(7, 'interrupted'), 6), true)
})

test('任务栏聚合遵守红 > 黄 > 绿 > 无，且运行中不点灯', () => {
  assert.equal(aggregateTaskbarState([]), 'none')
  assert.equal(aggregateTaskbarState([{ state: 'unread' }]), 'green')
  // 运行中是常态：任务栏不点灯，避免常亮绿灯盖掉红/黄提示。
  assert.equal(aggregateTaskbarState([{ state: 'running' }]), 'none')
  // 未发送草稿也不需要点灯：它不要求你立刻处理，任务栏留给红 / 黄 / 绿。
  assert.equal(aggregateTaskbarState([{ state: 'draft' }]), 'none')
  assert.equal(aggregateTaskbarState([{ state: 'draft' }, { state: 'running' }]), 'none')
  assert.equal(aggregateTaskbarState([{ state: 'running' }, { state: 'unread' }]), 'green')
  assert.equal(aggregateTaskbarState([{ state: 'running' }, { state: 'answer' }]), 'yellow')
  assert.equal(aggregateTaskbarState([{ state: 'answer' }, { state: 'error' }]), 'red')
  assert.equal(aggregateTaskbarState([{ state: 'error' }, { state: 'unread' }]), 'red')
  assert.equal(aggregateTaskbarState([{ state: 'running' }, { state: 'answer' }, { state: 'error' }]), 'red')
})

test('失败类别：区分 error 与 interrupted，并按确认位过滤', () => {
  assert.equal(failureKindOf(outcome(3, 'error'), -1), 'error')
  assert.equal(failureKindOf(outcome(3, 'interrupted'), -1), 'interrupted')
  assert.equal(failureKindOf(outcome(3, 'completed'), -1), null)
  assert.equal(failureKindOf(outcome(3, 'error'), 3), null)
  assert.equal(failureKindOf(null, -1), null)
  assert.equal(failureKindOf(undefined, -1), null)
})

test('投影优先从 projectionsBySession 读，兼容单行 projectionValues', () => {
  const list = listOf([row('s1')], { s1: outcome(3, 'error') })
  assert.equal(projectionOf(list, 's1').seq, 3)
  const fallback = { byId: { s2: row('s2', { projectionValues: { hubTurnOutcome: outcome(4, 'interrupted') } }) } }
  assert.equal(projectionOf(fallback, 's2').outcome, 'interrupted')
  assert.equal(projectionOf(list, 'missing'), undefined)
})

test('当前会话由 retainedBy.mainView 判定', () => {
  const list = listOf([
    row('a'),
    row('b', { retainedBy: { mainView: 1 } }),
  ])
  assert.equal(currentSessionIdOf(list), 'b')
  assert.equal(currentSessionIdOf({ byId: {} }), undefined)
})

test('确认表归一化只保留合法整数', () => {
  assert.deepEqual(normalizeAckErrors({ a: 3, b: -1, c: 'x', d: 1.5 }), { a: 3 })
  assert.deepEqual(normalizeAckErrors(null), {})
  assert.deepEqual(normalizeAckErrors([1, 2]), {})
})

test('当前会话在后台完成时，靠 localUnread 补出「待查看」（官方 completionUnread 永不置位）', () => {
  // 主视图会话（retainedBy.mainView = 1）：官方 completionUnread 一定不是 true。
  const list = listOf([row('s1', { retainedBy: { mainView: 1 } })], { s1: outcome(9, 'completed') })
  const statuses = new Map([['s1', { completionUnread: false, running: false }]])

  assert.deepEqual(deriveHubRows({ list, statuses }), [], '没有补记时不会凭空出现绿点')
  const rows = deriveHubRows({ list, statuses, localUnread: { s1: 9 } })
  assert.deepEqual(rows.map((item) => [item.id, item.state]), [['s1', 'unread']])
  // 聚合到任务栏就是绿灯（没有红/黄时）。
  assert.equal(aggregateTaskbarState(rows), 'green')

  // 再次运行（running）时「运行中」优先于补记的待查看：一个会话只归一类。
  assert.deepEqual(
    deriveHubRows({ list, statuses: new Map([['s1', { running: true }]]), localUnread: { s1: 9 } })
      .map((item) => item.state),
    ['running'],
  )
  // 等待回答 / 报错的优先级同样高于待查看。
  assert.deepEqual(
    deriveHubRows({
      list: listOf([row('s1')], { s1: outcome(9, 'error') }),
      statuses: new Map([['s1', { pendingInteraction: { kind: 'question' } }]]),
      localUnread: { s1: 9 },
    }).map((item) => item.state),
    ['answer'],
  )
})

test('localUnread 记账的三种形状都按 id 命中，坏数据被丢弃', () => {
  assert.equal(hasLocalUnread({ s1: 3 }, 's1'), true)
  assert.equal(hasLocalUnread({ s1: 3 }, 's2'), false)
  assert.equal(hasLocalUnread(new Set(['s1']), 's1'), true)
  assert.equal(hasLocalUnread(new Map([['s1', 3]]), 's1'), true)
  assert.equal(hasLocalUnread(undefined, 's1'), false)
  assert.equal(hasLocalUnread(null, 's1'), false)
  assert.equal(hasLocalUnread({ s1: null }, 's1'), false)

  assert.deepEqual(normalizeLocalUnread({ a: 3, b: -1, c: 'x', d: 1.5, '': 2 }), { a: 3 })
  assert.deepEqual(normalizeLocalUnread(null), {})
  assert.deepEqual(normalizeLocalUnread([1, 2]), {})
})

test('最近会话：按更新时间倒序、排除状态组里已有的会话、默认最多 10 个', () => {
  // 8 个会话：s1 在状态组里（运行中），s2..s8 空闲，更新时间递减。
  // s9..s13 再加 5 个，凑够 12 个空闲会话，才能看出「默认 10 条」的截断。
  const idleIds = ['s2', 's3', 's4', 's5', 's6', 's7', 's8', 's9', 's10', 's11', 's12', 's13']
  const list = listOf([
    row('s1', { running: true, updatedAt: 2000 }),
    ...idleIds.map((id, index) => row(id, { updatedAt: 1000 - index * 10 })),
  ])
  const statusRows = deriveHubRows({ list, statuses: new Map() })
  assert.deepEqual(statusRows.map((item) => item.id), ['s1'], '前提：s1 在状态组里')

  const recent = deriveRecentRows({ list, statusRows })
  // 状态组已经显示的 s1 不再重复出现；剩下按更新时间倒序，默认只取 10 条。
  assert.equal(DEFAULT_RECENT_ROWS, 10)
  assert.deepEqual(recent.map((item) => item.id), idleIds.slice(0, 10))
  assert.equal(recent[0].title, '会话 s2')
  assert.equal(recent[0].updatedAt, 1000)
  // limit 可调；<= 0 表示不显示这一组。
  assert.deepEqual(deriveRecentRows({ list, statusRows, limit: 2 }).map((item) => item.id), ['s2', 's3'])
  assert.deepEqual(deriveRecentRows({ list, statusRows, limit: 0 }), [])
  // 上限夹紧：传再大的数也只取 MAX_RECENT_ROWS 条（配置被手改成 999 也不会渲染上百个 chip）。
  assert.equal(MAX_RECENT_ROWS, 20)
  assert.equal(deriveRecentRows({ list, statusRows, limit: 999 }).length, idleIds.length, '12 条都能放下')
  assert.deepEqual(deriveRecentRows({ list, statusRows, limit: 12 }).map((item) => item.id), idleIds)
})

test('最近会话条数设置：坏值落到默认值，越界值夹到范围内', () => {
  // 24 个会话：多于上限 20，才能看出「999 被夹到上限」而不是「列表本来就这么长」。
  const list = listOf(Array.from({ length: 24 }, (_, index) => row(`r${index}`, { updatedAt: 500 - index })))
  // 缺键 / 非数值 → 默认值（老配置没有这个键时必须还能正常渲染）。
  assert.equal(normalizeRecentRows(undefined), DEFAULT_RECENT_ROWS)
  assert.equal(normalizeRecentRows(null), DEFAULT_RECENT_ROWS)
  assert.equal(normalizeRecentRows('15'), DEFAULT_RECENT_ROWS)
  assert.equal(normalizeRecentRows(Number.NaN), DEFAULT_RECENT_ROWS)
  assert.equal(normalizeRecentRows(Number.POSITIVE_INFINITY), DEFAULT_RECENT_ROWS)
  // 小数向下取整；0 / 负数夹到下限 1（隐藏整组是 showRecentSessions 的事，不是条数的事）。
  assert.equal(MIN_RECENT_ROWS, 1)
  assert.equal(normalizeRecentRows(7.9), 7)
  assert.equal(normalizeRecentRows(0), MIN_RECENT_ROWS)
  assert.equal(normalizeRecentRows(-3), MIN_RECENT_ROWS)
  // 超过上限夹到上限。
  assert.equal(normalizeRecentRows(999), MAX_RECENT_ROWS)
  // 归一化后的值可以直接喂给 deriveRecentRows。
  assert.equal(deriveRecentRows({ list, limit: normalizeRecentRows(6) }).length, 6)
  assert.equal(deriveRecentRows({ list, limit: normalizeRecentRows(999) }).length, MAX_RECENT_ROWS)
})

test('最近会话：跳过空白占位行与子代理会话，坏输入返回空列表', () => {
  const list = listOf([
    row('blank', { blank: true, updatedAt: 900 }),
    row('sub', { origin: 'subagent', updatedAt: 800 }),
    row('normal', { updatedAt: 100 }),
  ])
  assert.deepEqual(deriveRecentRows({ list }).map((item) => item.id), ['normal'])
  // 显式打开 includeSubagents 时才带子代理会话；空白占位行永远不来（没有内容）。
  assert.deepEqual(
    deriveRecentRows({ list, includeSubagents: true }).map((item) => item.id),
    ['sub', 'normal'],
  )
  // 时间是坏值时按 0 处理，仍然排得出来（不会因为脏数据整组消失）。
  assert.deepEqual(
    deriveRecentRows({ list: listOf([row('x', { updatedAt: 'bad' })]) }).map((item) => item.id),
    ['x'],
  )
  assert.deepEqual(deriveRecentRows({ list: null }), [])
  assert.deepEqual(deriveRecentRows({ list: { byId: null } }), [])
  // statusRows 形状不对时退化成「不排除任何会话」，而不是抛错。
  assert.deepEqual(
    deriveRecentRows({ list: listOf([row('a')]), statusRows: undefined }).map((item) => item.id),
    ['a'],
  )
})

test('最近会话：状态组全空（全部空闲）时也照常推导，用来回到刚才那个会话', () => {
  const list = listOf([row('idle-new', { updatedAt: 20 }), row('idle-old', { updatedAt: 10 })])
  const statusRows = deriveHubRows({ list, statuses: new Map() })
  assert.deepEqual(statusRows, [], '全是空闲会话时状态组为空')
  assert.deepEqual(deriveRecentRows({ list, statusRows }).map((item) => item.id), ['idle-new', 'idle-old'])
})

test('已归档的会话两组都不显示（归档集合不在会话列表行里）', () => {
  const list = listOf([
    row('live', { running: true, updatedAt: 300 }),
    row('archived-error', { updatedAt: 200 }),
    row('archived-idle', { updatedAt: 100 }),
  ], { 'archived-error': outcome(4, 'error') })
  const statuses = new Map()
  const archivedIds = ['archived-error', 'archived-idle']

  // 没有归档集合时（旧接线 / 拿不到 useWorkspaces）行为不变。
  assert.deepEqual(deriveHubRows({ list, statuses }).map((item) => item.id).sort(), [
    'archived-error', 'live',
  ])
  assert.deepEqual(deriveRecentRows({ list }).map((item) => item.id), ['live', 'archived-error', 'archived-idle'])

  // 有归档集合时：报错的那条不再亮红，最近会话里也不再出现。
  assert.deepEqual(deriveHubRows({ list, statuses, archivedIds }).map((item) => item.id), ['live'])
  assert.deepEqual(deriveRecentRows({ list, archivedIds }).map((item) => item.id), ['live'])
})

test('isArchivedSession 兼容数组 / Set / Map / 普通对象与坏值', () => {
  assert.equal(isArchivedSession(['s1'], 's1'), true)
  assert.equal(isArchivedSession(['s1'], 's2'), false)
  assert.equal(isArchivedSession(new Set(['s1']), 's1'), true)
  assert.equal(isArchivedSession(new Map([['s1', 1]]), 's1'), true)
  assert.equal(isArchivedSession({ s1: true }, 's1'), true)
  assert.equal(isArchivedSession({ s1: false }, 's1'), false)
  assert.equal(isArchivedSession(null, 's1'), false)
  assert.equal(isArchivedSession(undefined, 's1'), false)
  assert.equal(isArchivedSession('s1', 's1'), false)
})

test('后台任务：回合结束后仍在跑的任务归为「jobs」，排在全部既有状态之后兜底', () => {
  const list = listOf([
    row('jobs-only'),
    row('draft', { updatedAt: 100 }),
    row('running', { running: true, updatedAt: 400 }),
    row('unread', { updatedAt: 300 }),
    row('answer', { updatedAt: 200 }),
    row('error', { updatedAt: 100 }),
    row('archived-jobs', { updatedAt: 500 }),
    row('sub-jobs', { origin: 'subagent', updatedAt: 600 }),
    row('blank-jobs', { blank: true, updatedAt: 700 }),
  ], { error: outcome(2, 'error') })
  const statuses = new Map([
    ['answer', { pendingInteraction: { kind: 'question' } }],
    ['unread', { completionUnread: true }],
  ])
  const jobs = {
    'jobs-only': { count: 2, label: 'npm run watch' },
    draft: { count: 1 },
    running: { count: 1 },
    unread: { count: 1 },
    answer: { count: 1 },
    error: { count: 1 },
    'archived-jobs': { count: 1 },
    'sub-jobs': { count: 1 },
    'blank-jobs': { count: 1 },
  }

  // 兜底判定：等待回答 / 报错 / 运行中 / 待查看 / 未开始全部优先，只有空闲且无草稿的
  // 会话才落到「后台任务」；归档的照常滤掉；子代理默认不进（除非显式打开）。
  const rows = deriveHubRows({ list, statuses, drafts: { draft: { chars: 1 } }, jobs, archivedIds: ['archived-jobs'] })
  assert.deepEqual(rows.map((item) => [item.id, item.state]), [
    ['error', 'error'],
    ['answer', 'answer'],
    ['unread', 'unread'],
    ['running', 'running'],
    ['draft', 'draft'],
    ['jobs-only', 'jobs'],
  ])

  // 计数与标签随行给出：>1 的任务数供 chip 显示 ×N，首个任务标签供悬停提示。
  const jobsRow = rows.find((item) => item.id === 'jobs-only')
  assert.equal(jobsRow.jobCount, 2)
  assert.equal(jobsRow.jobLabel, 'npm run watch')
  // 归到更高分组的会话同样保留任务元数据（悬停提示还可以带上它）。
  assert.equal(rows.find((item) => item.id === 'running').jobCount, 1)

  // 蓝色「运行中」的会话同时有后台任务时不会降级；显式打开 includeSubagents 时
  // 子代理的后台任务也允许显示。
  const withSubs = deriveHubRows({
    list, statuses, jobs, includeSubagents: true, archivedIds: ['archived-jobs'],
  })
  assert.equal(withSubs.some((item) => item.id === 'sub-jobs' && item.state === 'jobs'), true)
  // 空白「新会话」占位行即使有任务也不进（与草稿同一条规则：没有内容）。
  assert.equal(withSubs.some((item) => item.id === 'blank-jobs'), false)
})

test('hasRunningJobs / runningJobEntryOf 兼容多种形状与坏值', () => {
  // 实际形状：{ [id]: { count, label } }。
  assert.equal(hasRunningJobs({ s1: { count: 2, label: 'x' } }, 's1'), true)
  assert.equal(hasRunningJobs({ s1: { count: 0 } }, 's1'), false)
  assert.deepEqual(runningJobEntryOf({ s1: { count: 3, label: 'npm run dev' } }, 's1'), { count: 3, label: 'npm run dev' })
  assert.deepEqual(runningJobEntryOf({ s1: { count: -1 } }, 's1'), { count: 0, label: null })
  assert.deepEqual(runningJobEntryOf({ s1: { count: 2.7 } }, 's1'), { count: 2, label: null })
  // 便利形状：数字、字符串、Set / Map、true。
  assert.equal(hasRunningJobs({ s1: 2 }, 's1'), true)
  assert.equal(hasRunningJobs({ s1: 0 }, 's1'), false)
  assert.equal(hasRunningJobs({ s1: 'npm run dev' }, 's1'), true)
  assert.equal(hasRunningJobs({ s1: '  ' }, 's1'), false)
  assert.equal(hasRunningJobs(new Set(['s1']), 's1'), true)
  assert.equal(hasRunningJobs(new Map([['s1', 1]]), 's1'), true)
  // 坏值一律算「没有」：null / undefined / false / 非对象。
  assert.equal(hasRunningJobs(undefined, 's1'), false)
  assert.equal(hasRunningJobs(null, 's1'), false)
  assert.equal(hasRunningJobs({ s1: null }, 's1'), false)
  assert.equal(hasRunningJobs({ s1: false }, 's1'), false)
  assert.equal(hasRunningJobs({ s1: 3 }, 's2'), false)
})

test('任务栏聚合：后台任务与运行中、未开始一样不点灯', () => {
  assert.equal(aggregateTaskbarState([{ state: 'jobs' }]), 'none')
  assert.equal(aggregateTaskbarState([{ state: 'jobs' }, { state: 'unread' }]), 'green')
  assert.equal(aggregateTaskbarState([{ state: 'jobs' }, { state: 'answer' }]), 'yellow')
  assert.equal(aggregateTaskbarState([{ state: 'jobs' }, { state: 'error' }]), 'red')
})

/**
 * 造一个带子智能体目录的会话列表快照。
 *
 * 目录挂在父会话的 `projectionsBySession[parentId].values.subagentCatalog` 上（与
 * 会话列表 RPC 的实际形状一致，见 dsh-subagent 的 subagentCatalogEntries）：
 * 每个条目是 `{ id, createdAt, mode, label? }`，**没有** running 字段。
 * @param {object[]} rows 会话行。
 * @param {Record<string, object[]>} catalogByParent 父会话 id → 子会话目录。
 * @param {object} [projections] 每个会话的回合结局投影值。
 * @returns {object} 列表快照。
 */
function listWithCatalog(rows, catalogByParent, projections = {}) {
  const list = listOf(rows, projections)
  for (const [parentId, catalog] of Object.entries(catalogByParent)) {
    const existing = list.projectionsBySession[parentId] ?? { values: {} }
    list.projectionsBySession[parentId] = {
      ...existing,
      values: { ...existing.values, subagentCatalog: catalog },
    }
  }
  return list
}

test('父回合已结束、子智能体仍在跑：会话照样算「运行中」（否则状态栏里根本找不到它）', () => {
  // 参考对话 session-c4a7dfb0 的真实形状：父会话 turn/end（completed）先落地，
  // 子智能体在后台继续跑——父会话自己的 status.running 是 false。
  const child = { id: 'child-1', createdAt: 1, mode: 'continuable', label: '查 echarts 迁移' }
  const list = listWithCatalog(
    [row('parent', { updatedAt: 500 }), row('child-1', { origin: 'subagent', running: true })],
    { parent: [child] },
    { parent: outcome(9, 'completed') },
  )
  const statuses = new Map([
    ['parent', { running: false, completionUnread: false }],
    ['child-1', { running: true }],
  ])

  const rows = deriveHubRows({ list, statuses })
  // 只有父会话进状态栏（子会话本身仍按 origin 过滤掉），而且归到「运行中」。
  assert.deepEqual(rows.map((item) => [item.id, item.state]), [['parent', 'running']])
  assert.equal(rows[0].subagentCount, 1, 'chip 要能说出「几个子智能体在跑」')
  // 运行中不点亮任务栏：子智能体在跑同样是常态。
  assert.equal(aggregateTaskbarState(rows), 'none')
})

test('子智能体在跑时仍服从优先级：等待回答 / 报错排在运行中之前', () => {
  const catalog = [{ id: 'child-1', createdAt: 1, mode: 'continuable', label: '干活' }]
  const list = listWithCatalog(
    [row('answer'), row('parent')],
    { answer: catalog, parent: catalog },
    { answer: outcome(4, 'completed'), parent: outcome(5, 'error') },
  )
  const statuses = new Map([
    ['answer', { pendingInteraction: { kind: 'question' } }],
    ['child-1', { running: true }],
  ])
  const rows = deriveHubRows({ list, statuses })
  // 两条都没有被「子智能体在跑」抢成「运行中」：等待回答与报错各自优先。
  // 显示顺序仍是红 > 黄（报错排在等待回答之前），与子智能体无关。
  assert.deepEqual(rows.map((item) => [item.id, item.state]), [
    ['parent', 'error'],
    ['answer', 'answer'],
  ])
  // 归到更高分组的 chip 仍然带着子智能体数量（悬停提示还能用上）。
  assert.equal(rows.find((item) => item.id === 'parent').subagentCount, 1)
})

test('子智能体跑完后回落：不再算运行中，未读 / 空闲照旧', () => {
  const catalog = [{ id: 'child-1', createdAt: 1, mode: 'continuable', label: '干活' }]
  const list = listWithCatalog(
    [row('parent'), row('child-1', { origin: 'subagent' })],
    { parent: catalog },
    { parent: outcome(9, 'completed') },
  )
  // 子智能体刚跑完：状态快照明确说 false，列表行上的旧值不该把它翻回 true。
  const finished = new Map([
    ['child-1', { running: false }],
  ])
  assert.deepEqual(deriveHubRows({ list, statuses: finished }), [])
  assert.equal(
    deriveHubRows({ list: listWithCatalog([row('parent'), row('child-1', { origin: 'subagent', running: true })], { parent: catalog }), statuses: finished }).length,
    0,
    '状态快照优先于列表行：false 不会被行上的旧 true 覆盖',
  )
  // 有未读记账时回到「待查看」（绿）：跑完的东西仍然要求你看一眼。
  assert.deepEqual(
    deriveHubRows({ list, statuses: finished, localUnread: { parent: 9 } }).map((item) => [item.id, item.state]),
    [['parent', 'unread']],
  )
})

test('runningSubagentCountOf / subagentCatalogOf 兼容两种投影位置与坏数据', () => {
  const catalog = [
    { id: 'c1', createdAt: 1, mode: 'continuable', label: 'a' },
    { id: 'c2', createdAt: 2, mode: 'one-shot' },
    null,
    { id: '' },
    { mode: 'continuable' },
  ]
  const list = listWithCatalog([row('parent')], { parent: catalog })
  assert.equal(subagentCatalogOf(list, 'parent'), catalog)
  assert.equal(subagentCatalogOf(list, 'missing'), undefined)
  // 单行 projectionValues 的 fallback 形状也认。
  const fallback = { byId: { p2: row('p2', { projectionValues: { subagentCatalog: catalog } }) } }
  assert.deepEqual(subagentCatalogOf(fallback, 'p2'), catalog)

  const statusOf = (id) => (id === 'c1' ? { running: true } : { running: false })
  // 坏条目（null / 缺 id / 空 id）跳过，不抛错。
  assert.equal(runningSubagentCountOf(list, 'parent', statusOf), 1)
  // 没有状态查询函数时回落到会话列表行的 running。
  const withRows = listWithCatalog(
    [row('parent'), row('c2', { origin: 'subagent', running: true })],
    { parent: [{ id: 'c2', createdAt: 2, mode: 'one-shot' }] },
  )
  assert.equal(runningSubagentCountOf(withRows, 'parent'), 1)
  // 目录缺失 / 不是数组 / 状态表是坏值：一律 0，不抛错。
  assert.equal(runningSubagentCountOf(listOf([row('parent')]), 'parent'), 0)
  assert.equal(runningSubagentCountOf({ byId: { p: row('p', { projectionValues: { subagentCatalog: 'bad' } }) } }, 'p'), 0)
  assert.equal(runningSubagentCountOf(list, 'parent', () => undefined), 0)
  assert.equal(runningSubagentCountOf(null, 'parent'), 0)
})

test('子智能体数量随 includeSubagents 一起走：显式打开时子会话自己也进状态栏', () => {
  const catalog = [{ id: 'child-1', createdAt: 1, mode: 'continuable', label: '干活' }]
  const list = listWithCatalog(
    [row('parent'), row('child-1', { origin: 'subagent' })],
    { parent: catalog },
  )
  const statuses = new Map([['child-1', { running: true }]])
  const rows = deriveHubRows({ list, statuses, includeSubagents: true })
  // 父会话因为「子智能体在跑」进状态栏，子会话因为显式打开 includeSubagents 才进来。
  assert.deepEqual(rows.map((item) => item.id).sort(), ['child-1', 'parent'])
  assert.deepEqual(rows.map((item) => item.state), ['running', 'running'])
})
