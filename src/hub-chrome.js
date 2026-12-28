/**
 * dsh-session-status-hub —— Windows 顶栏变体的自适应占位（纯逻辑 + 只读 DOM 测量）
 *
 * ## 为什么不再写死偏移
 *
 * 状态栏的 chrome 变体挂在 `shell.overlay` 上，用 `position: fixed` 钉进桌面端顶栏。
 * 过去它的左偏移写死成 `calc(var(--dsh-windows-menu-start, 48px) + 108px)`：
 * 这个 108px 只够放下原生的「应用 / 编辑」两个菜单按钮。只要宿主给原生菜单加第三项
 * （例如「帮助」），或者别的插件在顶栏里多放一个按钮，写死的起点就会直接压在对方身上。
 *
 * 这里改成「先量、再让位」：
 *   - 量原生菜单栏（`[data-windows-menu]` 的 shadow root 里的 `[role="menubar"]`）真实右边缘；
 *   - 只读地量出顶栏条带里其他插件按钮 / 浮层的横向区间（不修改它们的 DOM）；
 *   - 把上述区间各向外扩一个安全间距后，在「菜单右边 → 窗口控件左边」之间找空档，
 *     优先选最左的、能放下状态栏自然宽度的空档；都放不下时选最宽的空档，让内层滚动区横滚。
 *
 * 测量结果通过两个 CSS 自定义属性写回状态栏自身：
 *   `--dsh-hub-chrome-left` / `--dsh-hub-chrome-max-width`。
 * 量不到原生菜单栏（非桌面端、宿主改版）时不写这两个属性，CSS 里的旧偏移继续兜底。
 *
 * @module dsh-session-status-hub/hub-chrome
 */

/** 顶栏占位之间至少留出的安全间距（px）。 */
const CHROME_GAP = 8

/** 右侧给窗口控制按钮（最小化 / 最大化 / 关闭）预留的宽度（px）。 */
const CHROME_RIGHT_RESERVE = 150

/** 顶栏高度兜底（px）；桌面端实际值由宿主写在 `--dsh-windows-titlebar-height`。 */
const CHROME_FALLBACK_HEIGHT = 40

/**
 * 读取一个有限数值，坏值回落到缺省值。
 * @param {unknown} value 待检查的值。
 * @param {number} fallback 缺省值。
 * @returns {number} 有限的数值。
 */
function chromeFinite(value, fallback) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

/**
 * 计算顶栏变体可用的左偏移与最大宽度。
 *
 * 区间运算全部在「菜单右边缘 + gap」到「视口右边缘 - 右侧预留」之间进行；每个障碍区间
 * 先向两侧各扩一个 gap，再合并重叠区间，剩下的空档就是候选位置。
 *
 * @param {{
 *   viewportWidth: number,
 *   menuRight: number,
 *   obstacles?: Array<{ left: number, right: number }>,
 *   gap?: number,
 *   rightReserve?: number,
 *   desiredWidth?: number,
 * }} options 测量结果。
 * @returns {{ left: number, maxWidth: number } | null} 可用位置；没有空档时返回 null。
 */
