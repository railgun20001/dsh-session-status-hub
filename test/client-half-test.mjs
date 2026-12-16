/**
 * 客户端半的端到端测试（在 Node 里跑真实的 lib/client.js 产物）。
 *
 * 运行：node build/bundle.mjs && node --test test/client-half-test.mjs
 *
 * 做法：把浏览器环境用最小的桩搭起来——window.__ModuleLoader__、document、
 * localStorage、Notification——然后加载**真实产物** lib/client.js，拿到它注册的
 * 工厂并物化成 Cordis 插件，用假的会话服务驱动它。断言的是外部可见行为：
 *   1. 什么时候真的弹了通知（以及弹了几条）；
 *   2. 通知的标题/正文/选项；
 *   3. 点通知有没有跳回对应会话；
 *   4. 水位是否落盘、多标签页是否只弹一次；
 *   5. 卸载后是否彻底安静。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const BUNDLE = join(HERE, '..', 'lib', 'client.js')

/** 构造一次干净的浏览器环境与一份可驱动的插件实例。 */
async function createHarness(boot = {}) {
  const state = {
    notifications: [],
    openedSessions: [],
    focusCalls: 0,
    dispatched: [],
    fetches: [],
    storage: new Map(),
    listeners: new Map(),
    registration: null,
    /** 非空时让下一条通知模拟「系统侧拒绝」，派发 `failed` 事件。 */
    failWith: null,
    /** 侧栏行桩：每项形如 `{ dataset: { rowKey }, calls, scrollIntoView }`。 */
    rows: [],
  }

  class FakeNotification {
    static permission = 'granted'
    static requestPermission() {
      return Promise.resolve('granted')
    }
    constructor(title, options) {
      this.title = title
      this.options = options ?? {}
      this.closed = false
      this.listeners = new Map()
      state.notifications.push(this)
      // 真实 Chromium 是异步派发事件：构造返回后才回调，这里用微任务对齐，
      // 保证「构造后立刻挂回调」的写法在测试里也能收到。
      // `state.failWith` 非空时模拟系统侧拒绝（派发 `failed` 而不是 `show`）。
      queueMicrotask(() => {
        if (state.failWith) {
          this.dispatch('failed', { error: { message: state.failWith } })
          return
        }
        this.dispatch('show')
      })
    }
    /**
     * 订阅事件：与真实 Electron 通知对象一致（EventTarget 风格）。
     * @param {string} type 事件名。
     * @param {(event?: object) => void} handler 处理函数。
     */
    addEventListener(type, handler) {
      const list = this.listeners.get(type) ?? []
      list.push(handler)
      this.listeners.set(type, list)
    }
    /**
     * 派发事件：属性回调与订阅回调都要触发，模拟两种实现都会收到同一个事件。
     * @param {string} type 事件名。
     * @param {object} [event] 事件对象。
     */
    dispatch(type, event) {
      const handlers = [this[`on${type}`], ...(this.listeners.get(type) ?? [])]
      for (const handler of handlers) {
        try {
          handler?.(event)
        } catch {
          /* 桩不关心回调里的异常 */
        }
      }
    }
    close() {
      this.closed = true
    }
  }

  const win = {
    __ModuleLoader__: { load: (registration) => { state.registration = registration } },
    addEventListener: (type, fn) => {
      const list = state.listeners.get(type) ?? []
      list.push(fn)
      state.listeners.set(type, list)
    },
    removeEventListener: (type, fn) => {
      const list = state.listeners.get(type) ?? []
      state.listeners.set(type, list.filter((item) => item !== fn))
    },
    dispatchEvent: (event) => {
      state.dispatched.push(event)
      return true
    },
    focus: () => { state.focusCalls += 1 },
  }

  const docListeners = new Map()
  const doc = {
    visibilityState: 'visible',
    hasFocus: () => true,
    // 侧栏行查找走 `[data-row-key]` 粗筛；行桩由测试通过 state.rows 提供。
    querySelectorAll: (selector) => (selector === '[data-row-key]' ? state.rows : []),
    // 草稿监听会挂 input / compositionend / visibilitychange；测试里按需手动派发。
    addEventListener: (type, fn) => {
      const list = docListeners.get(type) ?? []
      list.push(fn)
      docListeners.set(type, list)
    },
    removeEventListener: (type, fn) => {
      const list = docListeners.get(type) ?? []
      docListeners.set(type, list.filter((item) => item !== fn))
    },
  }

  const localStorageStub = {
    getItem: (key) => (state.storage.has(key) ? state.storage.get(key) : null),
    setItem: (key, value) => { state.storage.set(key, String(value)) },
    removeItem: (key) => { state.storage.delete(key) },
    clear: () => { state.storage.clear() },
  }

  const previous = {
    window: globalThis.window,
    document: globalThis.document,
    Notification: globalThis.Notification,
    localStorage: globalThis.localStorage,
    fetch: globalThis.fetch,
    location: globalThis.location,
  }
  globalThis.window = win
  globalThis.document = doc
  globalThis.Notification = FakeNotification
  globalThis.localStorage = localStorageStub
  // `location` 只用来判定「是不是桌面外壳」（`dsh-app:` 协议）。任务栏状态点只在桌面端
  // 上报，所以需要它的用例必须显式打开 `desktop`；其余用例保持普通浏览器语义。
  globalThis.location = boot.desktop === true ? { protocol: 'dsh-app:' } : undefined
  // 宿主路由调用全部记下来：测试断言「点了通知有没有请求宿主半前置窗口」，
  // 以及「读不到投影值时会去 ping 宿主半」。
  globalThis.fetch = (url, options) => {
    state.fetches.push({ url, options })
    if (typeof boot.onFetch === 'function') return boot.onFetch(url, options, state)
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ host: 'dsh-session-status-hub', projectionKey: 'hubTurnOutcome' }) })
  }

  // 每个 harness 用不同的 URL 查询串，避免 ESM 模块缓存复用同一个 bundle 实例。
  const url = `${pathToFileURL(BUNDLE).href}?harness=${Math.random().toString(36).slice(2)}`
  readFileSync(BUNDLE, 'utf8') // 确保产物存在（缺失时给出清晰报错）
  await import(url)

  assert.ok(state.registration !== null, 'bundle 应当注册进 window.__ModuleLoader__')
  const exports = state.registration.factory(() => {
    throw new Error('本插件不请求外部模块')
  })
  assert.equal(typeof exports.apply, 'function')
  assert.ok(Array.isArray(exports.inject))

  // ---- 假的 DSH 客户端服务 ----
  const sessions = boot.sessions ?? []
  const projections = boot.projections ?? {}
  const statuses = boot.statuses ?? {}
  /**
   * 是否模拟「宿主半缺失」：真实的宿主半一旦注册，`values` 里就一定带
   * hubTurnOutcome 这个键（哪怕值是 null）；缺失即代表宿主半没加载。
   */
  const hostHalfMissing = boot.hostHalfMissing === true

  /** 造一个会话的投影块，形状与客户端投影存储一致。 */
  const projectionBlock = (id) => {
    if (hostHalfMissing) return { values: {} }
    return { values: { hubTurnOutcome: projections[id] ?? null } }
  }

  const listState = {
    ids: sessions.map((row) => row.id),
    byId: Object.fromEntries(sessions.map((row) => [row.id, row])),
    projectionsBySession: Object.fromEntries(sessions.map((row) => [row.id, projectionBlock(row.id)])),
    phase: 'ready',
  }

  const makeStore = (initial) => {
    let value = initial
    const subscribers = new Set()
    return {
      getSnapshot: () => value,
      subscribe: (fn) => {
        subscribers.add(fn)
        return () => { subscribers.delete(fn) }
      },
      /** 测试用：替换快照并通知订阅者。 */
      publish: (next) => {
        value = next
        for (const fn of [...subscribers]) fn()
      },
    }
  }

  const listStore = makeStore(listState)
  const statusStore = makeStore(new Map(Object.entries(statuses)))
  // 当前主视图的实时输入 hook：与真实 ui-session 一样，空白新会话没有 localStorage
  // 草稿键时也能从这里读到输入框内容。
  const liveCurrent = { sessionId: undefined, draft: '' }
  const currentStore = {
    getSnapshot: () => liveCurrent.sessionId === undefined ? {} : {
      key: liveCurrent.sessionId,
      hooks: { input: { getSnapshot: () => ({ draft: liveCurrent.draft }) } },
    },
  }
  const services = {
    sessions: { list: listStore },
    uiSession: { sessionStatus: statusStore, current: currentStore },
  }

  const effectDisposers = []
  const ctx = {
    get: (serviceName) => services[serviceName],
    effect: (callback, _label) => {
      const disposer = callback()
      effectDisposers.push(disposer)
    },
    logger: { info: () => {}, warn: () => {}, error: () => {} },
  }

  exports.apply(ctx)

  return {
    exports,
    state,
    ctx,
    listStore,
    statusStore,
    /** 当前列表快照（深拷贝，便于改行）。 */
    list: () => JSON.parse(JSON.stringify(listState)),
    /** 更新投影值并推送。 */
    setProjection: (id, value) => {
      listState.projectionsBySession[id] = { values: { hubTurnOutcome: value } }
      listStore.publish({ ...listState, projectionsBySession: { ...listState.projectionsBySession } })
    },
    setStatus: (id, status) => {
      const next = new Map(statusStore.getSnapshot())
      if (status === undefined) next.delete(id)
      else next.set(id, status)
      statusStore.publish(next)
    },
    /** 更新某个会话行并推送。 */
    setRow: (id, patch) => {
      listState.byId[id] = { ...listState.byId[id], ...patch }
      listStore.publish({ ...listState, byId: { ...listState.byId } })
    },
    /** 派发一个 document 事件（草稿输入监听用）。 */
    fireDocument: (type) => {
      for (const fn of docListeners.get(type) ?? []) fn({ type })
    },
    /** 模拟当前主视图输入框的实时草稿（uiSession.current → hooks.input）。 */
    setLiveDraft: (sessionId, draft) => {
      liveCurrent.sessionId = sessionId
      liveCurrent.draft = draft
    },
    /** 全部 effect 清理。 */
    dispose: () => {
      for (const disposer of effectDisposers.splice(0)) disposer()
    },
    /** 还原全局环境。 */
    restore: () => {
      globalThis.window = previous.window
      globalThis.document = previous.document
      globalThis.Notification = previous.Notification
      globalThis.localStorage = previous.localStorage
      globalThis.fetch = previous.fetch
      if (previous.location === undefined) {
        try {
          delete globalThis.location
        } catch {
          globalThis.location = undefined
        }
      } else {
        globalThis.location = previous.location
      }
    },
  }
}

