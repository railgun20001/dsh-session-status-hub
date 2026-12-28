/**
 * 状态栏 React 组件单测（不依赖真实 React）。
 *
 * 用最小 React 桩执行 src/hub-ui.js 里的组件工厂，断言：
 *   - 四类既有状态与「未开始」草稿都渲染成对应的 chip 与中文短标签；
 *   - 空状态渲染「全部空闲」；
 *   - 点击 chip 会先确认报错、再打开对应会话；
 *   - 组件只使用官方标准 props（useSessions / useSessionStatus），不读 DOM。
 *
 * 运行：node --test test/hub-ui-test.mjs
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  DEFAULT_RECENT_ROWS,
  deriveHubRows,
  deriveRecentRows,
  failureKindOf,
  MAX_RECENT_ROWS,
  MIN_RECENT_ROWS,
  normalizeRecentRows,
  projectionOf,
  STATE_LABELS,
} from '../src/hub-model.js'
import { wheelScrollDelta } from '../src/hub-scroll.js'
import { computeTitlebarPlacement, measureTitlebarChrome } from '../src/hub-chrome.js'
import { HUB_STRINGS } from '../src/hub-strings.js'

const HERE = dirname(fileURLToPath(import.meta.url))
const SOURCE = readFileSync(join(HERE, '..', 'src', 'hub-ui.js'), 'utf8')

/**
 * 最小 React 桩：createElement 产出普通对象，hooks 直接求值。
 * @returns {object} React 桩。
 */
function reactStub() {
  return {
    createElement: (type, props, ...children) => ({
      type,
      props: props ?? {},
      children: children.flat(Infinity).filter((child) => child !== null && child !== undefined && child !== false),
    }),
    useSyncExternalStore: (_subscribe, getSnapshot) => getSnapshot(),
    useState: (initial) => [initial, () => {}],
    useRef: (initial) => ({ current: initial ?? null }),
    useEffect: () => {},
  }
}

/**
 * 会真的保存状态的 React 桩：`useState` 的 setter 触发一次重渲染。
 *
 * 只有「点组标题收起 / 展开」这类交互需要用这个桩；渲染断言的用例继续用 {@link reactStub}
 * 就够了。hook 顺序在两次渲染之间保持稳定（组件里 hooks 的调用顺序是固定的）。
 * @returns {{ React: object, mount: (Component: Function, props: object) => object, current: () => object }}
 *   React 桩、挂载函数与「取当前渲染结果」的函数。
 */
function statefulReact() {
  const states = new Map()
  let cursor = 0
  let component = null
  let currentProps = null
  let tree = null
  const renderNow = () => {
    cursor = 0
    tree = component(currentProps)
    return tree
  }
  const React = {
    createElement: (type, props, ...children) => ({
      type,
      props: props ?? {},
      children: children.flat(Infinity).filter((child) => child !== null && child !== undefined && child !== false),
    }),
    useSyncExternalStore: (_subscribe, getSnapshot) => getSnapshot(),
    useState: (initial) => {
      const slot = cursor
      cursor += 1
      if (!states.has(slot)) states.set(slot, initial)
      const set = (next) => {
        const previous = states.get(slot)
        states.set(slot, typeof next === 'function' ? next(previous) : next)
        renderNow()
      }
      return [states.get(slot), set]
    },
    useRef: (initial) => {
      const slot = cursor
      cursor += 1
      if (!states.has(slot)) states.set(slot, { current: initial ?? null })
      return states.get(slot)
    },
    useEffect: () => {},
  }
  return {
    React,
    mount: (Component, props) => {
      component = Component
      currentProps = props
      return renderNow()
    },
    current: () => tree,
  }
}

/**
 * 会真的执行 useEffect、并能给两个 ref 注入伪 DOM 节点的 React 桩。
 *
 * 用来验证「滚轮监听挂在不滚动的外层、读写的是内层滚动区」：组件挂载时 effect 立刻跑，
 * 捕获到的 wheel 处理器可以直接喂一个事件桩，断言 scrollLeft 的变化与 preventDefault。
 * @param {{ rail: object, scroller: object }} nodes 外层固定带与内层滚动区的伪 DOM 节点。
 * @returns {{ React: object, listeners: () => Array<object> }} React 桩与已注册监听的读取函数。
 */
function wheelReact({ rail, scroller }) {
  const registered = []
  const refs = [{ current: rail }, { current: scroller }]
  rail.addEventListener = (type, handler, options) => { registered.push({ type, handler, options }) }
  rail.removeEventListener = () => {}
  let cursor = 0
  return {
    React: {
      createElement: (type, props, ...children) => ({
        type,
        props: props ?? {},
        children: children.flat(Infinity).filter((child) => child !== null && child !== undefined && child !== false),
      }),
      useSyncExternalStore: (_subscribe, getSnapshot) => getSnapshot(),
      useState: (initial) => [initial, () => {}],
      useRef: () => {
        const slot = cursor
        cursor += 1
        return refs[slot]
      },
      // 挂载即执行：拿到传给 addEventListener 的处理器。
      useEffect: (effect) => { effect() },
    },
    listeners: () => registered,
  }
}
/**
 * 载入组件工厂。
 * @returns {Function} createSessionHubRail。
 */
function loadFactory() {
  // 组件里的可见文案来自 HUB_STRINGS（单一来源），滚轮折算来自 hub-scroll（纯逻辑），
  // 条数归一化来自 hub-model（纯逻辑），所以把它们作为自由变量注入——与 bundle 内联时的
  // 同一作用域等价。
  // eslint-disable-next-line no-new-func
  return new Function(
    'deriveHubRows', 'deriveRecentRows', 'wheelScrollDelta', 'STATE_LABELS', 'HUB_STRINGS',
    'DEFAULT_RECENT_ROWS', 'normalizeRecentRows', 'computeTitlebarPlacement', 'measureTitlebarChrome',
    `${SOURCE}\nreturn createSessionHubRail`,
  )(
    deriveHubRows,
    deriveRecentRows,
    wheelScrollDelta,
    STATE_LABELS,
    HUB_STRINGS,
    DEFAULT_RECENT_ROWS,
    normalizeRecentRows,
    computeTitlebarPlacement,
    measureTitlebarChrome,
  )
}

/**
 * 载入行悬停提示组件工厂。
 * @returns {Function} createSessionHubRowHint。
 */
function loadHintFactory() {
  // eslint-disable-next-line no-new-func
  return new Function('projectionOf', 'failureKindOf', 'HUB_STRINGS', `${SOURCE}\nreturn createSessionHubRowHint`)(
    projectionOf,
    failureKindOf,
    HUB_STRINGS,
  )
}

/**
 * 载入插件详情页设置区块工厂。
 * @returns {Function} createHubSettingsPanel。
 */
function loadSettingsFactory() {
  // 条数下拉读的是模型层的默认值与归一化（与 bundle 内联时的同一作用域等价）。
  // eslint-disable-next-line no-new-func
  return new Function(
    'HUB_STRINGS', 'DEFAULT_RECENT_ROWS', 'normalizeRecentRows',
    `${SOURCE}\nreturn createHubSettingsPanel`,
  )(HUB_STRINGS, DEFAULT_RECENT_ROWS, normalizeRecentRows)
}

/**
 * 按 bundle 的顺序把 hub-ui 与 hub-slots 拼进同一个作用域，加载 `registerHubSlots`。
 *
 * 这是**接线层**测试用的加载器：只有真的走一遍「registerHubSlots 注册 → 插槽组件被渲染」，
 * 才能抓住「组件新增了一个依赖、插槽却忘了传」这类缝隙（0.5.x 的 jobs 青点就是这么丢的）。
 * @param {object} ReactStub React 桩（hub-slots 里的 `require('react')` 会返回它）。
 * @returns {{ registerHubSlots: Function }} 插槽注册函数。
 */
function loadSlotsFactory(ReactStub) {
  const slotsSource = readFileSync(join(HERE, '..', 'src', 'hub-slots.js'), 'utf8')
    // 与 build/bundle.mjs 的内联规则一致：剥掉 export 前缀（bundle 里它们同处一个作用域）。
    .replace(/^export\s+/gm, '')
  // eslint-disable-next-line no-new-func
  return new Function(
    'require', 'deriveHubRows', 'deriveRecentRows', 'wheelScrollDelta', 'STATE_LABELS', 'HUB_STRINGS',
    'DEFAULT_RECENT_ROWS', 'normalizeRecentRows', 'computeTitlebarPlacement', 'measureTitlebarChrome',
    `${SOURCE}\n${slotsSource}\nreturn { registerHubSlots, createSessionHubRail }`,
  )(
    () => ReactStub,
    deriveHubRows,
    deriveRecentRows,
    wheelScrollDelta,
    STATE_LABELS,
    HUB_STRINGS,
    DEFAULT_RECENT_ROWS,
    normalizeRecentRows,
    computeTitlebarPlacement,
    measureTitlebarChrome,
  )
}