export function computeTitlebarPlacement(options) {
  const viewportWidth = chromeFinite(options?.viewportWidth, 0)
  const menuRight = chromeFinite(options?.menuRight, 0)
  const gap = Math.max(0, chromeFinite(options?.gap, CHROME_GAP))
  const rightReserve = Math.max(0, chromeFinite(options?.rightReserve, CHROME_RIGHT_RESERVE))
  const desiredWidth = Math.max(0, chromeFinite(options?.desiredWidth, 0))
  const domainStart = Math.max(0, menuRight + gap)
  const domainEnd = Math.max(domainStart, viewportWidth - rightReserve)

  const obstacles = Array.isArray(options?.obstacles) ? options.obstacles : []
  const intervals = []
  for (const obstacle of obstacles) {
    const left = Number(obstacle?.left)
    const right = Number(obstacle?.right)
    if (!Number.isFinite(left) || !Number.isFinite(right)) continue
    const lo = Math.min(left, right) - gap
    const hi = Math.max(left, right) + gap
    if (hi <= domainStart || lo >= domainEnd) continue
    intervals.push([Math.max(lo, domainStart), Math.min(hi, domainEnd)])
  }
  intervals.sort((a, b) => a[0] - b[0] || a[1] - b[1])

  const merged = []
  for (const interval of intervals) {
    const last = merged[merged.length - 1]
    if (last !== undefined && interval[0] <= last[1]) last[1] = Math.max(last[1], interval[1])
    else merged.push([interval[0], interval[1]])
  }

  const gaps = []
  let cursor = domainStart
  for (const [left, right] of merged) {
    if (left > cursor) gaps.push({ start: cursor, end: left })
    cursor = Math.max(cursor, right)
  }
  if (cursor < domainEnd) gaps.push({ start: cursor, end: domainEnd })
  if (gaps.length === 0) return null

  // 能放下自然宽度时优先最左（离菜单最近，符合原有视觉顺序）；都放不下时选最宽的空档，
  // 交给内层 `.dsh-hub__scroller` 横向滚动，而不是硬挤出去压住别人。
  const fitting = gaps.filter((item) => item.end - item.start >= desiredWidth)
  let chosen = fitting.length > 0 ? fitting[0] : gaps[0]
  if (fitting.length === 0) {
    for (const item of gaps) {
      if (item.end - item.start > chosen.end - chosen.start) chosen = item
    }
  }
  const maxWidth = chosen.end - chosen.start
  if (!(maxWidth > 0)) return null
  return { left: chosen.start, maxWidth }
}

/**
 * 量出状态栏在不被压缩时需要的自然宽度（导航按钮 + 滚动区内容 + 间距 / 右内边距）。
 * @param {Element} rail 状态栏根节点。
 * @returns {number} 自然宽度（px）；量不到时返回 0（此时任何空档都算「放得下」）。
 */
function naturalRailWidth(rail) {
  if (typeof rail.querySelector !== 'function') return 0
  const nav = rail.querySelector('.dsh-hub__navgroup')
  const scroller = rail.querySelector('.dsh-hub__scroller')
  const navWidth = nav !== null && typeof nav.getBoundingClientRect === 'function'
    ? chromeFinite(nav.getBoundingClientRect().width, 0)
    : 0
  const scrollerWidth = scroller !== null && Number.isFinite(scroller.scrollWidth) ? scroller.scrollWidth : 0
  // 外层右内边距 8px + 导航组与滚动区之间的 gap 4px（与 .dsh-hub--chrome 的 CSS 对应）。
  return Math.ceil(navWidth + scrollerWidth + 4 + 8)
}

/**
 * 只读地收集顶栏条带内「别人占着的位置」。
 *
 * 只把**完全落在顶栏条带内**（`-1 <= top` 且 `bottom <= 标题栏高度 + 1`）的可见元素记为障碍；
 * 整屏遮罩 / 弹窗 / 普通页面内容不算，避免把对话框或主内容区误当成顶栏按钮。
 * 零尺寸包装层、`fixed` / `absolute` 定位的浮层容器会继续向下找，但只在顶栏范围内取子项。
 *
 * @param {Document} doc 浏览器文档。
 * @param {Element} rail 状态栏根节点（自身与祖先容器不算障碍）。
 * @param {number} titlebarHeight 顶栏高度（px）。
 * @returns {Array<{ left: number, right: number }>} 障碍区间列表。
 */