/** 等待合并窗口过去，让插件完成一次观察。 */
const settle = () => new Promise((resolve) => setTimeout(resolve, 80))

/** 会话行。 */
function sessionRow(id, patch = {}) {
  return { id, displayTitle: `会话 ${id}`, title: `会话 ${id}`, running: false, updatedAt: 1_700_000_000_000, ...patch }
}

/** 回合结局投影。 */
function turnEnd(seq, outcome, extra = {}) {
  return { outcome, turn: seq, seq, time: Date.now() - 500, code: null, message: null, ...extra }
}

/** 造一个侧栏行元素桩，记录 scrollIntoView 的调用参数。 */
function rowElement(key) {
  return {
    dataset: { rowKey: key },
    calls: [],
    scrollIntoView(options) { this.calls.push(options) },
  }
}

/** 造一个带会话服务 + uiWorkspace 的 ctx.get 覆盖，供跳转类用例使用。 */
function workspaceCtx(harness, opened, workspaces) {
  return (serviceName) => {
    if (serviceName === 'uiWorkspace') {
      return {
        openSession: (id) => opened.push(id),
        ...(workspaces === undefined ? {} : { workspaces: { list: { getSnapshot: () => workspaces } } }),
      }
    }
    if (serviceName === 'sessions') return { list: harness.listStore }
    if (serviceName === 'uiSession') return { sessionStatus: harness.statusStore }
    return undefined
  }
}

test('bundle 声明了正确的注册 id 与服务依赖', async () => {
  const harness = await createHarness()
  try {
    assert.equal(harness.state.registration.id, JSON.parse(readFileSync(join(HERE, '..', 'package.json'), 'utf8')).name)
    // DSH 0.2.2-rc.2 起 sessionStatus 是独立的 uiSession.sessionStatus 服务；
    // 不声明它，Cordis 会拒绝属性读取，整个观察循环静默失效（通知 / 任务栏一起停）。
    assert.deepEqual(harness.exports.inject, ['sessions', 'uiSession', 'uiSession.sessionStatus'])
  } finally {
    harness.dispose()
    harness.restore()
  }
})

test('客户端清单声明了 useSessionStatus 所在的 session-status 包', () => {
  const pkg = JSON.parse(readFileSync(join(HERE, '..', 'package.json'), 'utf8'))
  assert.ok(pkg.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-session-status'))
})

test('客户端半内联的版本与 package.json 一致（版本漂移护栏）', async () => {
  const harness = await createHarness()
  try {
    await settle()
    const pkg = JSON.parse(readFileSync(join(HERE, '..', 'package.json'), 'utf8'))
    assert.equal(globalThis.__DSH_SESSION_HUB__.inspect().version, pkg.version)
  } finally {
    harness.dispose()
    harness.restore()
  }
})

test('输入框有未发送草稿时出现「未开始」，清空后消失', async () => {
  const harness = await createHarness({ sessions: [sessionRow('s1')] })
  try {
    await settle()
    assert.deepEqual(globalThis.__DSH_SESSION_HUB__.getRows(), [])

    // 模拟 ui-conversation 把草稿写进 localStorage。状态栏只需要知道「有没有」，
    // 诊断里也只暴露字符数——正文不进入插件状态。
    harness.state.storage.set(
      'dsh.conversation.s1',
      JSON.stringify({ draft: { text: '还没发出去', references: [] }, view: null, viewRequest: null }),
    )
    globalThis.__DSH_SESSION_HUB__.tick()
    await settle()

    const rows = globalThis.__DSH_SESSION_HUB__.getRows()
    assert.deepEqual(rows.map((item) => [item.id, item.state]), [['s1', 'draft']])
    assert.deepEqual(globalThis.__DSH_SESSION_HUB__.getDrafts(), { s1: { chars: 5 } })
    assert.equal(JSON.stringify(globalThis.__DSH_SESSION_HUB__.getDrafts()).includes('还没发出去'), false)

    harness.state.storage.delete('dsh.conversation.s1')
    globalThis.__DSH_SESSION_HUB__.tick()
    await settle()
    assert.deepEqual(globalThis.__DSH_SESSION_HUB__.getRows(), [])
  } finally {
    harness.dispose()
    harness.restore()
  }
})

test('空白新会话从实时 input hook 读取草稿，不依赖 localStorage 键', async () => {
  const harness = await createHarness({ sessions: [sessionRow('blank', { blank: true })] })
  try {
    await settle()
    assert.deepEqual(globalThis.__DSH_SESSION_HUB__.getRows(), [])

    // 空白「新会话」在发出第一条消息前不一定有 dsh.conversation.<id> 键；
    // uiSession.current 的 input hook 是实时来源。
    harness.setLiveDraft('blank', '新对话草稿')
    globalThis.__DSH_SESSION_HUB__.tick()
    await settle()

    const rows = globalThis.__DSH_SESSION_HUB__.getRows()
    assert.deepEqual(rows.map((item) => [item.id, item.state, item.title]), [['blank', 'draft', '新会话']])
    assert.deepEqual(globalThis.__DSH_SESSION_HUB__.getDrafts(), { blank: { chars: 5 } })

    // 清空实时草稿后立即撤掉，不等待持久化写回。
    harness.setLiveDraft('blank', '   ')
    globalThis.__DSH_SESSION_HUB__.tick()
    await settle()
    assert.deepEqual(globalThis.__DSH_SESSION_HUB__.getRows(), [])
  } finally {
    harness.dispose()
    harness.restore()
  }
})

test('打字事件会立即触发草稿扫描，不必等 2 秒轮询', async () => {
  const harness = await createHarness({ sessions: [sessionRow('s1')] })
  try {
    await settle()
    harness.state.storage.set('dsh.conversation.s1', JSON.stringify({ draft: '打字中' }))
    harness.fireDocument('input')
    // 输入事件合并窗口 200ms + 观察合并窗口 30ms，留足余量。
    await new Promise((resolve) => setTimeout(resolve, 300))
    assert.deepEqual(
      globalThis.__DSH_SESSION_HUB__.getRows().map((item) => [item.id, item.state]),
      [['s1', 'draft']],
    )
  } finally {
    harness.dispose()
    harness.restore()
  }
})

test('探活回报的宿主半版本与客户端半不一致时，会明确说出错位', async () => {
  const infos = []
  const originalInfo = console.info
  console.info = (...args) => { infos.push(args.join(' ')) }
  const harness = await createHarness({
    sessions: [sessionRow('s1')],
    hostHalfMissing: true,
    onFetch: () => Promise.resolve({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ host: 'dsh-session-status-hub', version: '9.9.9', projectionKey: 'hubTurnOutcome' }),
    }),
  })
  try {
    await settle()
    assert.equal(globalThis.__DSH_SESSION_HUB__.inspect().hostHalf, 'present')
    assert.equal(infos.length, 1)
    assert.match(infos[0], /版本不一致：宿主半 v9\.9\.9/)
  } finally {
    console.info = originalInfo
    harness.dispose()
    harness.restore()
  }
})

