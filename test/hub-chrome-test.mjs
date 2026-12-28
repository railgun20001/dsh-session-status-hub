/**
 * Windows 顶栏自适应占位测试：纯区间计算 + 只读 DOM 测量 + 组件接线。
 *
 * 运行：node --test test/hub-chrome-test.mjs
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { computeTitlebarPlacement, measureTitlebarChrome } from '../src/hub-chrome.js'
import {
  DEFAULT_RECENT_ROWS,
  deriveHubRows,
  deriveRecentRows,
  normalizeRecentRows,
  STATE_LABELS,
} from '../src/hub-model.js'
import { wheelScrollDelta } from '../src/hub-scroll.js'
import { HUB_STRINGS } from '../src/hub-strings.js'

const HERE = dirname(fileURLToPath(import.meta.url))
const SOURCE = readFileSync(join(HERE, '..', 'src', 'hub-ui.js'), 'utf8')

/** 造一个矩形。 */
function rect(left, top, width, height) {
  return { left, top, width, height, right: left + width, bottom: top + height }
}

/** 造一个带默认值的假元素。 */
function makeEl(options = {}) {
  const el = {
    nodeType: 1,
    tagName: (options.tag ?? 'div').toUpperCase(),
    children: [],
    _parent: null,
    _rect: options.rect ?? rect(0, 0, 0, 0),
    _attrs: new Set(options.attrs ?? []),
    _computed: { display: 'block', visibility: 'visible', position: 'static', ...(options.computed ?? {}) },
    shadowRoot: options.shadowRoot ?? null,
    _query: options.query ?? null,
    style: { _values: {}, setProperty(key, value) { this._values[key] = value }, removeProperty(key) { delete this._values[key] }, getPropertyValue(key) { return this._values[key] ?? '' } },
    getBoundingClientRect: () => el._rect,
    hasAttribute: (name) => el._attrs.has(name),
    contains: (other) => {
      let current = other
      while (current !== null && current !== undefined) {
        if (current === el) return true
        current = current._parent
      }
      return false
    },
    querySelector: (selector) => (el._query ? el._query(selector) : null),
    addEventListener: () => {},
    removeEventListener: () => {},
    append: (child) => {
      child._parent = el
      el.children.push(child)
      return child
    },
  }
  for (const child of options.children ?? []) el.append(child)
  return el
}

/** 造一个假的 document：只实现测量代码用到的接口。 */
function makeDoc({ viewportWidth = 1560, titlebarHeight = 40, bodyChildren = [], selectors = {}, overlay = null, root = null } = {}) {
  const doc = {
    body: makeEl({ tag: 'body', children: bodyChildren }),
    documentElement: makeEl({ tag: 'html' }),
    _selectors: { ...selectors },
    defaultView: {
      innerWidth: viewportWidth,
      getComputedStyle: (el) => ({
        display: el._computed?.display ?? 'block',
        visibility: el._computed?.visibility ?? 'visible',
        position: el._computed?.position ?? 'static',
        getPropertyValue: (name) => (name === '--dsh-windows-titlebar-height' ? `${titlebarHeight}px` : ''),
      }),
    },
    querySelector: (selector) => doc._selectors[selector] ?? null,
    getElementById: (id) => (id === 'root' ? root : null),
  }
  if (overlay !== null) doc._selectors['[data-shell-overlay]'] = overlay
  return doc
}

/** 造一个带 shadow root 的原生菜单栏宿主；hostRight 非空时宿主自身比 menubar 更宽。 */
function makeMenu(right, hostRight = null) {
  const menubar = makeEl({ rect: rect(right - 148, 6, 148, 28) })
  const shadowRoot = { querySelector: (selector) => (selector === '[role="menubar"]' ? menubar : null) }
  const hostRect = hostRight === null ? undefined : rect(48, 0, hostRight - 48, 40)
  return { host: makeEl({ tag: 'div', attrs: ['data-windows-menu'], shadowRoot, ...(hostRect ? { rect: hostRect } : {}) }), menubar }
}

test('只有原生菜单时：状态栏紧贴菜单右侧，右侧给窗口控件留出余量', () => {
  const placement = computeTitlebarPlacement({ viewportWidth: 1560, menuRight: 146 })
  assert.equal(placement.left, 154)
  assert.equal(placement.maxWidth, 1560 - 150 - 154)
})

test('宿主多出「帮助」菜单（菜单右边缘变宽）时，状态栏整体右移，不再压住菜单', () => {
  const placement = computeTitlebarPlacement({ viewportWidth: 1560, menuRight: 196 })
  assert.equal(placement.left, 204)
  assert.equal(placement.left > 196, true)
})