function collectTitlebarObstacles(doc, rail, titlebarHeight) {
  const body = doc?.body
  if (!body) return []
  const view = doc.defaultView ?? null
  const obstacles = []
  const seen = new Set()

  const visit = (el, depth) => {
    if (el === null || el === undefined || el.nodeType !== 1) return
    if (depth > 8 || obstacles.length >= 64) return
    // 状态栏自己、它的后代与包含它的容器（#root、shell.overlay 等）都不算障碍。
    if (el === rail) return
    if (typeof rail.contains === 'function' && rail.contains(el)) return
    if (typeof el.contains === 'function' && el.contains(rail)) return
    const tag = typeof el.tagName === 'string' ? el.tagName.toLowerCase() : ''
    if (tag === 'script' || tag === 'style' || tag === 'link' || tag === 'template' || tag === 'noscript') return
    // 原生菜单栏单独按真实右边缘计算，不在这里重复记。
    if (typeof el.hasAttribute === 'function' && el.hasAttribute('data-windows-menu')) return
    if (seen.has(el)) return
    seen.add(el)

    const rect = typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect() : null
    if (rect === null || rect === undefined) return
    const style = view !== null && typeof view.getComputedStyle === 'function' ? view.getComputedStyle(el) : null
    if (style !== null && (style.display === 'none' || style.visibility === 'hidden')) return

    const width = rect.width
    const height = rect.height
    if (width > 0 && height > 0 && rect.top >= -1 && rect.bottom <= titlebarHeight + 1) {
      obstacles.push({ left: rect.left, right: rect.right })
      return
    }

    // 其余元素只在可能是「浮层容器」时才向下找：零尺寸包装层，或 fixed / absolute 定位。
    const positioned = style !== null && (style.position === 'fixed' || style.position === 'absolute')
    const zeroSized = !(width > 0) || !(height > 0)
    if (!positioned && !zeroSized) return
    // 明确落在顶栏下方的定位容器与顶栏无关（如页面内的浮层），不必再遍历它的子树。
    if (width > 0 && height > 0 && rect.top > titlebarHeight) return

    const children = el.children
    if (!children) return
    for (let index = 0; index < children.length; index += 1) visit(children[index], depth + 1)
  }

  const roots = []
  const bodyChildren = body.children
  if (bodyChildren) for (let index = 0; index < bodyChildren.length; index += 1) roots.push(bodyChildren[index])
  const overlay = typeof doc.querySelector === 'function' ? doc.querySelector('[data-shell-overlay]') : null
  if (overlay !== null && overlay.children) {
    for (let index = 0; index < overlay.children.length; index += 1) roots.push(overlay.children[index])
  }
  for (const root of roots) visit(root, 0)
  return obstacles
}

/**
 * 只读测量顶栏并给出状态栏应占的位置与最大宽度。
 * @param {Document} doc 浏览器文档。
 * @param {Element} rail 状态栏根节点（chrome 变体）。
 * @returns {{ left: number, maxWidth: number } | null} 可用位置；量不到原生菜单栏时返回 null。
 */
export function measureTitlebarChrome(doc, rail) {
  if (doc === null || doc === undefined || rail === null || rail === undefined) return null
  const menuHost = typeof doc.querySelector === 'function' ? doc.querySelector('[data-windows-menu]') : null
  if (menuHost === null || menuHost === undefined) return null
  const menuBar = menuHost.shadowRoot?.querySelector?.('[role="menubar"]') ?? menuHost
  const menuRect = typeof menuBar.getBoundingClientRect === 'function' ? menuBar.getBoundingClientRect() : null
  if (menuRect === null || menuRect === undefined || !(menuRect.width > 0)) return null
  // 宿主 shadow root 里如果还有 menubar 之外的按钮，宿主自身的右边缘会更靠右，取两者最大值。
  const hostRect = menuBar === menuHost || typeof menuHost.getBoundingClientRect !== 'function'
    ? null
    : menuHost.getBoundingClientRect()
  const menuRight = hostRect !== null && hostRect !== undefined && hostRect.width > 0
    ? Math.max(menuRect.right, hostRect.right)
    : menuRect.right

  const view = doc.defaultView ?? null
  const root = doc.documentElement
  let titlebarHeight = CHROME_FALLBACK_HEIGHT
  if (root !== null && root !== undefined && view !== null && typeof view.getComputedStyle === 'function') {
    const raw = view.getComputedStyle(root).getPropertyValue('--dsh-windows-titlebar-height')
    const parsed = Number.parseFloat(raw)
    if (Number.isFinite(parsed) && parsed > 0) titlebarHeight = parsed
  } else if (root?.style && typeof root.style.getPropertyValue === 'function') {
    const parsed = Number.parseFloat(root.style.getPropertyValue('--dsh-windows-titlebar-height'))
    if (Number.isFinite(parsed) && parsed > 0) titlebarHeight = parsed
  }

  const viewportWidth = chromeFinite(view?.innerWidth, 0) || chromeFinite(root?.clientWidth, 0)
  if (!(viewportWidth > 0)) return null

  return computeTitlebarPlacement({
    viewportWidth,
    menuRight,
    obstacles: collectTitlebarObstacles(doc, rail, titlebarHeight),
    gap: CHROME_GAP,
    rightReserve: CHROME_RIGHT_RESERVE,
    desiredWidth: naturalRailWidth(rail),
  })
}