test('启动时已有历史结局不弹通知', async () => {
  const harness = await createHarness({
    sessions: [sessionRow('s1')],
    projections: { s1: turnEnd(10, 'completed') },
  })
  try {
    await settle()
    assert.equal(harness.state.notifications.length, 0)
  } finally {
    harness.dispose()
    harness.restore()
  }
})

test('新一轮完成弹「任务完成」，点通知跳回会话并把窗口到前台', async () => {
  const harness = await createHarness({
    sessions: [sessionRow('s1')],
    projections: { s1: turnEnd(10, 'completed') },
  })
  try {
    await settle()
    harness.setProjection('s1', turnEnd(12, 'completed'))
    await settle()

    assert.equal(harness.state.notifications.length, 1)
    const toast = harness.state.notifications[0]
    assert.equal(toast.title, '🟢 DSH · 任务完成')
    assert.equal(toast.options.body, '会话 s1')
    // tag 只放身份哈希：长 tag（几十个字符）会被 Chromium 静默丢弃整条通知，
    // 所以 tag 必须短且只含字母数字（详见 src/client-main.js 的 shortToastTag）。
    assert.match(toast.options.tag, /^dsh[0-9a-f]{12}$/)
    assert.ok(toast.options.tag.length <= 16, 'tag 不能超过实测安全长度 16 字符')
    assert.equal('requireInteraction' in toast.options, false)
    assert.equal('actions' in toast.options, false)
    assert.equal(toast.options.silent, false)
    // 每条事件一个唯一 tag，且刻意不传 renotify：本机实测「同 tag 替换」那条平台
    // 路径会把通知整条丢掉（连 Windows 都收不到提交），所以绝不走它。
    assert.equal('renotify' in toast.options, false)

    // 真实场景里点 toast 时窗口通常不在前台；这里显式模拟未聚焦。
    globalThis.document.hasFocus = () => false
    toast.onclick()
    assert.equal(toast.closed, true)
    assert.equal(harness.state.focusCalls, 1)
    assert.deepEqual(harness.state.openedSessions, [])
    // uiWorkspace 未注册时走 DOM 事件退路。
    assert.equal(harness.state.dispatched.length, 1)
    assert.equal(harness.state.dispatched[0].type, 'dsh-session-status-hub:open-session')
    assert.equal(harness.state.dispatched[0].detail.sessionId, 's1')
    // 并且请求宿主半把窗口提到前台（渲染进程自己做不到）。
    // 断言只看「窗口控制」家族的请求：/jobs 的后台任务轮询与它无关。
    assert.deepEqual(
      harness.state.fetches.map((call) => call.url).filter((url) => url !== 'dsh-session-status-hub/jobs'),
      ['dsh-session-status-hub/warmup', 'dsh-session-status-hub/raise'],
    )
    const raiseCall = harness.state.fetches.find((call) => call.url === 'dsh-session-status-hub/raise')
    assert.equal(raiseCall.options.method, 'POST')
  } finally {
    harness.dispose()
    harness.restore()
  }
})

test('同一会话的两次事件用两个不同的 tag，不依赖平台替换', async () => {
  const harness = await createHarness({
    sessions: [sessionRow('s1')],
    projections: { s1: turnEnd(10, 'completed') },
  })
  try {
    await settle()
    harness.setProjection('s1', turnEnd(12, 'completed'))
    await settle()
    harness.setProjection('s1', turnEnd(13, 'completed'))
    await settle()

    assert.equal(harness.state.notifications.length, 2)
    const [first, second] = harness.state.notifications
    assert.match(first.options.tag, /^dsh[0-9a-f]{12}$/)
    assert.match(second.options.tag, /^dsh[0-9a-f]{12}$/)
    assert.notEqual(first.options.tag, second.options.tag, '同会话的不同事件不能共用 tag')
    // tag 长得一样但都短：这是「越过平台替换分支」与「不被 Chromium 丢弃」的共同前提。
    assert.ok(second.options.tag.length <= 16, 'tag 不能超过实测安全长度 16 字符')
  } finally {
    harness.dispose()
    harness.restore()
  }
})

test('通知落地结果写进诊断日志：onshow 记 shown', async () => {
  const harness = await createHarness({
    sessions: [sessionRow('s1')],
    projections: { s1: turnEnd(10, 'completed') },
  })
  try {
    await settle()
    harness.setProjection('s1', turnEnd(12, 'completed'))
    await settle()

    const log = globalThis.__DSH_SESSION_HUB__.getNotifyLog()
    assert.equal(log.length, 1, '一次通知只应记一条结果')
    assert.equal(log[0].stage, 'shown')
    assert.equal(log[0].sessionId, 's1')
    assert.match(log[0].tag, /^dsh[0-9a-f]{12}$/)
    // 可读身份不丢，只是挪到 `key` 里：排障时仍能看出是哪条事件。
    assert.equal(log[0].key, 'dsh-session-status-hub:s1#completed:12')
    assert.equal(log[0].permission, 'granted')

    // 清空后重新读回空表（排障入口要能复位）。
    assert.deepEqual(globalThis.__DSH_SESSION_HUB__.clearNotifyLog(), [])
    assert.deepEqual(globalThis.__DSH_SESSION_HUB__.getNotifyLog(), [])
  } finally {
    harness.dispose()
    harness.restore()
  }
})

test('tag 长度与身份长短无关：超长会话 id 也只产出 15 个字符', async () => {
  const harness = await createHarness({
    sessions: [sessionRow('s1')],
    projections: { s1: turnEnd(10, 'completed') },
  })
  try {
    await settle()
    // 会话 id 长到 60+ 字符，拼出来的可读身份远超实测的 16 字符安全上限；
    // tag 必须是它的哈希，长度恒定，否则通知会被 Chromium 静默丢弃。
    const longId = `session-${'a'.repeat(60)}`
    assert.equal(globalThis.__DSH_SESSION_HUB__.testNotification(longId), true)
    await settle()
    const toast = harness.state.notifications.at(-1)
    assert.equal(toast.options.tag.length, 15, 'tag 必须恒为 15 个字符')
    assert.match(toast.options.tag, /^dsh[0-9a-f]{12}$/)
  } finally {
    harness.dispose()
    harness.restore()
  }
})

test('通知标题带彩色圆点标识，可用 colorMarkers 关掉', async () => {
  const harness = await createHarness({
    sessions: [sessionRow('s1')],
    projections: { s1: turnEnd(10, 'completed') },
  })
  try {
    await settle()
    harness.setProjection('s1', turnEnd(12, 'completed'))
    await settle()
    assert.equal(harness.state.notifications[0].title, '🟢 DSH · 任务完成')

    // 关掉后回到纯文本标题：颜色只是增益，不该变成强迫项。
    globalThis.__DSH_SESSION_HUB__.setConfig({ colorMarkers: false })
    harness.setProjection('s1', turnEnd(13, 'completed'))
    await settle()
    assert.equal(harness.state.notifications[1].title, 'DSH · 任务完成')
  } finally {
    globalThis.__DSH_SESSION_HUB__.setConfig({ colorMarkers: true })
    harness.dispose()
    harness.restore()
  }
})

test('系统侧拒绝时记 failed，不再一律吞成 no-event', async () => {
  const harness = await createHarness({
    sessions: [sessionRow('s1')],
    projections: { s1: turnEnd(10, 'completed') },
  })
  try {
    await settle()
    harness.state.failWith = 'element not found'
    harness.setProjection('s1', turnEnd(12, 'completed'))
    await settle()

    const log = globalThis.__DSH_SESSION_HUB__.getNotifyLog()
    assert.equal(log.length, 1)
    // Electron 派发的是 `failed`（HTML5 的 `error` 在 Electron 里永远不会来），
    // 两个名字都要挂上，否则失败会被记成 no-event、诊断彻底断掉。
    assert.equal(log[0].stage, 'failed')
    assert.match(String(log[0].detail), /element not found/)
  } finally {
    harness.state.failWith = null
    harness.dispose()
    harness.restore()
  }
})