/**
 * 造一个快照仓库桩。
 * @param {object} value 快照值。
 * @returns {{ subscribe: () => () => void, getSnapshot: () => object }} 仓库。
 */
function storeOf(value) {
  return { subscribe: () => () => {}, getSnapshot: () => value }
}

/**
 * 找到第一个满足条件的节点。
 * @param {object} node 根节点。
 * @param {(node: object) => boolean} predicate 条件。
 * @returns {object|undefined} 节点。
 */
function findNode(node, predicate) {
  if (node === null || typeof node !== 'object') return undefined
  if (predicate(node)) return node
  for (const child of node.children ?? []) {
    const found = findNode(child, predicate)
    if (found !== undefined) return found
  }
  return undefined
}

/**
 * 收集节点树里的全部文本。
 * @param {object} node 根节点。
 * @returns {string[]} 文本片段。
 */
function collectText(node) {
  if (node === null || node === undefined) return []
  if (typeof node === 'string' || typeof node === 'number') return [String(node)]
  if (Array.isArray(node)) return node.flatMap((child) => collectText(child))
  return (node.children ?? []).flatMap((child) => collectText(child))
}

/**
 * 收集满足条件的全部节点（按出现顺序）。
 * @param {object} node 根节点。
 * @param {(node: object) => boolean} predicate 条件。
 * @returns {object[]} 节点列表。
 */
function findAll(node, predicate) {
  if (node === null || typeof node !== 'object') return []
  const hit = predicate(node) ? [node] : []
  for (const child of node.children ?? []) hit.push(...findAll(child, predicate))
  return hit
}

/**
 * 收集某个 class 的 chip。
 * @param {object} tree 组件树。
 * @param {string} modifier chip 的修饰类名（如 `dsh-hub__chip--recent`）。
 * @returns {object[]} chip 节点。
 */
function chipsOf(tree, modifier) {
  return findAll(tree, (node) => typeof node.props?.className === 'string'
    && node.props.className.includes(modifier))
}

/**
 * 取一组 chip 的标题（渲染出来的可见文本）。
 * @param {object[]} chips chip 节点。
 * @returns {string[]} 每条的标题文本。
 */
function titlesOf(chips) {
  return chips.map((chip) => collectText(chip).join(''))
}

/**
 * 造一个会话行。
 * @param {string} id 会话 id。
 * @param {object} [patch] 覆盖字段。
 * @returns {object} 会话行。
 */
function row(id, patch = {}) {
  return { id, displayTitle: `会话 ${id}`, title: `会话 ${id}`, running: false, blank: false, updatedAt: 1, ...patch }
}

test('四类状态渲染成 chip，空状态渲染「全部空闲」', () => {
  const Rail = loadFactory()(reactStub(), {
    openSession: () => {},
    ackError: () => {},
    acks: { subscribe: () => () => {}, getSnapshot: () => ({}) },
  })
  const list = {
    byId: {
      a: row('a', { running: true }),
      b: row('b'),
      c: row('c'),
      d: row('d'),
    },
    projectionsBySession: {
      b: { values: { hubTurnOutcome: { outcome: 'error', seq: 3, turn: 1, time: 1, code: null, message: null } } },
      c: { values: { hubTurnOutcome: null } },
      d: { values: { hubTurnOutcome: null } },
    },
  }
  const statuses = new Map([
    ['a', { pendingInteraction: { kind: 'question' } }],
    ['d', { completionUnread: true }],
  ])
  const tree = Rail({
    useSessions: (selector) => selector(list),
    useSessionStatus: (selector) => selector(statuses),
  })
  const text = collectText(tree).join('|')
  assert.match(text, /会话/)
  assert.match(text, /等待回答/)
  assert.match(text, /报错/)
  assert.match(text, /待查看/)
  assert.doesNotMatch(text, /全部空闲/)

  const empty = Rail({
    useSessions: (selector) => selector({ byId: {}, projectionsBySession: {} }),
    useSessionStatus: (selector) => selector(new Map()),
  })
  assert.match(collectText(empty).join('|'), /全部空闲/)
})

test('点击 chip：先确认该条目的报错 seq，再打开会话', () => {
  const opened = []
  const acked = []
  const Rail = loadFactory()(reactStub(), {
    openSession: (id, options) => opened.push([id, options]),
    ackError: (id, seq) => acked.push([id, seq]),
    acks: { subscribe: () => () => {}, getSnapshot: () => ({}) },
  })
  const list = {
    byId: { s1: row('s1') },
    projectionsBySession: {
      s1: { values: { hubTurnOutcome: { outcome: 'error', seq: 7, turn: 1, time: 1, code: null, message: null } } },
    },
  }
  const tree = Rail({
    useSessions: (selector) => selector(list),
    useSessionStatus: (selector) => selector(new Map()),
  })
  const chip = findNode(tree, (node) => typeof node.props?.className === 'string'
    && node.props.className.includes('dsh-hub__chip--error'))
  assert.ok(chip !== undefined, '应当渲染报错 chip')
  chip.props.onClick()
  assert.deepEqual(acked, [['s1', 7]])
  assert.deepEqual(opened, [['s1', { raise: false }]])
})

test('已确认的报错不再渲染 chip', () => {
  const Rail = loadFactory()(reactStub(), {
    openSession: () => {},
    ackError: () => {},
    acks: { subscribe: () => () => {}, getSnapshot: () => ({ s1: 7 }) },
  })
  const list = {
    byId: { s1: row('s1') },
    projectionsBySession: {
      s1: { values: { hubTurnOutcome: { outcome: 'error', seq: 7, turn: 1, time: 1, code: null, message: null } } },
    },
  }
  const tree = Rail({
    useSessions: (selector) => selector(list),
    useSessionStatus: (selector) => selector(new Map()),
  })
  assert.equal(findNode(tree, (node) => typeof node.props?.className === 'string'
    && node.props.className.includes('dsh-hub__chip--error')), undefined)
  assert.match(collectText(tree).join('|'), /全部空闲/)
})

test('行悬停提示：只在有未确认失败时出现，区分失败与中断', () => {
  const Hint = loadHintFactory()(reactStub(), {
    acks: { subscribe: () => () => {}, getSnapshot: () => ({}) },
  })
  const list = {
    byId: { bad: row('bad'), broken: row('broken'), ok: row('ok') },
    projectionsBySession: {
      bad: { values: { hubTurnOutcome: { outcome: 'error', seq: 5, turn: 1, time: 1, code: 'rate-limit', message: 'too many' } } },
      broken: { values: { hubTurnOutcome: { outcome: 'interrupted', seq: 6, turn: 1, time: 1, code: null, message: null } } },
      ok: { values: { hubTurnOutcome: { outcome: 'completed', seq: 7, turn: 1, time: 1, code: null, message: null } } },
    },
  }
  const useSessions = (selector) => selector(list)

  const failed = Hint({ sessionId: 'bad', useSessions })
  assert.match(collectText(failed).join('|'), /本轮失败/)
  assert.match(collectText(failed).join('|'), /rate-limit/)

  const interrupted = Hint({ sessionId: 'broken', useSessions })
  assert.match(collectText(interrupted).join('|'), /本轮中断/)

  // 正常完成的会话不显示提示（否则绿点旁边会多出一条假警报）。
  assert.equal(Hint({ sessionId: 'ok', useSessions }), null)
  // 没有 sessionId 时不渲染。
  assert.equal(Hint({ useSessions }), null)

  // 已确认的失败不再提示。
  const HintAcked = loadHintFactory()(reactStub(), {
    acks: { subscribe: () => () => {}, getSnapshot: () => ({ bad: 5 }) },
  })
  assert.equal(HintAcked({ sessionId: 'bad', useSessions }), null)
})