test('别的插件在顶栏菜单后加一个按钮时，状态栏让到按钮右边', () => {
  const placement = computeTitlebarPlacement({
    viewportWidth: 1560,
    menuRight: 146,
    obstacles: [{ left: 146, right: 206 }],
    desiredWidth: 600,
  })
  // 障碍区间 [146, 206] 向外扩 8 → [138, 214]；domainStart = 154 → 空档从 214 开始。
  assert.equal(placement.left, 214)
  assert.equal(placement.maxWidth, 1560 - 150 - 214)
})

test('别的插件在右侧加按钮时，状态栏宽度被限制在按钮左侧，不越界', () => {
  const placement = computeTitlebarPlacement({
    viewportWidth: 1560,
    menuRight: 146,
    obstacles: [{ left: 1200, right: 1300 }],
    desiredWidth: 500,
  })
  assert.equal(placement.left, 154)
  assert.equal(placement.maxWidth, 1192 - 154)
})

test('菜单左侧的元素（侧栏开关等）不算障碍', () => {
  const placement = computeTitlebarPlacement({
    viewportWidth: 1560,
    menuRight: 146,
    obstacles: [{ left: 12, right: 40 }, { left: 48, right: 76 }],
  })
  assert.equal(placement.left, 154)
})

test('多个空档：优先最左且放得下自然宽度的那个', () => {
  const obstacles = [{ left: 400, right: 460 }]
  const wide = computeTitlebarPlacement({ viewportWidth: 1560, menuRight: 146, obstacles, desiredWidth: 300 })
  // 空档 [154, 392] 宽 238 放不下 300；[468, 1410] 宽 942 放得下。
  assert.equal(wide.left, 468)
  const narrow = computeTitlebarPlacement({ viewportWidth: 1560, menuRight: 146, obstacles, desiredWidth: 100 })
  assert.equal(narrow.left, 154)
})

test('所有空档都放不下自然宽度时，选最宽的空档让内层横滚', () => {
  const placement = computeTitlebarPlacement({
    viewportWidth: 1000,
    menuRight: 146,
    obstacles: [{ left: 300, right: 340 }, { left: 600, right: 620 }],
    desiredWidth: 900,
  })
  // 空档：[154,292] 宽 138；[348,592] 宽 244；[628,850] 宽 222 → 选 244 那个。
  assert.equal(placement.left, 348)
  assert.equal(placement.maxWidth, 244)
})

test('没有任何空档时返回 null，交回 CSS 兜底', () => {
  const placement = computeTitlebarPlacement({
    viewportWidth: 600,
    menuRight: 146,
    obstacles: [{ left: 100, right: 590 }],
  })
  assert.equal(placement, null)
})

test('坏数据不抛错：非数值 / 反向区间被忽略或归一化', () => {
  const placement = computeTitlebarPlacement({
    viewportWidth: 1560,
    menuRight: 146,
    obstacles: [{ left: 'x', right: 10 }, { left: 500, right: 460 }, null],
  })
  assert.equal(placement.left, 154)
  // 反向区间 [500, 460] 归一化成 [460, 500]，向外扩 8 → [452, 508]；空档从 154 到 452。
  assert.equal(placement.maxWidth, 452 - 154)
  assert.equal(computeTitlebarPlacement(), null)
})

test('measureTitlebarChrome：按原生菜单栏真实右边缘计算（三菜单场景）', () => {
  const menu = makeMenu(196)
  const doc = makeDoc({ selectors: { '[data-windows-menu]': menu.host } })
  const rail = makeEl({ rect: rect(156, 8, 300, 24) })
  const placement = measureTitlebarChrome(doc, rail)
  assert.equal(placement.left, 204)
  assert.equal(placement.maxWidth, 1560 - 150 - 204)
})

test('measureTitlebarChrome：shell.overlay 里别的插件按钮被当成障碍，自己的节点被忽略', () => {
  const menu = makeMenu(146)
  const helpButton = makeEl({ tag: 'button', rect: rect(146, 6, 60, 28) })
  const helpWrapper = makeEl({ children: [helpButton] })
  const rail = makeEl({ rect: rect(156, 8, 300, 24) })
  const ownWrapper = makeEl({ children: [rail] })
  const overlay = makeEl({ children: [ownWrapper, helpWrapper] })
  const doc = makeDoc({ selectors: { '[data-windows-menu]': menu.host }, overlay })
  const placement = measureTitlebarChrome(doc, rail)
  assert.equal(placement.left, 214)
})

test('measureTitlebarChrome：整屏遮罩 / 对话框不算顶栏障碍', () => {
  const menu = makeMenu(146)
  const mask = makeEl({ rect: rect(0, 0, 1560, 1000), computed: { position: 'fixed' } })
  const dialog = makeEl({ rect: rect(400, 200, 600, 500), computed: { position: 'fixed' } })
  const portal = makeEl({ children: [mask, dialog], computed: { position: 'fixed' } })
  const doc = makeDoc({ selectors: { '[data-windows-menu]': menu.host }, bodyChildren: [portal] })
  const rail = makeEl({ rect: rect(156, 8, 300, 24) })
  const placement = measureTitlebarChrome(doc, rail)
  assert.equal(placement.left, 154)
})