test('注入 uiWorkspace 后，点通知调用 openSession', async () => {
  const harness = await createHarness({
    sessions: [sessionRow('s1')],
    projections: { s1: turnEnd(10, 'completed') },
  })
  const opened = []
  harness.ctx.get = (serviceName) => {
    if (serviceName === 'uiWorkspace') return { openSession: (id) => opened.push(id) }
    if (serviceName === 'sessions') return { list: harness.listStore }
    if (serviceName === 'uiSession') return { sessionStatus: harness.statusStore }
    return undefined
  }
  try {
    await settle()
    harness.setProjection('s1', turnEnd(12, 'completed'))
    await settle()

    assert.equal(harness.state.notifications.length, 1)
    harness.state.notifications[0].onclick()
    assert.deepEqual(opened, ['s1'])
    assert.equal(harness.state.dispatched.length, 0)
  } finally {
    harness.dispose()
    harness.restore()
  }
})

test('运行失败弹「任务失败」，正文带错误信息', async () => {
  const harness = await createHarness({ sessions: [sessionRow('s1')] })
  try {
    await settle()
    harness.setProjection('s1', turnEnd(3, 'error', { code: 'LLM_ERROR', message: '连接被重置' }))
    await settle()

    assert.equal(harness.state.notifications.length, 1)
    assert.equal(harness.state.notifications[0].title, '🔴 DSH · 任务失败')
    assert.equal(harness.state.notifications[0].options.body, '会话 s1：连接被重置')
  } finally {
    harness.dispose()
    harness.restore()
  }
})

test('待回答 / 待审批弹「需要你回应」通知：常驻并自带「打开对话」按钮', async () => {
  const harness = await createHarness({ sessions: [sessionRow('s1')] })
  try {
    await settle()
    harness.setStatus('s1', { running: true, pendingInteraction: { key: 'q1', kind: 'question', sessionId: 's1' } })
    await settle()

    assert.equal(harness.state.notifications.length, 1)
    assert.equal(harness.state.notifications[0].title, '🟡 DSH · 需要你回应')
    assert.equal(harness.state.notifications[0].options.body, '需要你回答：会话 s1')
    // 问答通知必须常驻（否则只在屏幕上闪几秒，人不在就等于没弹）；
    // Windows 又强制常驻 toast 必须带按钮，所以按钮由插件自己给：
    // 「打开对话」——点它和点正文走同一个 click，都跳回会话。
    assert.equal(harness.state.notifications[0].options.requireInteraction, true)
    // 渲染进程走 Web Notifications API：动作字典是 { action, title }（action 是激活回传
    // 的 ID，title 是按钮文字）。写成 Electron 主进程的 { type, text } 会构造即抛
    // TypeError，整条问答通知消失（2026-11-18 实测，已由降级重试兜底）。
    assert.deepEqual(
      harness.state.notifications[0].options.actions,
      [{ action: 'open-session', title: '打开对话' }],
    )

    // 同一待交互的后续推送不再重复弹。
    harness.setStatus('s1', { running: true, pendingInteraction: { key: 'q1', kind: 'question', sessionId: 's1' } })
    await settle()
    assert.equal(harness.state.notifications.length, 1)
  } finally {
    harness.dispose()
    harness.restore()
  }
})

test('回答完待交互后，「需要你回应」的通知自动撤回', async () => {
  const harness = await createHarness({ sessions: [sessionRow('s1')] })
  try {
    await settle()
    harness.setStatus('s1', { running: true, pendingInteraction: { key: 'q1', kind: 'question', sessionId: 's1' } })
    await settle()
    assert.equal(harness.state.notifications.length, 1)
    const toast = harness.state.notifications[0]
    assert.equal(toast.closed, false)

    // 用户回答完：待交互消失。窗口此刻即使没有焦点（比如刚切走），通知也不该留着——
    // 它催办的「问题」已经不存在了。
    globalThis.document.hasFocus = () => false
    harness.setStatus('s1', { running: false })
    await settle()

    assert.equal(toast.closed, true, '原因消失后不应把黄色常驻通知留在屏幕上')
    assert.deepEqual(globalThis.__DSH_SESSION_HUB__.getLiveNotifications(), [])
  } finally {
    harness.dispose()
    harness.restore()
  }
})

test('打开某个会话后撤回它的系统通知，其他会话仍保留', async () => {
  const harness = await createHarness({ sessions: [sessionRow('s1'), sessionRow('s2')] })
  try {
    await settle()
    harness.setStatus('s1', { running: true, pendingInteraction: { key: 'q1', kind: 'question', sessionId: 's1' } })
    harness.setStatus('s2', { running: true, pendingInteraction: { key: 'q2', kind: 'question', sessionId: 's2' } })
    await settle()
    assert.equal(harness.state.notifications.length, 2)
    const [first, second] = harness.state.notifications

    // 用户在侧栏点开 s1：它成为主视图，窗口聚焦 → 已读。
    harness.setRow('s1', { retainedBy: { mainView: 1 } })
    await settle()

    assert.equal(first.closed, true, '打开会话即视为已读，通知应撤掉')
    assert.equal(second.closed, false, '别的会话的通知不能被误撤')
  } finally {
    harness.dispose()
    harness.restore()
  }
})

test('测试通知不会被「正在看当前会话」自动撤回（人工验证通路时要看得到）', async () => {
  const harness = await createHarness({
    sessions: [sessionRow('s1', { retainedBy: { mainView: 1 } })],
  })
  try {
    await settle()
    const api = globalThis.__DSH_SESSION_HUB__
    assert.equal(api.testNotification('s1'), true)
    api.tick()
    await settle()

    assert.equal(harness.state.notifications.length, 1)
    assert.equal(harness.state.notifications[0].closed, false)
  } finally {
    harness.dispose()
    harness.restore()
  }
})

test('运行中的活动不会弹通知（这正是旧插件「无问答也提示」的来源）', async () => {
  const harness = await createHarness({
    sessions: [sessionRow('s1')],
    projections: { s1: turnEnd(1, 'completed') },
  })
  try {
    await settle()
    // 模拟一串实时活动：running 上下翻动但不产生任何新的回合结局。
    for (let i = 0; i < 6; i += 1) {
      harness.setStatus('s1', { running: i % 2 === 0 })
      await settle()
    }
    assert.equal(harness.state.notifications.length, 0)
  } finally {
    harness.dispose()
    harness.restore()
  }
})

test('宿主半确证缺失时才退化：running 下降沿兜底成「完成」', async () => {
  const harness = await createHarness({
    sessions: [sessionRow('s1', { running: true })],
    hostHalfMissing: true,
    // 非 JSON 的路由响应 = 宿主半的路由不存在（确证缺失）。
    onFetch: () => Promise.resolve({ ok: false, status: 404, json: () => Promise.reject(new Error('not json')) }),
  })
  try {
    await settle()
    harness.setStatus('s1', { running: false })
    harness.setRow('s1', { running: false })
    await settle()
    assert.equal(harness.state.notifications.length, 1)
    assert.equal(harness.state.notifications[0].title, '🟢 DSH · 任务完成')
  } finally {
    harness.dispose()
    harness.restore()
  }
})

test('宿主半在但返回值还没到（投影键缺失）时，绝不用 running 兜底', async () => {
  const harness = await createHarness({
    sessions: [sessionRow('s1', { running: true })],
    hostHalfMissing: true,
    // 路由在线（旧构建的 404 JSON）→ 不许兜底。
    onFetch: () => Promise.resolve({ ok: false, status: 404, json: () => Promise.resolve({ error: 'unknown-action' }) }),
  })
  try {
    await settle()
    harness.setStatus('s1', { running: false })
    harness.setRow('s1', { running: false })
    await settle()
    assert.equal(harness.state.notifications.length, 0, '真正的结局到达前不许弹假「完成」')
  } finally {
    harness.dispose()
    harness.restore()
  }
})

test('宿主半在、但该会话还没有回合结局时，running 下降沿不兜底（避免假「完成」）', async () => {
  const harness = await createHarness({
    sessions: [sessionRow('s1', { running: true })],
  })
  try {
    await settle()
    harness.setStatus('s1', { running: false })
    harness.setRow('s1', { running: false })
    await settle()
    assert.equal(harness.state.notifications.length, 0, '真结局到达前不应当先弹一条「完成」')
  } finally {
    harness.dispose()
    harness.restore()
  }
})