test('「后台完成」记账也会渲染成「待查看」chip（官方 completionUnread 覆盖不到主视图）', () => {
  const unreadStore = {
    subscribe: () => () => {},
    getSnapshot: () => ({ s1: 12 }),
  }
  const Rail = loadFactory()(reactStub(), {
    openSession: () => {},
    ackError: () => {},
    acks: { subscribe: () => () => {}, getSnapshot: () => ({}) },
    unread: unreadStore,
  })
  const list = {
    // 主视图会话：官方永远不会给它置 completionUnread。
    byId: { s1: row('s1', { retainedBy: { mainView: 1 } }) },
    projectionsBySession: {
      s1: { values: { hubTurnOutcome: { outcome: 'completed', seq: 12, turn: 1, time: 1, code: null, message: null } } },
    },
  }
  const tree = Rail({
    useSessions: (selector) => selector(list),
    useSessionStatus: (selector) => selector(new Map([['s1', { completionUnread: false }]])),
  })
  const chip = findNode(tree, (node) => typeof node.props?.className === 'string'
    && node.props.className.includes('dsh-hub__chip--unread'))
  assert.ok(chip !== undefined, '应当渲染待查看 chip')
  assert.match(collectText(tree).join('|'), /待查看/)

  // 没有注入 unread 仓库（旧接线 / 测试）时组件照常工作，只是没有补记的绿点。
  const RailWithoutUnread = loadFactory()(reactStub(), {
    openSession: () => {},
    ackError: () => {},
    acks: { subscribe: () => () => {}, getSnapshot: () => ({}) },
  })
  const plain = RailWithoutUnread({
    useSessions: (selector) => selector(list),
    useSessionStatus: (selector) => selector(new Map([['s1', { completionUnread: false }]])),
  })
  assert.match(collectText(plain).join('|'), /全部空闲/)
})

test('有未发送草稿的会话渲染成灰色「未开始」chip', () => {
  const draftStore = {
    subscribe: () => () => {},
    getSnapshot: () => ({ s1: { chars: 6 } }),
  }
  const Rail = loadFactory()(reactStub(), {
    openSession: () => {},
    ackError: () => {},
    acks: { subscribe: () => () => {}, getSnapshot: () => ({}) },
    drafts: draftStore,
  })
  const list = {
    byId: { s1: row('s1') },
    projectionsBySession: { s1: { values: { hubTurnOutcome: null } } },
  }
  const tree = Rail({
    useSessions: (selector) => selector(list),
    useSessionStatus: (selector) => selector(new Map([['s1', { running: false }]])),
  })
  const chip = findNode(tree, (node) => typeof node.props?.className === 'string'
    && node.props.className.includes('dsh-hub__chip--draft'))
  assert.ok(chip !== undefined, '应当渲染未开始 chip')
  assert.match(collectText(tree).join('|'), /未开始/)
  // 灰色点复用主题的中性色（与官方空闲点同色），不给它安排任何强调色。
  const style = tree.children[0].children[0]
  assert.match(style, /\.dsh-hub__chip--draft \.dsh-hub__dot\{background:var\(--dsw-alias-label-tertiary\)\}/)
})

test('组标题是开关：点「状态会话」整组收起再展开，chevron 与 aria-expanded 同步', () => {
  const harness = statefulReact()
  const Rail = loadFactory()(harness.React, {
    openSession: () => {},
    ackError: () => {},
    acks: { subscribe: () => () => {}, getSnapshot: () => ({}) },
  })
  const list = {
    byId: { s1: row('s1', { running: true, updatedAt: 10 }) },
    projectionsBySession: {},
  }
  const tree = harness.mount(Rail, {
    useSessions: (selector) => selector(list),
    useSessionStatus: (selector) => selector(new Map()),
  })

  const toggle = findNode(tree, (node) => node.props?.['data-dsh-hub-group-toggle'] === 'status')
  assert.ok(toggle !== undefined, '组标题应当是按钮（data-dsh-hub-group-toggle="status"）')
  assert.equal(toggle.props['aria-expanded'], true)
  assert.match(toggle.props.className, /dsh-hub__labelbtn/)
  assert.doesNotMatch(toggle.props.className, /dsh-hub__labelbtn--collapsed/)
  assert.equal(toggle.props.title, '收起状态会话')
  assert.equal(chipsOf(tree, 'dsh-hub__chip--running').length, 1)

  toggle.props.onClick()
  const collapsedTree = harness.current()
  const collapsed = findNode(collapsedTree, (node) => node.props?.['data-dsh-hub-group-toggle'] === 'status')
  assert.equal(collapsed.props['aria-expanded'], false)
  assert.match(collapsed.props.className, /dsh-hub__labelbtn--collapsed/)
  assert.equal(collapsed.props.title, '展开状态会话')
  assert.deepEqual(chipsOf(collapsedTree, 'dsh-hub__chip'), [], '收起后一条 chip 都不渲染')
  // 收起时标题后面用小号灰字补上「还有几条」，折起来也不丢信息。
  const count = findNode(collapsedTree, (node) => node.props?.className === 'dsh-hub__count')
  assert.deepEqual(count.children, ['1'])
  assert.doesNotMatch(collectText(collapsedTree).join('|'), /全部空闲/)

  collapsed.props.onClick()
  assert.equal(chipsOf(harness.current(), 'dsh-hub__chip--running').length, 1, '再点一次恢复展开')
})

test('点「最近会话」标题只收起该组：标题留着、条目消失，状态组不受影响', () => {
  const harness = statefulReact()
  const Rail = loadFactory()(harness.React, {
    openSession: () => {},
    ackError: () => {},
    acks: { subscribe: () => () => {}, getSnapshot: () => ({}) },
  })
  const list = {
    byId: { active: row('active', { running: true, updatedAt: 20 }), idle: row('idle', { updatedAt: 10 }) },
    projectionsBySession: {},
  }
  const tree = harness.mount(Rail, {
    useSessions: (selector) => selector(list),
    useSessionStatus: (selector) => selector(new Map()),
  })
  assert.deepEqual(titlesOf(chipsOf(tree, 'dsh-hub__chip--recent')), ['会话 idle'])

  const toggle = findNode(tree, (node) => node.props?.['data-dsh-hub-group-toggle'] === 'recent')
  assert.ok(toggle !== undefined, '最近会话组标题也应当是开关')
  toggle.props.onClick()

  const collapsedTree = harness.current()
  assert.deepEqual(chipsOf(collapsedTree, 'dsh-hub__chip--recent'), [])
  assert.match(collectText(collapsedTree).join('|'), /最近会话/, '收起只是藏条目，标题还在')
  // 状态组完全不受影响。
  assert.equal(chipsOf(collapsedTree, 'dsh-hub__chip--running').length, 1)
})