test('measureTitlebarChrome：portal 到 body 的顶栏按钮也会被让开', () => {
  const menu = makeMenu(146)
  const portal = makeEl({ computed: { position: 'fixed' } })
  const help = makeEl({ tag: 'button', rect: rect(146, 4, 64, 30) })
  portal.append(help)
  const doc = makeDoc({ selectors: { '[data-windows-menu]': menu.host }, bodyChildren: [portal] })
  const rail = makeEl({ rect: rect(156, 8, 300, 24) })
  const placement = measureTitlebarChrome(doc, rail)
  assert.equal(placement.left, 218)
})

test('measureTitlebarChrome：量不到原生菜单栏时返回 null', () => {
  const doc = makeDoc()
  const rail = makeEl()
  assert.equal(measureTitlebarChrome(doc, rail), null)
})

test('measureTitlebarChrome：宿主 shadow root 里 menubar 之外还有按钮时，按宿主右边缘让位', () => {
  const menu = makeMenu(146, 240)
  const doc = makeDoc({ selectors: { '[data-windows-menu]': menu.host } })
  const rail = makeEl({ rect: rect(156, 8, 300, 24) })
  const placement = measureTitlebarChrome(doc, rail)
  assert.equal(placement.left, 248)
})

test('组件接线：chrome 变体把测量结果写进 --dsh-hub-chrome-left / --dsh-hub-chrome-max-width', () => {
  const menu = makeMenu(196)
  const help = makeEl({ tag: 'button', rect: rect(204, 6, 60, 28) })
  const helpWrapper = makeEl({ children: [help] })
  const overlay = makeEl({ children: [helpWrapper] })
  const doc = makeDoc({ selectors: { '[data-windows-menu]': menu.host }, overlay })
  const nav = makeEl({ rect: rect(0, 0, 40, 22) })
  const scroller = makeEl({ rect: rect(0, 0, 400, 24) })
  scroller.scrollWidth = 400
  const rail = makeEl({
    rect: rect(156, 8, 452, 24),
    query: (selector) => (selector === '.dsh-hub__navgroup' ? nav : selector === '.dsh-hub__scroller' ? scroller : null),
  })
  const listeners = []
  const fakeWindow = {
    requestAnimationFrame: (cb) => { cb(); return 1 },
    cancelAnimationFrame: () => {},
    setTimeout: (cb) => { cb(); return 1 },
    clearTimeout: () => {},
    addEventListener: (type, handler) => { listeners.push({ type, handler }) },
    removeEventListener: () => {},
  }
  let cursor = 0
  const refs = [{ current: rail }, { current: scroller }]
  const React = {
    createElement: (type, props, ...children) => ({ type, props: props ?? {}, children: children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false) }),
    useSyncExternalStore: (_subscribe, getSnapshot) => getSnapshot(),
    useState: (initial) => [initial, () => {}],
    useRef: () => refs[cursor++],
    useEffect: (effect) => { effect() },
  }
  const factory = new Function(
    'deriveHubRows', 'deriveRecentRows', 'wheelScrollDelta', 'STATE_LABELS', 'HUB_STRINGS',
    'DEFAULT_RECENT_ROWS', 'normalizeRecentRows', 'computeTitlebarPlacement', 'measureTitlebarChrome',
    `${SOURCE}\nreturn createSessionHubRail`,
  )(
    deriveHubRows, deriveRecentRows, wheelScrollDelta, STATE_LABELS, HUB_STRINGS,
    DEFAULT_RECENT_ROWS, normalizeRecentRows, computeTitlebarPlacement, measureTitlebarChrome,
  )
  const Rail = factory(React, {
    openSession: () => {},
    ackError: () => {},
    acks: { subscribe: () => () => {}, getSnapshot: () => ({}) },
  }, 'chrome')

  const previousDocument = globalThis.document
  const previousWindow = globalThis.window
  globalThis.document = doc
  globalThis.window = fakeWindow
  try {
    const tree = Rail({
      useSessions: (selector) => selector({ byId: {}, projectionsBySession: {} }),
      useSessionStatus: (selector) => selector(new Map()),
    })
    assert.match(tree.props.className, /dsh-hub--chrome/)
    // 菜单右边缘 196 → 起点 204；按钮 [204, 264] 扩 8 → 状态栏让到 272。
    assert.equal(rail.style.getPropertyValue('--dsh-hub-chrome-left'), '272px')
    assert.equal(rail.style.getPropertyValue('--dsh-hub-chrome-max-width'), `${1560 - 150 - 272}px`)
    assert.ok(listeners.some((item) => item.type === 'resize'), '应当监听窗口 resize 以重新测量')
  } finally {
    globalThis.document = previousDocument
    globalThis.window = previousWindow
  }
})