test('读不到投影值只代表「还没有回合结局」，探活到宿主半就不许告警', async () => {
  const warnings = []
  const originalWarn = console.warn
  console.warn = (...args) => { warnings.push(args.join(' ')) }
  const harness = await createHarness({
    sessions: [sessionRow('s1')],
    hostHalfMissing: true,
    onFetch: () => Promise.resolve({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ host: 'dsh-session-status-hub', projectionKey: 'hubTurnOutcome' }),
    }),
  })
  try {
    await settle()
    assert.deepEqual(
      harness.state.fetches.map((call) => call.url).filter((url) => url !== 'dsh-session-status-hub/jobs'),
      ['dsh-session-status-hub/ping'],
      '值缺失时应当探活一次（后台任务轮询不算在内）',
    )
    assert.equal(globalThis.__DSH_SESSION_HUB__.inspect().hostHalf, 'present')
    assert.deepEqual(warnings, [], '宿主半在线时不许有任何告警')
  } finally {
    console.warn = originalWarn
    harness.dispose()
    harness.restore()
  }
})

test('宿主半是旧构建（ping 返回路由家族的 404 JSON）时也判定为在线，不告警', async () => {
  const warnings = []
  const originalWarn = console.warn
  console.warn = (...args) => { warnings.push(args.join(' ')) }
  const harness = await createHarness({
    sessions: [sessionRow('s1')],
    hostHalfMissing: true,
    onFetch: () => Promise.resolve({
      ok: false,
      status: 404,
      json: () => Promise.resolve({ error: 'unknown-action' }),
    }),
  })
  try {
    await settle()
    assert.equal(globalThis.__DSH_SESSION_HUB__.inspect().hostHalf, 'present')
    assert.deepEqual(warnings, [], '旧构建同样是在线，不许告警')
  } finally {
    console.warn = originalWarn
    harness.dispose()
    harness.restore()
  }
})

test('宿主半路由真的不存在（非 JSON 响应）时告警，且说的是路由缺失', async () => {
  const warnings = []
  const originalWarn = console.warn
  console.warn = (...args) => { warnings.push(args.join(' ')) }
  const harness = await createHarness({
    sessions: [sessionRow('s1')],
    hostHalfMissing: true,
    onFetch: () => Promise.resolve({
      ok: false,
      status: 404,
      json: () => Promise.reject(new Error('not json')),
    }),
  })
  try {
    await settle()
    assert.equal(globalThis.__DSH_SESSION_HUB__.inspect().hostHalf, 'absent')
    assert.equal(warnings.length, 1, '只告警一次，不刷屏')
    assert.match(warnings[0], /宿主半的路由不存在/)
  } finally {
    console.warn = originalWarn
    harness.dispose()
    harness.restore()
  }
})

test('探活请求本身失败时措辞如实（说「无法确认」而不是「确认不在」）', async () => {
  const warnings = []
  const originalWarn = console.warn
  console.warn = (...args) => { warnings.push(args.join(' ')) }
  const harness = await createHarness({
    sessions: [sessionRow('s1')],
    hostHalfMissing: true,
    onFetch: () => Promise.reject(new Error('network down')),
  })
  try {
    await settle()
    assert.equal(globalThis.__DSH_SESSION_HUB__.inspect().hostHalf, 'unknown')
    assert.equal(warnings.length, 1)
    assert.match(warnings[0], /探活请求失败，无法确认/)
  } finally {
    console.warn = originalWarn
    harness.dispose()
    harness.restore()
  }
})

test('探活具备退避：5 分钟内不重复请求', async () => {
  const harness = await createHarness({
    sessions: [sessionRow('s1')],
    hostHalfMissing: true,
    onFetch: () => Promise.reject(new Error('network down')),
  })
  try {
    await settle()
    harness.setRow('s1', { running: true })
    await settle()
    harness.setRow('s1', { running: false })
    await settle()
    const pings = harness.state.fetches.filter((call) => call.url === 'dsh-session-status-hub/ping')
    assert.equal(pings.length, 1, '失败后 5 分钟内不再打扰宿主')
  } finally {
    harness.dispose()
    harness.restore()
  }
})

test('子代理会话不打扰用户', async () => {
  const harness = await createHarness({
    sessions: [sessionRow('child', { origin: 'subagent' })],
  })
  try {
    await settle()
    harness.setProjection('child', turnEnd(4, 'completed'))
    await settle()
    assert.equal(harness.state.notifications.length, 0)
  } finally {
    harness.dispose()
    harness.restore()
  }
})

test('窗口聚焦且正在看该会话时静默；在看别的会话时照常弹', async () => {
  const harness = await createHarness({
    sessions: [sessionRow('s1', { retainedBy: { mainView: 1 } }), sessionRow('s2')],
  })
  try {
    await settle()
    // 当前会话就是 s1 → 静默。
    harness.setProjection('s1', turnEnd(3, 'completed'))
    await settle()
    assert.equal(harness.state.notifications.length, 0)

    // s2 不是当前会话 → 照常弹。
    harness.setProjection('s2', turnEnd(4, 'completed'))
    await settle()
    assert.equal(harness.state.notifications.length, 1)
    assert.equal(harness.state.notifications[0].options.body, '会话 s2')
  } finally {
    harness.dispose()
    harness.restore()
  }
})

test('窗口不可见时不算聚焦，照常弹', async () => {
  const harness = await createHarness({ sessions: [sessionRow('s1', { retainedBy: { mainView: 1 } })] })
  try {
    await settle()
    globalThis.document.visibilityState = 'hidden'
    harness.setProjection('s1', turnEnd(3, 'completed'))
    await settle()
    assert.equal(harness.state.notifications.length, 1)
  } finally {
    globalThis.document.visibilityState = 'visible'
    harness.dispose()
    harness.restore()
  }
})

test('当前会话在窗口被别的应用盖住时完成：弹完成通知，并把任务栏点亮成绿灯（待查看）', async () => {
  const harness = await createHarness({
    desktop: true,
    sessions: [sessionRow('s1', { retainedBy: { mainView: 1 } })],
    projections: { s1: turnEnd(10, 'completed') },
  })
  try {
    // 窗口可见、但不在前台（被别的窗口盖住 / 最小化前的后台状态）。
    globalThis.document.hasFocus = () => false
    await settle()
    const api = globalThis.__DSH_SESSION_HUB__
    assert.equal(api.inspect().focused, false, '不在前台的窗口不能被当成「用户正在看」')

    harness.setProjection('s1', turnEnd(12, 'completed'))
    await settle()

    // 1) Windows 通知照常弹：当前会话不再因为「正在看」而被静默。
    assert.equal(harness.state.notifications.length, 1)
    assert.equal(harness.state.notifications[0].title, '🟢 DSH · 任务完成')
    assert.equal(harness.state.notifications[0].options.body, '会话 s1')

    // 2) 官方 completionUnread 对主视图会话不置位，靠插件补记出「待查看」绿行。
    assert.deepEqual(api.getRows().map((item) => [item.id, item.state]), [['s1', 'unread']])
    assert.deepEqual(api.getLocalUnread(), { s1: 12 })
    assert.equal(api.getTaskbarState(), 'green')

    // 3) 宿主半真的收到了绿灯请求（任务栏图标上的绿点）。
    const taskbar = harness.state.fetches.filter((call) => call.url === 'dsh-session-status-hub/taskbar')
    assert.ok(taskbar.length > 0, '桌面端应当向宿主半上报任务栏状态')
    assert.deepEqual(JSON.parse(taskbar.at(-1).options.body), { state: 'green' })

    // 4) 记账落盘：刷新页面（新客户端半）后绿点仍然在。
    assert.deepEqual(JSON.parse(harness.state.storage.get('dsh-session-status-hub/local-unread-v1')), { s1: 12 })
  } finally {
    harness.dispose()
    harness.restore()
  }
})

test('窗口回到前台且正在看该会话后，「待查看」记账与任务栏绿灯一起熄灭', async () => {
  const harness = await createHarness({
    desktop: true,
    sessions: [sessionRow('s1', { retainedBy: { mainView: 1 } })],
    projections: { s1: turnEnd(10, 'completed') },
  })
  try {
    globalThis.document.hasFocus = () => false
    await settle()
    harness.setProjection('s1', turnEnd(12, 'completed'))
    await settle()
    assert.equal(globalThis.__DSH_SESSION_HUB__.getTaskbarState(), 'green')

    // 用户切回窗口：焦点变化本身不带会话状态推送，必须自己再观察一次。
    globalThis.document.hasFocus = () => true
    for (const listener of harness.state.listeners.get('focus') ?? []) listener()
    await settle()

    const api = globalThis.__DSH_SESSION_HUB__
    assert.deepEqual(api.getLocalUnread(), {})
    assert.equal(api.getTaskbarState(), 'none')
    assert.deepEqual(api.getRows(), [])
    const taskbar = harness.state.fetches.filter((call) => call.url === 'dsh-session-status-hub/taskbar')
    assert.deepEqual(JSON.parse(taskbar.at(-1).options.body), { state: 'none' })
  } finally {
    harness.dispose()
    harness.restore()
  }
})