test('组标题按钮有可点的视觉线索：cursor / hover 底色 / chevron 转向过渡', () => {
  const Rail = loadFactory()(reactStub(), {
    openSession: () => {},
    ackError: () => {},
    acks: { subscribe: () => () => {}, getSnapshot: () => ({}) },
  })
  const tree = Rail({
    useSessions: (selector) => selector({ byId: { s1: row('s1', { running: true }) }, projectionsBySession: {} }),
    useSessionStatus: (selector) => selector(new Map()),
  })
  const css = tree.children[0].children[0]
  // 没有 cursor:pointer 用户就不会去点标题；没有 hover 态就不知道能点。
  assert.match(css, /\.dsh-hub__labelbtn\{[^}]*cursor:pointer/)
  assert.match(css, /\.dsh-hub__labelbtn:hover\{[^}]*background:var\(--dsw-alias-bg-layer-2\)/)
  assert.match(css, /\.dsh-hub__labelbtn:focus-visible\{/)
  // 图标转向：展开朝下，收起旋转 -90° → 朝右，带 transition 让它是「转动」而不是跳变。
  assert.match(css, /\.dsh-hub__chevron\{[^}]*transition:transform/)
  assert.match(css, /\.dsh-hub__labelbtn--collapsed \.dsh-hub__chevron\{transform:rotate\(-90deg\)\}/)
  // chevron 是自绘 SVG（不依赖图标库 / 字体）。
  const chevron = findNode(tree, (node) => node.type === 'svg')
  assert.ok(chevron !== undefined, '标题里应当有 chevron 图标')
  assert.equal(chevron.props['aria-hidden'], 'true')
})

test('chrome 变体带 fixed 顶栏类与菜单偏移 CSS', () => {
  const factory = loadFactory()
  const Rail = factory(reactStub(), {
    openSession: () => {},
    ackError: () => {},
    acks: { subscribe: () => () => {}, getSnapshot: () => ({}) },
  }, 'chrome')
  const list = { byId: { s1: row('s1', { running: true }) }, projectionsBySession: {} }
  const tree = Rail({
    useSessions: (selector) => selector(list),
    useSessionStatus: (selector) => selector(new Map()),
  })
  assert.match(tree.props.className, /dsh-hub--chrome/)
  const style = tree.children[0]
  assert.match(style.children[0], /position:fixed/)
  // 写死的菜单偏移只作为兜底；正常运行时由 hub-chrome 测量的两个自定义属性覆盖。
  assert.match(style.children[0], /--dsh-windows-menu-start/)
  assert.match(style.children[0], /var\(--dsh-hub-chrome-left,calc\(var\(--dsh-windows-menu-start,48px\) \+ 108px\)\)/)
  assert.match(style.children[0], /var\(--dsh-hub-chrome-max-width,calc\(100vw - 460px\)\)/)
})

test('「状态会话」组之后追加「最近会话」组：最多 10 个、不与状态组重复', () => {
  const Rail = loadFactory()(reactStub(), {
    openSession: () => {},
    ackError: () => {},
    acks: { subscribe: () => () => {}, getSnapshot: () => ({}) },
  })
  // r1 在等你回答（进状态组）；r2..r9 空闲，更新时间依次递减。
  const byId = { r1: row('r1', { updatedAt: 900 }) }
  for (let index = 2; index <= 9; index += 1) {
    byId[`r${index}`] = row(`r${index}`, { updatedAt: 900 - index * 10 })
  }
  const list = { byId, projectionsBySession: {} }
  const tree = Rail({
    useSessions: (selector) => selector(list),
    useSessionStatus: (selector) => selector(new Map([['r1', { pendingInteraction: { kind: 'question' } }]])),
  })

  const text = collectText(tree).join('|')
  assert.match(text, /状态会话/)
  assert.match(text, /最近会话/)
  // 组标题顺序：状态会话在前，最近会话在后（追加在同一行末尾）。
  assert.ok(
    text.indexOf(HUB_STRINGS.zh.label) < text.indexOf(HUB_STRINGS.zh['recent.label']),
    '最近会话组必须排在状态会话组之后',
  )

  // 与状态组同款：默认 3 条，其余收在 +N 里（模型层默认最多给 10 条，这里正好 8 个空闲会话）。
  const recent = chipsOf(tree, 'dsh-hub__chip--recent')
  assert.equal(recent.length, 3, '最近会话默认只显示 3 条')
  // 状态组里的 r1 不会在最近会话里重复出现；剩下按更新时间倒序。
  assert.deepEqual(titlesOf(recent), ['会话 r2', '会话 r3', '会话 r4'])
  assert.deepEqual(titlesOf(chipsOf(tree, 'dsh-hub__chip--answer')), ['会话 r1等待回答'])
  const moreRecent = findNode(tree, (node) => node.props?.className === 'dsh-hub__more'
    && node.props?.title === '还有 5 个最近会话')
  assert.ok(moreRecent !== undefined, '还有 5 条时应当渲染 +5')
  assert.deepEqual(moreRecent.children, ['+5'])

  // 最近会话组带自己的无障碍标签，读屏能把两组分开（组里共 8 条，展开后可全部看到）。
  const recentGroup = findNode(tree, (node) => typeof node.props?.className === 'string'
    && node.props.className.includes('dsh-hub__group--recent'))
  assert.ok(recentGroup !== undefined, '应当渲染最近会话组容器')
  assert.equal(recentGroup.props.role, 'group')
  assert.equal(recentGroup.props['aria-label'], '最近会话：8 个')
})

test('最近会话点 +N 展开到全部 8 条，再点「收起」回到 3 条', () => {
  const harness = statefulReact()
  const Rail = loadFactory()(harness.React, {
    openSession: () => {},
    ackError: () => {},
    acks: { subscribe: () => () => {}, getSnapshot: () => ({}) },
  })
  const byId = {}
  for (let index = 1; index <= 8; index += 1) {
    byId[`r${index}`] = row(`r${index}`, { updatedAt: 900 - index * 10 })
  }
  const tree = harness.mount(Rail, {
    useSessions: (selector) => selector({ byId, projectionsBySession: {} }),
    useSessionStatus: (selector) => selector(new Map()),
  })
  assert.equal(chipsOf(tree, 'dsh-hub__chip--recent').length, 3, '默认 3 条')

  const more = findNode(tree, (node) => node.props?.className === 'dsh-hub__more')
  assert.deepEqual(more.children, ['+5'], '默认上限 10 条，8 个空闲会话因此 +5')
  more.props.onClick()
  const expandedTree = harness.current()
  assert.deepEqual(titlesOf(chipsOf(expandedTree, 'dsh-hub__chip--recent')), [
    '会话 r1', '会话 r2', '会话 r3', '会话 r4', '会话 r5', '会话 r6', '会话 r7', '会话 r8',
  ])
  const collapse = findNode(expandedTree, (node) => node.props?.className === 'dsh-hub__more')
  assert.deepEqual(collapse.children, ['收起'])
  collapse.props.onClick()
  assert.equal(chipsOf(harness.current(), 'dsh-hub__chip--recent').length, 3, '收起后回到默认 3 条')
})

test('滚轮只滚内层 chip 区：外层固定带不滚，‹ › 按钮永远钉在最左', () => {
  const Rail = loadFactory()(reactStub(), {
    openSession: () => {},
    ackError: () => {},
    acks: { subscribe: () => () => {}, getSnapshot: () => ({}) },
  })
  // 边界情况由模型层纯函数保证（见 hub-scroll-test）。
  assert.equal(wheelScrollDelta({ deltaY: 120, scrollWidth: 600, clientWidth: 600, scrollLeft: 0 }), 0)
  assert.equal(wheelScrollDelta({ deltaY: 120, scrollWidth: 900, clientWidth: 600, scrollLeft: 100 }), 120)

  const tree = Rail({
    useSessions: (selector) => selector({ byId: { s1: row('s1', { running: true }) }, projectionsBySession: {} }),
    useSessionStatus: (selector) => selector(new Map()),
  })
  // 外层固定带本身不滚动；内层才是 overflow-x:auto 的 chip 区。
  const css = tree.children[0].children[0]
  assert.match(css, /\.dsh-hub\{[^}]*display:flex/)
  assert.doesNotMatch(css, /\.dsh-hub\{[^}]*overflow-x/)
  assert.match(css, /\.dsh-hub__scroller\{[^}]*overflow-x:auto/)
  assert.match(css, /\.dsh-hub__scroller\{[^}]*min-width:0/)

  const railChildren = tree.children.filter((child) => child?.props?.className !== undefined)
  assert.equal(railChildren.length, 2, '外层只放常驻导航 + 一个可滚的 chip 区')
  assert.match(railChildren[0].props.className, /dsh-hub__navgroup/, '‹ › 挂在不滚动的外层')
  assert.match(railChildren[1].props.className, /dsh-hub__scroller/, 'chip 区是可滚的内层')
  const back = findNode(railChildren[0], (node) => node.props?.['data-dsh-hub-nav'] === 'back')
  assert.ok(back !== undefined, '后退按钮在外层，横滚不会被带走')
  assert.equal(findNode(railChildren[1], (node) => node.props?.['data-dsh-hub-nav'] === 'back'), undefined,
    '滚动区里不该再有导航按钮')
  // 两组条目、状态栏的 data 属性与滚轮监听 ref 各就各位。
  const scrollerChildren = railChildren[1].children.filter((child) => child?.props?.className !== undefined)
  assert.match(scrollerChildren[0].props.className, /dsh-hub__group--status/)
  assert.equal(tree.props['data-dsh-session-status-hub'], 'header')
  assert.equal(typeof tree.props.ref, 'object', '滚轮监听挂在外层 ref 上')
  assert.equal(typeof railChildren[1].props.ref, 'object', '滚动量读 / 写的是内层 ref')
})

test('滚轮事件：监听挂外层但改的是内层 scrollLeft，并阻止外层跟随滚动', () => {
  let prevented = 0
  const rail = {}
  const scroller = { scrollWidth: 900, clientWidth: 600, scrollLeft: 100 }
  const harness = wheelReact({ rail, scroller })
  const Rail = loadFactory()(harness.React, {
    openSession: () => {},
    ackError: () => {},
    acks: { subscribe: () => () => {}, getSnapshot: () => ({}) },
  })
  Rail({
    useSessions: (selector) => selector({ byId: { s1: row('s1', { running: true }) }, projectionsBySession: {} }),
    useSessionStatus: (selector) => selector(new Map()),
  })
  const wheel = harness.listeners().find((entry) => entry.type === 'wheel')
  assert.ok(wheel !== undefined, '应当在外层注册 wheel 监听')
  assert.deepEqual(wheel.options, { passive: false }, '必须是非被动监听才拿得到 preventDefault')
  wheel.handler({
    deltaX: 0,
    deltaY: 120,
    deltaMode: 0,
    preventDefault: () => { prevented += 1 },
  })
  assert.equal(scroller.scrollLeft, 220, '纵向滚轮折算到内层 scrollLeft')
  assert.equal(prevented, 1, '已经吃掉事件，外层不该再跟着滚')
  assert.equal(rail.scrollLeft, undefined, '外层固定带压根没有滚动位置')
})

test('滚轮到头 / 横向意图时不碰事件：外层固定带照常把事件让出去', () => {
  let prevented = 0
  const rail = {}
  const scroller = { scrollWidth: 900, clientWidth: 600, scrollLeft: 300 }
  const harness = wheelReact({ rail, scroller })
  const Rail = loadFactory()(harness.React, {
    openSession: () => {},
    ackError: () => {},
    acks: { subscribe: () => () => {}, getSnapshot: () => ({}) },
  })
  Rail({
    useSessions: (selector) => selector({ byId: {}, projectionsBySession: {} }),
    useSessionStatus: (selector) => selector(new Map()),
  })
  const wheel = harness.listeners().find((entry) => entry.type === 'wheel')
  const event = (patch) => ({
    deltaX: 0,
    deltaY: 0,
    deltaMode: 0,
    preventDefault: () => { prevented += 1 },
    ...patch,
  })
  wheel.handler(event({ deltaY: 120 })) // 已滚到最右边界
  wheel.handler(event({ deltaX: 120, deltaY: 90 })) // 触控板横向意图
  wheel.handler(event({ deltaY: -120, deltaX: 0 })) // 向上滚：确实要滚，这一条会被吃掉
  assert.equal(scroller.scrollLeft, 180)
  assert.equal(prevented, 1)
})

test('已归档会话不显示：组件从 useWorkspaces 的 archivedSessionIds 过滤两组', () => {
  const Rail = loadFactory()(reactStub(), {
    openSession: () => {},
    ackError: () => {},
    acks: { subscribe: () => () => {}, getSnapshot: () => ({}) },
  })
  const list = {
    byId: {
      live: row('live', { running: true, updatedAt: 50 }),
      archived: row('archived', { updatedAt: 40 }),
    },
    projectionsBySession: {},
  }
  const useWorkspaces = (selector) => selector({ items: [], archivedSessionIds: ['archived'], pinnedSessionIds: [] })

  const filtered = Rail({
    useSessions: (selector) => selector(list),
    useSessionStatus: (selector) => selector(new Map()),
    useWorkspaces,
  })
  assert.match(collectText(filtered).join('|'), /会话 live/)
  assert.doesNotMatch(collectText(filtered).join('|'), /会话 archived/)

  // 拿不到 useWorkspaces（旧宿主 / 独立插槽）时不做归档过滤，但组件必须照常渲染。
  const unfiltered = Rail({
    useSessions: (selector) => selector(list),
    useSessionStatus: (selector) => selector(new Map()),
  })
  const text = collectText(unfiltered).join('|')
  assert.match(text, /会话 live/)
  assert.match(text, /会话 archived/)
})

test('点击「最近会话」chip 只跳转，不去确认报错；没有可回头的会话时不渲染该组', () => {
  const opened = []
  const acked = []
  const Rail = loadFactory()(reactStub(), {
    openSession: (id, options) => opened.push([id, options]),
    ackError: (id, seq) => acked.push([id, seq]),
    acks: { subscribe: () => () => {}, getSnapshot: () => ({}) },
  })

  const list = {
    byId: { active: row('active', { running: true, updatedAt: 50 }), old: row('old', { updatedAt: 10 }) },
    projectionsBySession: {},
  }
  const tree = Rail({
    useSessions: (selector) => selector(list),
    useSessionStatus: (selector) => selector(new Map()),
  })
  const recent = chipsOf(tree, 'dsh-hub__chip--recent')
  assert.deepEqual(titlesOf(recent), ['会话 old'])
  recent[0].props.onClick()
  assert.deepEqual(opened, [['old', { raise: false }]])
  assert.deepEqual(acked, [], '最近会话没有状态可确认')

  // 所有会话都在状态组里时（这里只有一个运行中会话），最近会话组整体不渲染。
  const onlyStatus = Rail({
    useSessions: (selector) => selector({ byId: { active: row('active', { running: true }) }, projectionsBySession: {} }),
    useSessionStatus: (selector) => selector(new Map()),
  })
  assert.deepEqual(chipsOf(onlyStatus, 'dsh-hub__chip--recent'), [])
  assert.doesNotMatch(collectText(onlyStatus).join('|'), /最近会话/)
  // 空白「新会话」占位行不会跑到最近会话里变成一串同名条目。
  const withBlank = Rail({
    useSessions: (selector) => selector({
      byId: { blank: row('blank', { blank: true }) },
      projectionsBySession: {},
    }),
    useSessionStatus: (selector) => selector(new Map()),
  })
  assert.deepEqual(chipsOf(withBlank, 'dsh-hub__chip--recent'), [])
  assert.match(collectText(withBlank).join('|'), /全部空闲/)
})

test('「状态会话」前面有前进 / 后退按钮：位置在前、无历史时置灰禁用', () => {
  const Rail = loadFactory()(reactStub(), {
    openSession: () => {},
    ackError: () => {},
    acks: { subscribe: () => () => {}, getSnapshot: () => ({}) },
    // 历史只有一条（当前会话），两个方向都没有可去的地方。
    history: { subscribe: () => () => {}, getSnapshot: () => ({ entries: ['s1'], index: 0, canBack: false, canForward: false }) },
    goBack: () => true,
    goForward: () => true,
  })
  const tree = Rail({
    useSessions: (selector) => selector({ byId: { s1: row('s1', { running: true }) }, projectionsBySession: {} }),
    useSessionStatus: (selector) => selector(new Map()),
  })

  const back = findNode(tree, (node) => node.props?.['data-dsh-hub-nav'] === 'back')
  const forward = findNode(tree, (node) => node.props?.['data-dsh-hub-nav'] === 'forward')
  assert.ok(back !== undefined, '应当渲染后退按钮')
  assert.ok(forward !== undefined, '应当渲染前进按钮')
  assert.equal(back.props.disabled, true)
  assert.equal(forward.props.disabled, true)
  assert.equal(back.props.title, '后退会话')
  assert.equal(forward.props.title, '前进会话')
  // 图标是自绘 SVG，不依赖图标库 / 字体。
  assert.equal(findNode(back, (node) => node.type === 'svg').props['aria-hidden'], 'true')

  // 位置：‹ › 是不滚动外层的第一个孩子，状态会话组是滚动区里的第一个组。
  const railChildren = tree.children.filter((child) => child?.props?.className !== undefined)
  assert.match(railChildren[0].props.className, /dsh-hub__navgroup/)
  assert.match(railChildren[1].props.className, /dsh-hub__scroller/)
  assert.match(railChildren[1].children[0].props.className, /dsh-hub__group--status/)
})

test('有历史时点 ‹ › 会分别调用 goBack / goForward，且不去确认任何状态', () => {
  const calls = []
  const acked = []
  const Rail = loadFactory()(reactStub(), {
    openSession: () => {},
    ackError: (id, seq) => acked.push([id, seq]),
    acks: { subscribe: () => () => {}, getSnapshot: () => ({}) },
    history: { subscribe: () => () => {}, getSnapshot: () => ({ entries: ['a', 'b', 'c'], index: 1, canBack: true, canForward: true }) },
    goBack: () => { calls.push('back'); return true },
    goForward: () => { calls.push('forward'); return true },
  })
  const tree = Rail({
    useSessions: (selector) => selector({ byId: { b: row('b') }, projectionsBySession: {} }),
    useSessionStatus: (selector) => selector(new Map()),
  })

  const back = findNode(tree, (node) => node.props?.['data-dsh-hub-nav'] === 'back')
  const forward = findNode(tree, (node) => node.props?.['data-dsh-hub-nav'] === 'forward')
  assert.equal(back.props.disabled, false)
  assert.equal(forward.props.disabled, false)
  back.props.onClick()
  forward.props.onClick()
  assert.deepEqual(calls, ['back', 'forward'])
  assert.deepEqual(acked, [], '导航按钮是纯跳转，不确认任何状态')
})

test('没有注入历史仓库与动作时按钮照常渲染但不可点（不会报错）', () => {
  const Rail = loadFactory()(reactStub(), {
    openSession: () => {},
    ackError: () => {},
    acks: { subscribe: () => () => {}, getSnapshot: () => ({}) },
  })
  const tree = Rail({
    useSessions: (selector) => selector({ byId: { s1: row('s1') }, projectionsBySession: {} }),
    useSessionStatus: (selector) => selector(new Map()),
  })
  const back = findNode(tree, (node) => node.props?.['data-dsh-hub-nav'] === 'back')
  assert.ok(back !== undefined)
  assert.equal(back.props.disabled, true)
  assert.equal(back.props.onClick, undefined)
})

test('导航按钮的视觉线索：hover 底色、focus 描边、禁用态降透明度', () => {
  const Rail = loadFactory()(reactStub(), {
    openSession: () => {},
    ackError: () => {},
    acks: { subscribe: () => () => {}, getSnapshot: () => ({}) },
  })
  const tree = Rail({
    useSessions: (selector) => selector({ byId: {}, projectionsBySession: {} }),
    useSessionStatus: (selector) => selector(new Map()),
  })
  const css = tree.children[0].children[0]
  assert.match(css, /\.dsh-hub__navbtn\{[^}]*cursor:pointer/)
  assert.match(css, /\.dsh-hub__navbtn:hover:not\(:disabled\)\{[^}]*background:var\(--dsw-alias-bg-layer-2\)/)
  assert.match(css, /\.dsh-hub__navbtn:focus-visible\{/)
  assert.match(css, /\.dsh-hub__navbtn:disabled\{[^}]*opacity:/)
})

test('设置里关掉「最近会话」：状态栏只剩状态会话组，导航按钮照常', () => {
  const Rail = loadFactory()(reactStub(), {
    openSession: () => {},
    ackError: () => {},
    acks: { subscribe: () => () => {}, getSnapshot: () => ({}) },
    settings: { subscribe: () => () => {}, getSnapshot: () => ({ showRecentSessions: false }) },
  })
  const list = {
    byId: { active: row('active', { running: true, updatedAt: 50 }), idle: row('idle', { updatedAt: 10 }) },
    projectionsBySession: {},
  }
  const tree = Rail({
    useSessions: (selector) => selector(list),
    useSessionStatus: (selector) => selector(new Map()),
  })
  const text = collectText(tree).join('|')
  assert.match(text, /状态会话/)
  assert.doesNotMatch(text, /最近会话/, '关掉设置后不该再渲染这一组')
  assert.deepEqual(chipsOf(tree, 'dsh-hub__chip--recent'), [])
  // 状态组与导航按钮不受影响。
  assert.equal(chipsOf(tree, 'dsh-hub__chip--running').length, 1)
  assert.ok(findNode(tree, (node) => node.props?.['data-dsh-hub-nav'] === 'back') !== undefined)

  // 没有注入设置仓库时按默认渲染（显示最近会话）。
  const RailDefault = loadFactory()(reactStub(), {
    openSession: () => {},
    ackError: () => {},
    acks: { subscribe: () => () => {}, getSnapshot: () => ({}) },
  })
  const defaultTree = RailDefault({
    useSessions: (selector) => selector(list),
    useSessionStatus: (selector) => selector(new Map()),
  })
  assert.match(collectText(defaultTree).join('|'), /最近会话/)
})

test('详情页设置区块：默认勾选，取消勾选写入 showRecentSessions=false', () => {
  const calls = []
  const Settings = loadSettingsFactory()(reactStub(), {
    settings: { subscribe: () => () => {}, getSnapshot: () => ({ showRecentSessions: true }) },
    setShowRecentSessions: (visible) => calls.push(visible),
  })
  const tree = Settings({})
  const box = findNode(tree, (node) => node.props?.['data-dsh-hub-setting'] === 'recent-sessions')
  assert.ok(box !== undefined, '应当渲染「显示最近会话」勾选框')
  assert.equal(box.props.checked, true)
  assert.equal(box.props.disabled, false)
  assert.equal(box.props.type, 'checkbox')
  // 区块标题与说明来自 HUB_STRINGS（单一来源）。
  assert.match(collectText(tree).join('|'), /状态栏/)
  assert.match(collectText(tree).join('|'), /最近会话/)

  box.props.onChange({ target: { checked: false } })
  box.props.onChange({ target: { checked: true } })
  assert.deepEqual(calls, [false, true])

  // 设置值为 false 时勾选框未勾选。
  const Off = loadSettingsFactory()(reactStub(), {
    settings: { subscribe: () => () => {}, getSnapshot: () => ({ showRecentSessions: false }) },
    setShowRecentSessions: () => {},
  })
  const offBox = findNode(Off({}), (node) => node.props?.['data-dsh-hub-setting'] === 'recent-sessions')
  assert.equal(offBox.props.checked, false)

  // 没有写入动作时勾选框禁用（不会出现「点了没反应」的假开关）。
  const ReadOnly = loadSettingsFactory()(reactStub(), {
    settings: { subscribe: () => () => {}, getSnapshot: () => ({ showRecentSessions: true }) },
  })
  const readonlyBox = findNode(ReadOnly({}), (node) => node.props?.['data-dsh-hub-setting'] === 'recent-sessions')
  assert.equal(readonlyBox.props.disabled, true)
})

/**
 * 找到设置区块里的条数下拉。
 * @param {object} tree 组件树。
 * @returns {object|undefined} select 节点。
 */
function limitSelectOf(tree) {
  return findNode(tree, (node) => node.props?.['data-dsh-hub-setting'] === 'recent-sessions-limit')
}

test('文案表 zh / en 键齐平：漏翻译一条，界面上就会直接露出 key 名', () => {
  const zh = Object.keys(HUB_STRINGS.zh).sort()
  const en = Object.keys(HUB_STRINGS.en).sort()
  assert.deepEqual(en, zh, '中英两份文案的键必须一致')
  for (const [lang, dict] of Object.entries(HUB_STRINGS)) {
    for (const [key, value] of Object.entries(dict)) {
      assert.equal(typeof value, 'string', `${lang}.${key} 必须是字符串`)
      assert.ok(value.trim() !== '', `${lang}.${key} 不能是空串`)
    }
  }
})

test('详情页设置区块：条数下拉默认 10、可改，整组关掉时置灰', () => {
  const calls = []
  const Settings = loadSettingsFactory()(reactStub(), {
    settings: storeOf({ showRecentSessions: true, recentSessionsLimit: 10 }),
    setShowRecentSessions: () => {},
    setRecentSessionsLimit: (value) => calls.push(value),
  })
  const tree = Settings({})
  const select = limitSelectOf(tree)
  assert.ok(select !== undefined, '应当渲染「条数」下拉')
  assert.equal(select.type, 'select')
  assert.equal(select.props.value, '10')
  assert.equal(select.props.disabled, false)
  // 档位来自预设；文案走 HUB_STRINGS（单一来源）。
  assert.deepEqual(select.children.map((option) => option.props.value), ['3', '5', '10', '15', '20'])
  // 每个档位都必须落在模型层允许的范围内，否则下拉能选出「模型层会夹掉的值」。
  for (const option of select.children) {
    const value = Number(option.props.value)
    assert.ok(value >= MIN_RECENT_ROWS && value <= MAX_RECENT_ROWS, `档位 ${value} 越界`)
  }
  assert.deepEqual(
    select.children.map((option) => collectText(option).join('')),
    ['3 条', '5 条', '10 条', '15 条', '20 条'],
  )
  // 换一档写入的是数字（不是 select 的字符串 value）。
  select.props.onChange({ target: { value: '15' } })
  assert.deepEqual(calls, [15])
  // 区块文案里有这一项的说明，两个数（默认上限、铺开条数）来自代码而不是写死的文案。
  const treeText = collectText(tree).join('|')
  assert.match(treeText, /最多留几条/)
  assert.match(treeText, /默认 10 条/, '说明里的默认值应当来自模型层')
  assert.match(treeText, /前 3 条/, '说明里的铺开条数应当来自 RECENT_VISIBLE_ROWS')

  // 当前值是预设外的数字时补进选项：否则下拉会显示成空白，看起来像「这一项坏了」。
  const Odd = loadSettingsFactory()(reactStub(), {
    settings: storeOf({ showRecentSessions: true, recentSessionsLimit: 7 }),
    setRecentSessionsLimit: () => {},
  })
  const oddSelect = limitSelectOf(Odd({}))
  assert.equal(oddSelect.props.value, '7')
  assert.deepEqual(oddSelect.children.map((option) => option.props.value), ['3', '5', '7', '10', '15', '20'])

  // 整组关掉时置灰（值仍然保留，重新勾上立刻恢复）；没有写入动作时同样置灰。
  const Hidden = loadSettingsFactory()(reactStub(), {
    settings: storeOf({ showRecentSessions: false, recentSessionsLimit: 10 }),
    setShowRecentSessions: () => {},
    setRecentSessionsLimit: () => {},
  })
  assert.equal(limitSelectOf(Hidden({})).props.disabled, true)
  // 置灰时说明文字换成「为什么点不动」——禁用控件不可聚焦，读屏用户只能靠这句。
  assert.match(collectText(Hidden({})).join('|'), /先勾上上面那一项/)
  assert.doesNotMatch(collectText(Hidden({})).join('|'), /默认 10 条/)
  const ReadOnlyPanel = loadSettingsFactory()(reactStub(), {
    settings: storeOf({ showRecentSessions: true, recentSessionsLimit: 10 }),
  })
  assert.equal(limitSelectOf(ReadOnlyPanel({})).props.disabled, true)

  // 越界值显示时也一律夹到范围内（下拉里不会出现不存在的档位）。
  const Clamped = loadSettingsFactory()(reactStub(), {
    settings: storeOf({ showRecentSessions: true, recentSessionsLimit: 999 }),
    setRecentSessionsLimit: () => {},
  })
  assert.equal(limitSelectOf(Clamped({})).props.value, '20')
  // 老配置里没有这个键时按默认 10 显示（而不是空白）。
  const Legacy = loadSettingsFactory()(reactStub(), {
    settings: storeOf({ showRecentSessions: true }),
    setRecentSessionsLimit: () => {},
  })
  assert.equal(limitSelectOf(Legacy({})).props.value, '10')
})

test('最近会话条数按设置取：默认 10 条，可设置更少或更多', () => {
  const list = {
    byId: Object.fromEntries(Array.from({ length: 12 }, (_, index) => {
      const id = `idle-${index}`
      return [id, row(id, { updatedAt: 1000 - index })]
    })),
    projectionsBySession: {},
  }
  /**
   * 取「最近会话」组的 aria-label（形如 `最近会话：10 个`，条数就是这一组的行数）。
   * @param {object} tree 组件树。
   * @returns {object|undefined} 组节点。
   */
  const recentGroupOf = (tree) => findNode(tree, (node) => typeof node.props?.['aria-label'] === 'string'
    && /^最近会话：\d+ 个$/.test(node.props['aria-label']))
  /**
   * 用给定显示设置渲染一次状态栏。
   * @param {object|undefined} settings 显示设置（undefined 表示不注入设置仓库）。
   * @returns {{ tree: object, group: object|undefined }} 组件树与「最近会话」组。
   */
  const render = (settings) => {
    const deps = { openSession: () => {}, ackError: () => {}, acks: storeOf({}) }
    if (settings !== undefined) deps.settings = storeOf(settings)
    const Rail = loadFactory()(reactStub(), deps)
    const tree = Rail({
      useSessions: (selector) => selector(list),
      useSessionStatus: (selector) => selector(new Map()),
    })
    return { tree, group: recentGroupOf(tree) }
  }

  // 没有设置仓库时按模型层默认值（10 条）：12 个空闲会话只出现 10 个。
  assert.equal(render(undefined).group.props['aria-label'], '最近会话：10 个')
  assert.equal(render({}).group.props['aria-label'], '最近会话：10 个', '老配置缺这个键时回落默认值')
  // 调大之后 12 个都放得下；调小之后只留指定的条数。
  assert.equal(render({ recentSessionsLimit: 15 }).group.props['aria-label'], '最近会话：12 个')
  assert.equal(render({ recentSessionsLimit: 5 }).group.props['aria-label'], '最近会话：5 个')
  // 越界 / 坏值一律由模型层归一化：999 → 20（仍放得下 12 个），0 → 1，字符串 → 默认 10。
  assert.equal(render({ recentSessionsLimit: 999 }).group.props['aria-label'], '最近会话：12 个')
  assert.equal(render({ recentSessionsLimit: 0 }).group.props['aria-label'], '最近会话：1 个')
  assert.equal(render({ recentSessionsLimit: 'abc' }).group.props['aria-label'], '最近会话：10 个')

  // 条数上限与「铺开 3 条」是两件事：5 条里仍然只铺开前 3 条，其余收在 +2 里。
  const five = render({ recentSessionsLimit: 5 })
  assert.deepEqual(titlesOf(chipsOf(five.tree, 'dsh-hub__chip--recent')), ['会话 idle-0', '会话 idle-1', '会话 idle-2'])
  const more = findAll(five.tree, (node) => node.props?.className === 'dsh-hub__more')
    .find((node) => collectText(node).join('').startsWith('+'))
  assert.equal(collectText(more).join(''), '+2')
  // 条数不能超过模型层的硬上限（配置被手改成 999 也不会渲染上百个 chip）。
  assert.equal(MAX_RECENT_ROWS, 20)
  assert.equal(DEFAULT_RECENT_ROWS, 10)
})

// ---- 后台任务青点：渲染 + 接线（0.5.x 的漏接就发生在这两处之间）----

test('后台任务：渲染成青色实心点 chip，带 ×N 与命令标签提示', () => {
  const Rail = loadFactory()(reactStub(), {
    openSession: () => {},
    ackError: () => {},
    acks: storeOf({}),
    // 宿主半 /jobs 轮询快照的实际形状。
    jobs: storeOf({ s1: { count: 3, label: 'npm run watch' } }),
  })
  const list = {
    byId: { s1: row('s1') },
    // 回合已完成：没有更高优先级的状态，应当落到「后台任务」兜底。
    projectionsBySession: { s1: { values: { hubTurnOutcome: { outcome: 'completed', seq: 2, turn: 1, time: 1, code: null, message: null } } } },
  }
  const tree = Rail({
    useSessions: (selector) => selector(list),
    useSessionStatus: (selector) => selector(new Map()),
  })
  const jobsChips = chipsOf(tree, 'dsh-hub__chip--jobs')
  assert.equal(jobsChips.length, 1, '应当渲染一个「后台任务」chip')
  // 任务数 > 1 时显示 ×N；悬停提示带上首个任务标签。
  assert.match(titlesOf(jobsChips)[0], /后台任务/)
  assert.match(titlesOf(jobsChips)[0], /×3/)
  assert.match(String(jobsChips[0].props.title), /npm run watch/)

  // 只有一个任务时不显示 ×1（避免噪音）。
  const Single = loadFactory()(reactStub(), {
    openSession: () => {},
    ackError: () => {},
    acks: storeOf({}),
    jobs: storeOf({ s1: { count: 1, label: 'build' } }),
  })
  const singleTree = Single({
    useSessions: (selector) => selector(list),
    useSessionStatus: (selector) => selector(new Map()),
  })
  const singleChip = chipsOf(singleTree, 'dsh-hub__chip--jobs')[0]
  assert.match(titlesOf([singleChip])[0], /后台任务/)
  assert.doesNotMatch(titlesOf([singleChip])[0], /×1/)
})

test('子智能体在跑：父会话即使回合已结束也渲染成「运行中」chip，并带上数量', () => {
  // 参考对话 session-c4a7dfb0 的真实形状：父回合 turn/end（completed）先落地，
  // 子智能体在后台继续跑——父会话自己的 status.running 是 false，官方侧栏说的是
  // 「子智能体运行中」。状态栏必须跟着显示这个会话，否则它会凭空消失。
  const list = {
    byId: {
      parent: row('parent', { updatedAt: 500 }),
      child: row('child', { origin: 'subagent', running: true, updatedAt: 400 }),
    },
    projectionsBySession: {
      parent: {
        values: {
          hubTurnOutcome: { outcome: 'completed', seq: 9, turn: 1, time: 1, code: null, message: null },
          subagentCatalog: [{ id: 'child', createdAt: 1, mode: 'continuable', label: '查 echarts 迁移' }],
        },
      },
    },
  }
  const statuses = new Map([
    ['parent', { running: false, completionUnread: false }],
    ['child', { running: true }],
  ])
  const Rail = loadFactory()(reactStub(), {
    openSession: () => {},
    ackError: () => {},
    acks: storeOf({}),
  })
  const tree = Rail({
    useSessions: (selector) => selector(list),
    useSessionStatus: (selector) => selector(statuses),
  })
  const runningChips = chipsOf(tree, 'dsh-hub__chip--running')
  assert.equal(runningChips.length, 1, '父会话应当渲染成「运行中」chip')
  assert.equal(chipsOf(tree, 'dsh-hub__chip--recent').some((chip) => collectText(chip).includes('会话 parent')), false, '已进状态组的会话不重复出现在最近会话里')
  // 可见那一格直接说子智能体（蓝点已表达「在跑」，两句话叠在一起只会挤掉标题）；
  // 悬停 / 无障碍提示把「运行中」与数量一起说全。
  assert.equal(collectText(findAll(runningChips[0], (node) => node.props?.className === 'dsh-hub__state')[0]).join(''), '子智能体×1')
  assert.match(String(runningChips[0].props.title), /运行中（子智能体×1）/)
  assert.match(String(runningChips[0].props['aria-label']), /运行中（子智能体×1）/)
  assert.match(String(runningChips[0].props.title), /会话 parent/)

  // 子智能体跑完后：没有任何状态的父会话（主视图，无未读记账）不再占位。
  const finished = new Map([
    ['parent', { running: false, completionUnread: false }],
    ['child', { running: false }],
  ])
  const afterTree = Rail({
    useSessions: (selector) => selector(list),
    useSessionStatus: (selector) => selector(finished),
  })
  assert.equal(chipsOf(afterTree, 'dsh-hub__chip--running').length, 0)
})

test('后台任务的点：实心青绿圆点，形状与其余状态点同款（不描边、不透明、不动画）', () => {
  // 直接对 CSS 文本下断言：这是唯一能钉住「长什么样」的地方，而图形样式恰恰最容易
  // 悄悄退化（0.5.x 期间它曾是空心紫圈，后来还漏接过一次数据源）。
  const cssLine = SOURCE.split('\n').find((line) => line.includes('.dsh-hub__chip--jobs .dsh-hub__dot'))
  assert.ok(cssLine !== undefined, '必须有一条 jobs 状态点的样式规则')

  // 实心：用 background 上色，不许再把 background 设成 transparent。
  assert.match(cssLine, /background:(?!transparent)/, 'jobs 的点必须是实心（background 上色）')
  assert.doesNotMatch(cssLine, /transparent/, '不许再画成空心圈')
  // 不描边：空心圈靠 border 撑形状，实心点不该有它。
  assert.doesNotMatch(cssLine, /border(?!-radius)/, '形制要与其他状态点一致，不额外描边')
  // 不动画：只有「运行中」才脉冲，其余状态点都是静的。
  assert.doesNotMatch(cssLine, /animation/, 'jobs 的点不该有动画')

  // 颜色落在蓝与绿之间（青绿）：色相 160°–195°，且带字面回落值，
  // 主题没有该令牌时也能显示。
  const hex = /#([0-9a-fA-F]{6})/.exec(cssLine)
  assert.ok(hex !== null, '样式里应当有一个字面颜色回落值')
  const r = parseInt(hex[1].slice(0, 2), 16) / 255
  const g = parseInt(hex[1].slice(2, 4), 16) / 255
  const b = parseInt(hex[1].slice(4, 6), 16) / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const delta = max - min
  let hue = 0
  if (delta !== 0) {
    // 标准 HSL 色相公式：以「最大分量」决定扇区，分母是 delta。
    if (max === r) hue = 60 * (((g - b) / delta) % 6)
    else if (max === g) hue = 60 * (((b - r) / delta) + 2)
    else hue = 60 * (((r - g) / delta) + 4)
  }
  if (hue < 0) hue += 360
  assert.ok(hue >= 160 && hue <= 195, `色相应落在蓝绿之间（青绿），实际 ${hue.toFixed(1)}°`)
  // 绿分量必须不低于蓝与红：青绿而不是偏蓝的靛。
  assert.ok(g >= b && g > r, '青绿应当以绿分量为主要成分')

  // 对照：其余状态点也必须仍是实心背景色（形状一致这条要求的另一半）。
  for (const modifier of ['answer', 'error', 'running', 'unread', 'draft']) {
    const line = SOURCE.split('\n').find((item) => item.includes(`.dsh-hub__chip--${modifier} .dsh-hub__dot`))
    assert.ok(line !== undefined, `${modifier} 应当有自己的点样式`)
    assert.doesNotMatch(line, /background:transparent/, `${modifier} 不该是空心`)
  }
})

test('接线：registerHubSlots 交给状态栏的依赖覆盖组件读取的全部字段', () => {
  // 这条用例针对的正是 0.5.x 的真实故障：组件早就开始读 `deps.jobs`，但插槽注册那边
  // 用的是逐项白名单，忘了加 `jobs`，于是组件拿到 undefined、退化成空表，
  // 宿主半聚合、客户端轮询、诊断入口全都正常，**界面上就是不出现青点**。
  // 这里走一遍真实注册路径（registerHubSlots → 插槽组件 → 渲染），漏接就会红。
  const { registerHubSlots } = loadSlotsFactory(reactStub())
  const registered = new Map()
  const scoped = {
    effect: (callback) => { callback(); return () => {} },
    locale: { register: () => () => {} },
    slots: {
      inject: (_name, callback) => callback(),
      register: (options, Component) => {
        registered.set(options.name, Component)
        return () => {}
      },
    },
  }
  const ctx = { inject: (_deps, callback) => callback(scoped), logger: { info: () => {} } }

  const opened = []
  const limits = []
  registerHubSlots({
    ctx,
    pluginId: 'dsh-session-status-hub',
    deps: {
      openSession: (id) => opened.push(id),
      ackError: () => {},
      acks: storeOf({}),
      // 注意键名：注入侧叫 localUnread，组件读 unread（插槽负责改名）。
      localUnread: storeOf({ s2: 5 }),
      drafts: storeOf({}),
      jobs: storeOf({ s1: { count: 2, label: 'npm run watch' } }),
      history: storeOf({ entries: [], index: -1, canBack: false, canForward: false }),
      goBack: () => false,
      goForward: () => false,
      settings: storeOf({ showRecentSessions: true, recentSessionsLimit: 15 }),
      setShowRecentSessions: () => {},
      setRecentSessionsLimit: (value) => limits.push(value),
    },
  })

  const Rail = registered.get('shell.overlay')
  assert.ok(typeof Rail === 'function', '状态栏应当注册到 shell.overlay')

  const list = {
    byId: { s1: row('s1'), s2: row('s2') },
    projectionsBySession: {
      s1: { values: { hubTurnOutcome: { outcome: 'completed', seq: 2, turn: 1, time: 1, code: null, message: null } } },
      s2: { values: { hubTurnOutcome: { outcome: 'completed', seq: 3, turn: 1, time: 1, code: null, message: null } } },
    },
  }
  const tree = Rail({
    useSessions: (selector) => selector(list),
    useSessionStatus: (selector) => selector(new Map()),
  })
  const text = collectText(tree).join('|')
  // 关键断言：后台任务依赖真的到得了组件（这条一旦失败就是接线又漏了）。
  assert.match(text, /后台任务/, 'jobs 依赖必须从插槽注册处传到状态栏组件')
  assert.match(text, /×2/, '任务数应当来自真实的 jobs 快照')
  // 回归保护：`localUnread → unread` 的改名不能丢，否则「待查看」会静默消失。
  assert.match(text, /待查看/, 'unread 的改名映射必须保留')

  // 同一类缝隙的另一处：详情页设置区块的条数下拉也要拿到快照与写入动作——
  // 少了 setRecentSessionsLimit 就是「能看不能改」的假下拉，而且不会报错。
  const SettingsPanel = registered.get('plugins.bundle.config')
  assert.ok(typeof SettingsPanel === 'function', '设置区块应当注册到 plugins.bundle.config')
  const settingsSelect = findNode(SettingsPanel({}), (node) => node.props?.['data-dsh-hub-setting'] === 'recent-sessions-limit')
  assert.equal(settingsSelect.props.value, '15', '条数要来自真实的设置快照')
  settingsSelect.props.onChange({ target: { value: '20' } })
  assert.deepEqual(limits, [20], 'setRecentSessionsLimit 必须从插槽注册处传到设置区块')
})