test('窗口在前台且正在看该会话时完成：静默，不点绿灯（结果就在眼前）', async () => {
  const harness = await createHarness({
    desktop: true,
    sessions: [sessionRow('s1', { retainedBy: { mainView: 1 } })],
    projections: { s1: turnEnd(10, 'completed') },
  })
  try {
    await settle()
    harness.setProjection('s1', turnEnd(12, 'completed'))
    await settle()

    const api = globalThis.__DSH_SESSION_HUB__
    assert.equal(harness.state.notifications.length, 0)
    assert.deepEqual(api.getLocalUnread(), {}, '盯着看的时候完成，不该记成待查看')
    assert.equal(api.getTaskbarState(), 'none')
  } finally {
    harness.dispose()
    harness.restore()
  }
})

test('点完成通知跳回会话时清掉「待查看」记账（绿灯随之熄灭）', async () => {
  const harness = await createHarness({
    desktop: true,
    sessions: [sessionRow('s1', { retainedBy: { mainView: 1 } })],
    projections: { s1: turnEnd(10, 'completed') },
  })
  try {
    globalThis.document.hasFocus = () => false
    await settle()
    harness.setProjection('s1', turnEnd(12, 'completed'))
    await settle()
    assert.equal(globalThis.__DSH_SESSION_HUB__.getTaskbarState(), 'green')

    harness.state.notifications[0].onclick()
    await settle()

    const api = globalThis.__DSH_SESSION_HUB__
    assert.deepEqual(api.getLocalUnread(), {}, '点通知 = 已经去看过了')
    assert.equal(api.getTaskbarState(), 'none')
  } finally {
    harness.dispose()
    harness.restore()
  }
})

test('水位落盘：同一份 localStorage 的新页面不会重复弹旧事件', async () => {
  const harness = await createHarness({ sessions: [sessionRow('s1')] })
  let storage
  try {
    await settle()
    harness.setProjection('s1', turnEnd(5, 'completed'))
    await settle()
    assert.equal(harness.state.notifications.length, 1)
    // 等落盘合并窗口。
    await new Promise((resolve) => setTimeout(resolve, 500))
    storage = new Map(harness.state.storage)
    harness.dispose()
    harness.restore()
  } catch (error) {
    harness.dispose()
    harness.restore()
    throw error
  }

  // 新页面：共享同一份 localStorage，且列表里仍是同一个已完成结局。
  const second = await createHarness({
    sessions: [sessionRow('s1')],
    projections: { s1: turnEnd(5, 'completed') },
  })
  try {
    second.state.storage = storage
    await settle()
    assert.equal(second.state.notifications.length, 0, '已消化过的事件不应在重载后补弹')
  } finally {
    second.dispose()
    second.restore()
  }
})

test('多标签页共享 localStorage 时，同一事件只弹一次', async () => {
  const first = await createHarness({ sessions: [sessionRow('s1')] })
  const second = await createHarness({ sessions: [sessionRow('s1')] })
  try {
    // 两个页面共享同一份存储（模拟同一个 origin 的两个标签页）。
    second.state.storage = first.state.storage
    await settle()

    first.setProjection('s1', turnEnd(9, 'completed'))
    second.setProjection('s1', turnEnd(9, 'completed'))
    await settle()

    const total = first.state.notifications.length + second.state.notifications.length
    assert.equal(total, 1, '同一事件在两个页面里只应弹一条')
  } finally {
    first.dispose()
    first.restore()
    second.dispose()
    second.restore()
  }
})

test('关掉「完成」后不再弹完成通知，但重新打开也不补弹', async () => {
  const harness = await createHarness({ sessions: [sessionRow('s1')] })
  try {
    await settle()
    globalThis.__DSH_SESSION_HUB__.setConfig({ onComplete: false })
    harness.setProjection('s1', turnEnd(3, 'completed'))
    await settle()
    assert.equal(harness.state.notifications.length, 0)

    globalThis.__DSH_SESSION_HUB__.setConfig({ onComplete: true })
    await settle()
    assert.equal(harness.state.notifications.length, 0, '被关掉时消化过的事件不应补弹')

    harness.setProjection('s1', turnEnd(4, 'completed'))
    await settle()
    assert.equal(harness.state.notifications.length, 1)
  } finally {
    harness.dispose()
    harness.restore()
  }
})

test('unload 后不再观察、不再弹通知', async () => {
  const harness = await createHarness({ sessions: [sessionRow('s1')] })
  try {
    await settle()
    harness.dispose()
    harness.setProjection('s1', turnEnd(3, 'completed'))
    await settle()
    assert.equal(harness.state.notifications.length, 0)
    assert.equal(globalThis.__DSH_SESSION_HUB__, undefined)
  } finally {
    harness.restore()
  }
})

test('诊断入口可以弹测试通知，并能主动探活宿主半', async () => {
  const harness = await createHarness({
    sessions: [sessionRow('s1', { retainedBy: { mainView: 1 } })],
  })
  try {
    await settle()
    const api = globalThis.__DSH_SESSION_HUB__
    assert.equal(typeof api.inspect, 'function')
    assert.equal(api.inspect().permission, 'granted')
    assert.equal(await api.pingHost(), 'present')
    assert.equal(api.testNotification(), true)
    assert.equal(harness.state.notifications.length, 1)
    assert.equal(harness.state.notifications[0].title, '🔔 DSH · 通知测试')
  } finally {
    harness.dispose()
    harness.restore()
  }
})

test('窗口已聚焦时点通知不再重复请求前置窗口（不会触碰最大化状态）', async () => {
  const harness = await createHarness({
    sessions: [sessionRow('s1')],
    projections: { s1: turnEnd(10, 'completed') },
  })
  try {
    await settle()
    harness.setProjection('s1', turnEnd(12, 'completed'))
    await settle()
    assert.equal(harness.state.notifications.length, 1)
    harness.state.notifications[0].onclick()
    // 断言只看「窗口控制」家族的请求：聚焦时点通知只应有 warmup，没有 raise
    // （后台任务的 /jobs 轮询与它无关）。
    assert.deepEqual(
      harness.state.fetches.map((call) => call.url).filter((url) => url !== 'dsh-session-status-hub/jobs'),
      ['dsh-session-status-hub/warmup'],
    )
  } finally {
    harness.dispose()
    harness.restore()
  }
})

// ---- 跳转后的左侧列表滚动 ----

test('点通知跳转后，左侧会话列表滚动到对应会话行', async () => {
  const harness = await createHarness({
    sessions: [sessionRow('s1')],
    projections: { s1: turnEnd(10, 'completed') },
  })
  const opened = []
  harness.ctx.get = workspaceCtx(harness, opened)
  const target = rowElement('session:s1')
  harness.state.rows.push(target)
  try {
    await settle()
    harness.setProjection('s1', turnEnd(12, 'completed'))
    await settle()
    assert.equal(harness.state.notifications.length, 1)

    harness.state.notifications[0].onclick()
    await settle()

    assert.deepEqual(opened, ['s1'], '跳转本身照常发生')
    assert.deepEqual(target.calls, [{ block: 'center' }], '列表应把该会话行滚到垂直居中')
  } finally {
    harness.dispose()
    harness.restore()
  }
})

test('目标行稍后才渲染（React 异步提交）时，揭示逻辑会继续重试', async () => {
  const harness = await createHarness({
    sessions: [sessionRow('s1')],
    projections: { s1: turnEnd(10, 'completed') },
  })
  const opened = []
  harness.ctx.get = workspaceCtx(harness, opened)
  const target = rowElement('session:s1')
  // 点击那一刻行还没有渲染：30ms 后才出现。
  const timer = setTimeout(() => harness.state.rows.push(target), 30)
  try {
    await settle()
    harness.setProjection('s1', turnEnd(12, 'completed'))
    await settle()
    harness.state.notifications[0].onclick()
    await new Promise((resolve) => setTimeout(resolve, 150))

    assert.deepEqual(target.calls, [{ block: 'center' }], '应在行渲染出来的那一帧滚过去')
  } finally {
    clearTimeout(timer)
    harness.dispose()
    harness.restore()
  }
})

test('会话行被分组折叠隐藏时，退化滚动到所属工作区分组行', async () => {
  const harness = await createHarness({
    sessions: [sessionRow('s1')],
    projections: { s1: turnEnd(10, 'completed') },
  })
  const opened = []
  harness.ctx.get = workspaceCtx(harness, opened, {
    items: [{ workspaceId: 'w1', sessionIds: ['s1'] }],
  })
  const groupRow = rowElement('workspace:w1')
  harness.state.rows.push(groupRow)
  try {
    await settle()
    harness.setProjection('s1', turnEnd(12, 'completed'))
    await settle()
    harness.state.notifications[0].onclick()
    await settle()

    assert.deepEqual(groupRow.calls, [{ block: 'center' }], '会话行不存在时应滚到它所属的分组行')
  } finally {
    harness.dispose()
    harness.restore()
  }
})

test('会话行与分组行都不存在时静默放弃，跳转照常完成', async () => {
  const harness = await createHarness({
    sessions: [sessionRow('s1')],
    projections: { s1: turnEnd(10, 'completed') },
  })
  const opened = []
  harness.ctx.get = workspaceCtx(harness, opened)
  try {
    await settle()
    harness.setProjection('s1', turnEnd(12, 'completed'))
    await settle()
    harness.state.notifications[0].onclick()
    await settle()

    assert.deepEqual(opened, ['s1'], '滚动找不到目标时不得影响跳转')
  } finally {
    harness.dispose()
    harness.restore()
  }
})

test('滚动时宿主抛错也不会影响跳转与通知（异常被吞掉）', async () => {
  const harness = await createHarness({
    sessions: [sessionRow('s1')],
    projections: { s1: turnEnd(10, 'completed') },
  })
  const opened = []
  harness.ctx.get = workspaceCtx(harness, opened)
  harness.state.rows.push({
    dataset: { rowKey: 'session:s1' },
    scrollIntoView: () => { throw new Error('not supported') },
  })
  try {
    await settle()
    harness.setProjection('s1', turnEnd(12, 'completed'))
    await settle()
    assert.doesNotThrow(() => harness.state.notifications[0].onclick())
    await settle()
    assert.deepEqual(opened, ['s1'])
  } finally {
    harness.dispose()
    harness.restore()
  }
})

test('诊断入口可单独验证列表揭示（不跳转）', async () => {
  const harness = await createHarness({ sessions: [sessionRow('s1')] })
  const target = rowElement('session:s1')
  harness.state.rows.push(target)
  try {
    await settle()
    const api = globalThis.__DSH_SESSION_HUB__
    assert.equal(api.revealSessionRow('s1'), 'session')
    assert.deepEqual(target.calls, [{ block: 'center' }])
    assert.equal(api.revealSessionRow('missing'), null)
  } finally {
    harness.dispose()
    harness.restore()
  }
})

// ---- 会话导航：前进 / 后退 ----

/**
 * 把「主视图会话」从 from 换到 to（`retainedBy.mainView` 只有一行是 1）。
 * @param {object} harness harness。
 * @param {string} from 当前会话 id。
 * @param {string} to 目标会话 id。
 */
function switchMainView(harness, from, to) {
  harness.setRow(from, { retainedBy: { mainView: 0 } })
  harness.setRow(to, { retainedBy: { mainView: 1 } })
}

test('切换会话会记进导航历史，goBack / goForward 沿历史跳转', async () => {
  const harness = await createHarness({
    sessions: [
      sessionRow('s1', { retainedBy: { mainView: 1 } }),
      sessionRow('s2'),
      sessionRow('s3'),
    ],
  })
  const opened = []
  harness.ctx.get = workspaceCtx(harness, opened)
  try {
    await settle()
    const api = globalThis.__DSH_SESSION_HUB__
    // 启动时就把「当前正在看的会话」记进历史。
    assert.deepEqual(api.getNavHistory(), { entries: ['s1'], index: 0, canBack: false, canForward: false })

    switchMainView(harness, 's1', 's2')
    await settle()
    switchMainView(harness, 's2', 's3')
    await settle()
    assert.deepEqual(api.getNavHistory(), { entries: ['s1', 's2', 's3'], index: 2, canBack: true, canForward: false })

    // 后退：跳回 s2（只做应用内跳转，不请求窗口前置 → openSession 走 uiWorkspace）。
    assert.equal(api.goBack(), true)
    await settle()
    assert.deepEqual(opened, ['s2'])
    assert.deepEqual(api.getNavHistory(), { entries: ['s1', 's2', 's3'], index: 1, canBack: true, canForward: true })

    // 前进：回到 s3。
    assert.equal(api.goForward(), true)
    await settle()
    assert.deepEqual(opened, ['s2', 's3'])
    assert.deepEqual(api.getNavHistory(), { entries: ['s1', 's2', 's3'], index: 2, canBack: true, canForward: false })

    // 到头了：再前进没有落点，不发跳转。
    assert.equal(api.goForward(), false)
    assert.deepEqual(opened, ['s2', 's3'])
  } finally {
    harness.dispose()
    harness.restore()
  }
})

test('后退落地前观察到的旧快照不会截断前进分支', async () => {
  const harness = await createHarness({
    sessions: [
      sessionRow('s1', { retainedBy: { mainView: 1 } }),
      sessionRow('s2'),
      sessionRow('s3'),
    ],
  })
  const opened = []
  harness.ctx.get = workspaceCtx(harness, opened)
  try {
    await settle()
    const api = globalThis.__DSH_SESSION_HUB__
    switchMainView(harness, 's1', 's2')
    await settle()
    switchMainView(harness, 's2', 's3')
    await settle()

    // 真实的外壳会在 openSession 之后才把主视图切过去；这里模拟「跳转已发起、
    // 列表快照还没变」的那一段：期间反复观察到的仍是 s3。
    api.goBack()
    await settle()
    assert.deepEqual(api.getNavHistory().entries, ['s1', 's2', 's3'], '前进分支必须还在')

    // 落地：主视图切到 s2，历史不应因此多记一条 s2。
    switchMainView(harness, 's3', 's2')
    await settle()
    assert.deepEqual(api.getNavHistory(), { entries: ['s1', 's2', 's3'], index: 1, canBack: true, canForward: true })

    // 落地后用户又去了 s4：前进分支被截断（与浏览器一致）。
    harness.setRow('s4', {})
    await settle()
    switchMainView(harness, 's2', 's4')
    await settle()
    assert.deepEqual(api.getNavHistory(), { entries: ['s1', 's2', 's4'], index: 2, canBack: true, canForward: false })
  } finally {
    harness.dispose()
    harness.restore()
  }
})

test('历史里的会话已经不在目录时，后退不跳转也不移动游标', async () => {
  const harness = await createHarness({
    sessions: [
      sessionRow('s1', { retainedBy: { mainView: 1 } }),
      sessionRow('s2'),
    ],
  })
  const opened = []
  /** 从会话目录里「消失」的会话 id（模拟被删除 / 已经不在列表里）。 */
  const hidden = new Set()
  harness.ctx.get = (serviceName) => {
    if (serviceName === 'sessions') {
      const snapshot = harness.listStore.getSnapshot()
      const byId = {}
      for (const [id, row] of Object.entries(snapshot.byId)) {
        if (!hidden.has(id)) byId[id] = row
      }
      return { list: { getSnapshot: () => ({ ...snapshot, byId }), subscribe: harness.listStore.subscribe } }
    }
    if (serviceName === 'uiSession') return { sessionStatus: harness.statusStore }
    if (serviceName === 'uiWorkspace') return { openSession: (id) => opened.push(id) }
    return undefined
  }
  try {
    await settle()
    const api = globalThis.__DSH_SESSION_HUB__
    switchMainView(harness, 's1', 's2')
    await settle()
    assert.deepEqual(api.getNavHistory(), { entries: ['s1', 's2'], index: 1, canBack: true, canForward: false })

    // s1 从目录里消失之后，后退没有落点：不跳转、游标也不动。
    hidden.add('s1')
    await settle()
    assert.equal(api.goBack(), false, '目标会话不在目录里时放弃跳转')
    assert.deepEqual(opened, [])
    assert.deepEqual(api.getNavHistory(), { entries: ['s1', 's2'], index: 1, canBack: true, canForward: false })
  } finally {
    harness.dispose()
    harness.restore()
  }
})

test('显示设置：默认显示「最近会话」、默认 10 条，setConfig 后快照与存储同步', async () => {
  const harness = await createHarness({ sessions: [sessionRow('s1')] })
  try {
    await settle()
    const api = globalThis.__DSH_SESSION_HUB__
    assert.equal(api.getSettings().showRecentSessions, true, '默认显示「最近会话」组')
    assert.equal(api.getConfig().showRecentSessions, true)
    // 条数默认 10，且在快照里已经归一化成整数。
    assert.equal(api.getSettings().recentSessionsLimit, 10)
    assert.equal(api.getConfig().recentSessionsLimit, 10)

    api.setConfig({ showRecentSessions: false })
    assert.equal(api.getSettings().showRecentSessions, false)
    const stored = JSON.parse(harness.state.storage.get('dsh-session-status-hub/config-v1'))
    assert.equal(stored.showRecentSessions, false, '设置要落盘（刷新页面后仍生效）')

    api.setConfig({ showRecentSessions: true })
    assert.equal(api.getSettings().showRecentSessions, true)

    // 条数：改完立刻进快照并落盘；越界值在快照里被夹住（存储里仍是用户写下的值）。
    api.setConfig({ recentSessionsLimit: 15 })
    assert.equal(api.getSettings().recentSessionsLimit, 15)
    assert.equal(JSON.parse(harness.state.storage.get('dsh-session-status-hub/config-v1')).recentSessionsLimit, 15)
    api.setConfig({ recentSessionsLimit: 999 })
    assert.equal(api.getSettings().recentSessionsLimit, 20, '快照里夹到上限')
    api.setConfig({ recentSessionsLimit: 0 })
    assert.equal(api.getSettings().recentSessionsLimit, 1, '0 夹到下限（隐藏整组用 showRecentSessions）')
  } finally {
    harness.dispose()
    harness.restore()
  }
})

// ---- 后台任务（状态栏第六类「jobs」：青点，轮询宿主半 /jobs）----

/**
 * 造一个会响应 /jobs 的 onFetch 桩。
 * @param {object} sessions `/jobs` 应答里的 sessions 数组。
 * @returns {(url: string) => object} fetch 处理器。
 */
function jobsOnFetch(sessions) {
  return (url) => {
    if (url === 'dsh-session-status-hub/jobs') {
      return { ok: true, status: 200, json: () => Promise.resolve({ ok: true, sessions }) }
    }
    return { ok: true, status: 200, json: () => Promise.resolve({ host: 'dsh-session-status-hub', projectionKey: 'hubTurnOutcome' }) }
  }
}

test('后台任务：回合结束后仍在跑的任务显示为「后台任务」，不点任务栏、不弹通知', async () => {
  const harness = await createHarness({
    sessions: [sessionRow('s1'), sessionRow('s2', { retainedBy: { mainView: 1 } })],
    projections: { s1: turnEnd(10, 'completed') },
    onFetch: jobsOnFetch([
      { sessionId: 's1', jobs: [{ id: 'bash-1', label: 'npm run watch', status: 'running' }] },
      { sessionId: 's2', jobs: [{ id: 'bash-2', label: 'build', status: 'running' }] },
    ]),
  })
  try {
    await settle()
    const api = globalThis.__DSH_SESSION_HUB__

    // 任务表快照已归一化：只有元数据（count / label），没有任务输出。
    assert.deepEqual(api.getRunningJobs(), {
      s1: { count: 1, label: 'npm run watch' },
      s2: { count: 1, label: 'build' },
    })
    // s1：回合已完成（completed）、无更高状态 → 「后台任务」青点兜底。
    // s2：正在主视图且空白 → 与草稿同一条规则，没有其他状态时也落到「后台任务」。
    const rows = api.getRows()
    assert.deepEqual(rows.map((item) => [item.id, item.state, item.jobCount, item.jobLabel]), [
      ['s1', 'jobs', 1, 'npm run watch'],
      ['s2', 'jobs', 1, 'build'],
    ])
    // inspect 的计数与能力标记。
    assert.equal(api.inspect().jobSessions, 2)
    assert.equal(api.inspect().jobsRoute, 'supported')

    // 任务栏不点灯（后台任务是常态，不该盖掉红 / 黄 / 绿）；也绝不为此弹通知。
    assert.equal(api.getTaskbarState(), 'none')
    assert.equal(harness.state.notifications.length, 0)
    // 任务还都在跑：refreshJobs 的返回就是当前任务表（幂等读，不会多弹请求之外的行为）。
    assert.deepEqual(await api.refreshJobs(), {
      s1: { count: 1, label: 'npm run watch' },
      s2: { count: 1, label: 'build' },
    })
    await settle()
  } finally {
    harness.dispose()
    harness.restore()
  }
})

test('后台任务：等待回答 / 运行中等既有状态全部优先，青点只兜底空状态会话', async () => {
  const harness = await createHarness({
    sessions: [
      sessionRow('ans'),
      sessionRow('busy', { running: true }),
      sessionRow('idle'),
    ],
    statuses: {
      ans: { pendingInteraction: { kind: 'question', key: 'q1' } },
      busy: { running: true },
    },
    onFetch: jobsOnFetch([
      { sessionId: 'ans', jobs: [{ id: 'b1', label: 'dev', status: 'running' }] },
      { sessionId: 'busy', jobs: [{ id: 'b2', label: 'build', status: 'running' }] },
      { sessionId: 'idle', jobs: [{ id: 'b3', label: 'watch', status: 'running' }] },
    ]),
  })
  try {
    await settle()
    const rows = globalThis.__DSH_SESSION_HUB__.getRows()
    assert.deepEqual(rows.map((item) => [item.id, item.state]), [
      ['ans', 'answer'],
      ['busy', 'running'],
      ['idle', 'jobs'],
    ])
  } finally {
    harness.dispose()
    harness.restore()
  }
})

test('后台任务：拉取失败保留上一份快照，拿到空列表才清空', async () => {
  /** 控制本轮 /jobs 应答：ok（给任务）/ fail（网络 500）/ empty（明确没有任务）。 */
  const mode = { value: 'ok' }
  const harness = await createHarness({
    sessions: [sessionRow('s1')],
    onFetch: (url) => {
      if (url !== 'dsh-session-status-hub/jobs') {
        return { ok: true, status: 200, json: () => Promise.resolve({ host: 'dsh-session-status-hub', projectionKey: 'hubTurnOutcome' }) }
      }
      if (mode.value === 'fail') return { ok: false, status: 500, json: () => Promise.resolve(null) }
      if (mode.value === 'empty') return { ok: true, status: 200, json: () => Promise.resolve({ ok: true, sessions: [] }) }
      return {
        ok: true,
        status: 200,
        json: () => Promise.resolve({ ok: true, sessions: [{ sessionId: 's1', jobs: [{ id: 'b1', label: 'npm test', status: 'running' }] }] }),
      }
    },
  })
  try {
    await settle()
    const api = globalThis.__DSH_SESSION_HUB__
    assert.deepEqual(api.getRunningJobs(), { s1: { count: 1, label: 'npm test' } })
    assert.equal(api.getRows().some((row) => row.state === 'jobs'), true)

    // 网络失败：青点保持，不让一次抖动把状态闪没。
    mode.value = 'fail'
    assert.deepEqual(await api.refreshJobs(), { s1: { count: 1, label: 'npm test' } })
    await settle()
    assert.equal(api.getRows().some((row) => row.state === 'jobs'), true)

    // 明确的空列表：任务都结束了，青点熄灭（行要等下一次观察刷新，settle 等 30ms 合并窗口）。
    mode.value = 'empty'
    assert.deepEqual(await api.refreshJobs(), {})
    await settle()
    assert.equal(api.getRows().some((row) => row.state === 'jobs'), false)
  } finally {
    harness.dispose()
    harness.restore()
  }
})

test('后台任务：宿主半是旧构建（unknown-action）时状态停用且不再轮询', async () => {
  const infos = []
  const originalInfo = console.info
  console.info = (...args) => { infos.push(args.join(' ')) }
  let jobsCalls = 0
  const harness = await createHarness({
    sessions: [sessionRow('s1')],
    onFetch: (url) => {
      if (url === 'dsh-session-status-hub/jobs') {
        jobsCalls += 1
        return { ok: false, status: 404, json: () => Promise.resolve({ error: 'unknown-action' }) }
      }
      return { ok: true, status: 200, json: () => Promise.resolve({ host: 'dsh-session-status-hub', projectionKey: 'hubTurnOutcome' }) }
    },
  })
  try {
    await settle()
    const api = globalThis.__DSH_SESSION_HUB__
    assert.deepEqual(api.getRunningJobs(), {})
    assert.equal(api.getRows().some((row) => row.state === 'jobs'), false)
    assert.equal(api.inspect().jobsRoute, 'unsupported')
    assert.match(infos.find((line) => line.includes('/jobs')) ?? '', /旧构建/)
    // 锁定后不再请求（诊断入口 refreshJobs 也直接短路）。
    const before = jobsCalls
    await api.refreshJobs()
    assert.equal(jobsCalls, before, '锁定降级后不再发 /jobs 请求')
  } finally {
    console.info = originalInfo
    harness.dispose()
    harness.restore()
  }
})
