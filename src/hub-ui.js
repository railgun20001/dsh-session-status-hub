/**
 * dsh-session-status-hub —— 工作区顶部会话状态栏（React 组件工厂，纯浏览器代码）
 *
 * 这个文件是 bundle 里的裸脚本片段：`createSessionHubRail(React, deps)` 返回一个
 * 函数组件，由 client-main 注册进 `conversation.header.leading` 官方插槽。
 *
 * ## 为什么放在 header.leading
 *
 * `conversation.header.leading` 是官方声明的单占位插槽（`replaceRisk: none`），
 * 位于会话标题之前、工作区内容之上，并且在「没有选中会话」时也会渲染。它天然就是
 * 「工作区上方」的位置，又不需要替换任何 shipped UI。
 *
 * ## 数据来源
 *
 * 组件只读插槽的标准 props：`useSessions`、`useSessionStatus`、`useWorkspaces` 与绑定后的 `t`。
 * 三者都是订阅式快照钩子，会话状态 / 归档集合一变就重渲染；组件自己不订阅事件、不扫描 DOM。
 * `useWorkspaces` 只用来取 `archivedSessionIds`——会话列表行里没有「已归档」字段，
 * 归档集合只存在于工作区注册表的全局集合里，而归档的会话不该继续显示在状态栏。
 *
 * 视觉全部使用 `--dsw-alias-*` 主题令牌；颜色只用于状态点，语义与原生侧栏一致
 * （「运行中」蓝点另有一个静态色回落，避免老主题没有该令牌时点不可见）。
 * 可见文案一律来自 {@link HUB_STRINGS}（hub-strings.js）——组件里不再存第二份副本，
 * locale 服务不可用时直接用其中的 `zh` 回落。
 *
 * ## 两组条目
 *
 * 状态栏一行里并排两组（中间用一条竖直分隔线断开）：
 *
 *   - **状态会话**（`t('label')`）：当下需要你处理 / 正在跑的会话，默认显示 3 条 + `+N`；
 *   - **最近会话**（`t('recent.label')`）：状态组里没有的会话按更新时间取最近若干个
 *     （默认 {@link DEFAULT_RECENT_ROWS} 个，可在插件详情页调），同样默认显示 3 条 + `+N`，
 *     作为「刚才那个会话」的回头入口；两组不会出现同一个会话。
 *
 * ## 滚轮与「不参与滚动」的导航
 *
 * 状态栏拆成两层：外层 `.dsh-hub` 是不滚动的固定带（`‹ ›` 导航按钮常驻左端），内层
 * `.dsh-hub__scroller` 才是 `overflow-x: auto`（滚动条隐藏）的 chip 区。鼠标只有纵向滚轮，
 * 浏览器不会把它折算成横向滚动，所以组件在外层挂一个非被动的 `wheel` 监听——这样鼠标停在
 * 导航按钮上滚动时事件照样能冒泡进来——但用 {@link wheelScrollDelta} 读的是**内层**的宽度
 * 与 `scrollLeft`，改的也是内层的 `scrollLeft`。没溢出、横向意图、已经到头时一律不碰事件，
 * 交回宿主页面 / 祖先滚动容器；横向意图仍由浏览器原生处理。
 *
 * ## 组标题就是开关
 *
 * 两个组标题（`状态会话` / `最近会话`）都是按钮：点一下整组收起（只剩标题 + 条目数），
 * 再点一下展开。按钮自带 chevron 图标——展开时朝下 `⌄`、收起时旋转 90° 朝右 `›`，
 * 配合 hover 底色与 `cursor: pointer` 告诉用户「这里可以点」。
 *
 * 注意它与 `+N` 是两件事：`+N` 改的是「这一组显示 3 条还是全部」，
 * 组标题改的是「这一组还显示不显示」。收起状态只活在组件内存里（刷新页面回到默认展开）。
 *
 * ## 「状态会话」前面的会话导航
 *
 * 状态栏最左端（`状态会话` 标题之前）是两个图标按钮：`‹` 后退 / `›` 前进，沿
 * 「会话访问历史」在对话之间来回跳——DSH 没有 URL 路由，浏览器自带的返回键帮不上忙，
 * 这里补的就是那套语义（历史与游标住在 hub-history.js，组件只读快照）。
 *
 * 按钮状态完全由历史快照决定：没有可后退的会话时 `‹` 置灰并 `disabled`，同理 `›`。
 * 它是**纯导航**，不确认任何状态、不请求窗口前置，与点 chip 的跳转同一条落点。
 * 两个按钮挂在**不滚动的外层**上：chip 区横向滚到最右时它们仍固定在最左，不会被滚出视野
 * （详见下面「滚轮与『不参与滚动』的导航」）。
 *
 * ## 「最近会话」可以关掉，也可以调条数
 *
 * 第二组是否显示由配置里的 `showRecentSessions` 决定（默认显示），显示几条由
 * `recentSessionsLimit` 决定（默认 {@link DEFAULT_RECENT_ROWS}，越界值由模型层的
 * {@link normalizeRecentRows} 夹住）。两个设置入口在**插件详情页的设置区块**
 * （{@link createHubSettingsPanel}，注册进 `plugins.bundle.config`）。
 * 关掉后只渲染「状态会话」一组，导航按钮、滚轮、分组折叠等都不受影响。
 *
 * @module dsh-session-status-hub/hub-ui
 */

/**
 * 极简文案函数工厂：只在 locale 服务缺失时使用。
 *
 * @param {object} dict 键 → 文案。
 * @returns {(key: string, params?: object) => string} 文案函数。
 */
function createFallbackT(dict) {
  return (key, params) => {
    const text = dict[key] ?? key
    return params === undefined ? text : text.replace(/\{(\w+)\}/g, (match, name) => String(params[name] ?? match))
  }
}

/**
 * 「最近会话」组一次铺开几条（其余收在 `+N` 里）。
 *
 * 与「上限」是两件事：上限（配置里的 `recentSessionsLimit`）决定这一组**留**几条，
 * 这里决定默认**看得见**几条。设置区块的说明文字里那个「前 N 条」就用这个常量算，
 * 所以改成 4 条时界面说法会跟着变，不会出现「文案说 3、实际铺 4」。
 */
const RECENT_VISIBLE_ROWS = 3

/**
 * 创建状态栏组件。
 * @param {object} React React 运行时（由客户端模块表提供）。
 * @param {{
 *   openSession: (sessionId: string, options?: { raise?: boolean }) => void,
 *   ackError: (sessionId: string, seq: number|null) => void,
 *   acks: { subscribe: (listener: () => void) => () => void, getSnapshot: () => object },
 *   unread?: { subscribe: (listener: () => void) => () => void, getSnapshot: () => object },
 *   drafts?: { subscribe: (listener: () => void) => () => void, getSnapshot: () => object },
 *   jobs?: { subscribe: (listener: () => void) => () => void, getSnapshot: () => object },
 *   history?: { subscribe: (listener: () => void) => () => void, getSnapshot: () => object },
 *   goBack?: () => boolean,
 *   goForward?: () => boolean,
 *   settings?: { subscribe: (listener: () => void) => () => void, getSnapshot: () => object },
 * }} deps 由 client-main 注入的动作、确认表、「后台完成」记账、草稿表、后台任务表、
 * 会话导航历史与状态栏显示设置（后五者可选）。
 * @param {'header'|'chrome'} [variant] 渲染位置：会话标题前，或 Windows 顶栏（运行时自动避开原生菜单与其他顶栏按钮）。
 * @returns {Function} React 函数组件。
 */
function createSessionHubRail(React, deps, variant = 'header') {
  const h = React.createElement
  const EMPTY_LIST = { byId: {}, projectionsBySession: {} }
  const EMPTY_STATUSES = new Map()
  const EMPTY_UNREAD = {}
  const EMPTY_DRAFTS = {}
  const EMPTY_JOBS = {}
  /** 归档集合的缺省值：没有 `useWorkspaces` 时不做归档过滤（组件照常渲染）。 */
  const EMPTY_ARCHIVED = Object.freeze([])
  /** 「后台完成」记账的缺省仓库：没有注入时组件照常渲染，只是没有补记的绿点。 */
  const EMPTY_STORE = { subscribe: () => () => {}, getSnapshot: () => EMPTY_UNREAD }
  /** 草稿表的缺省仓库：没有注入时组件照常渲染，只是没有「未开始」灰点。 */
  const EMPTY_DRAFT_STORE = { subscribe: () => () => {}, getSnapshot: () => EMPTY_DRAFTS }
  /** 后台任务表的缺省仓库：没有注入时组件照常渲染，只是没有「后台任务」青圈。 */
  const EMPTY_JOBS_STORE = { subscribe: () => () => {}, getSnapshot: () => EMPTY_JOBS }
  /** 会话导航历史的缺省快照：没有注入时两个按钮都置灰（没有可去的地方）。 */
  const EMPTY_NAV = Object.freeze({ entries: Object.freeze([]), index: -1, canBack: false, canForward: false })
  const EMPTY_NAV_STORE = { subscribe: () => () => {}, getSnapshot: () => EMPTY_NAV }
  /** 显示设置的缺省快照：没有注入时按默认值（显示「最近会话」、默认条数）渲染。 */
  const DEFAULT_SETTINGS = Object.freeze({
    showRecentSessions: true,
    recentSessionsLimit: DEFAULT_RECENT_ROWS,
  })
  const EMPTY_SETTINGS_STORE = { subscribe: () => () => {}, getSnapshot: () => DEFAULT_SETTINGS }

  /** 文案回落：插槽没有绑定 locale 时也能显示中文。 */
  const fallbackT = createFallbackT(HUB_STRINGS.zh)

  /** 没有插槽钩子时的安全回落（只会在测试或异常组合里用到）。 */
  const useEmptySessions = () => EMPTY_LIST
  const useEmptyStatuses = () => EMPTY_STATUSES
  const useEmptyWorkspaces = () => EMPTY_ARCHIVED

  /**
   * 订阅一个快照仓库；React 18+ 用 useSyncExternalStore，旧版本退化为强制刷新。
   * @param {object} store 快照仓库。
   * @returns {object} 当前快照。
   */
  function useSnapshot(store) {
    if (typeof React.useSyncExternalStore === 'function') {
      return React.useSyncExternalStore(store.subscribe, store.getSnapshot)
    }
    const [, force] = React.useState(0)
    React.useEffect(() => store.subscribe(() => force((n) => n + 1)), [store])
    return store.getSnapshot()
  }

  const CSS = [
    // 外层是**不滚动**的固定带：`‹ ›` 导航挂在这里，chip 区怎么横滚都带不走它。
    // 内层才是真正可滚的区域（flex:1 吃掉剩余宽度，min-width:0 允许被压到小于内容宽）。
    '.dsh-hub{display:flex;align-items:center;gap:6px;min-width:0;max-width:min(46vw,700px);padding:2px 4px 2px 0;font:inherit}',
    '.dsh-hub__scroller{display:flex;align-items:center;gap:inherit;flex:1 1 auto;min-width:0;overflow-x:auto;overflow-y:hidden;scrollbar-width:none}',
    // 滚动条只藏在内层：外层根本没有滚动条，浏览器也不会给它造一条。
    '.dsh-hub__scroller::-webkit-scrollbar{display:none}',
    '.dsh-hub__label{flex:none;font-size:11px;line-height:1;color:var(--dsw-alias-label-secondary);letter-spacing:.04em;margin-right:2px;user-select:none;white-space:nowrap}',
    // 会话导航（「状态会话」前面的 ‹ ›）：纯图标按钮，尺寸与组标题对齐，
    // 让「一行高度」在视觉上保持一条线；不可用时不隐藏（隐藏会让布局跳动），
    // 只降透明度并 disabled，一眼能看出「这里有功能，但现在没得退」。
    '.dsh-hub__navgroup{display:inline-flex;align-items:center;gap:2px;flex:none}',
    '.dsh-hub__navbtn{flex:none;display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;padding:0;border:1px solid transparent;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;transition:background .12s ease,color .12s ease,border-color .12s ease,opacity .12s ease}',
    '.dsh-hub__navbtn:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2);border-color:var(--dsw-alias-border-l1);color:var(--dsw-alias-label-primary)}',
    '.dsh-hub__navbtn:active:not(:disabled){background:var(--dsw-alias-bg-layer-1)}',
    '.dsh-hub__navbtn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}',
    '.dsh-hub__navbtn:disabled{opacity:.4;cursor:default}',
    // 组标题本身就是开关：点一下整组收起 / 展开。因此它必须有可点的手感——
    // cursor:pointer + hover 底色与文字提亮 + focus-visible 描边，缺一样用户就只会去点 chip。
    '.dsh-hub__labelbtn{display:inline-flex;align-items:center;gap:3px;flex:none;height:22px;margin-right:2px;padding:0 5px;border:1px solid transparent;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;line-height:1;letter-spacing:.04em;white-space:nowrap;cursor:pointer;user-select:none;transition:background .12s ease,color .12s ease,border-color .12s ease}',
    '.dsh-hub__labelbtn:hover{background:var(--dsw-alias-bg-layer-2);border-color:var(--dsw-alias-border-l1);color:var(--dsw-alias-label-primary)}',
    '.dsh-hub__labelbtn:active{background:var(--dsw-alias-bg-layer-1)}',
    '.dsh-hub__labelbtn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}',
    // chevron：展开时朝下（⌄），收起时旋转 -90° 变成朝右（›），过渡让它看起来是「转向」而不是跳变。
    '.dsh-hub__chevron{flex:none;transition:transform .12s ease}',
    '.dsh-hub__labelbtn--collapsed .dsh-hub__chevron{transform:rotate(-90deg)}',
    // 收起时用小号数字提示「里面还有几条」，这样折起来也不丢信息（不用强调色）。
    '.dsh-hub__count{flex:none;font-size:10px;line-height:1;color:var(--dsw-alias-label-tertiary)}',
    '.dsh-hub__idle{flex:none;display:inline-flex;align-items:center;height:26px;padding:0 9px;border:1px solid var(--dsw-alias-border-l1);border-radius:999px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);font-size:12px;line-height:1;white-space:nowrap}',
    '.dsh-hub__chip{flex:none;display:inline-flex;align-items:center;gap:6px;max-width:190px;height:26px;padding:0 9px;border:1px solid var(--dsw-alias-border-l1);border-radius:999px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;line-height:1;cursor:pointer;transition:background .12s ease,border-color .12s ease}',
    '.dsh-hub__chip:hover{background:var(--dsw-alias-bg-layer-2);border-color:var(--dsw-alias-border-l2)}',
    '.dsh-hub__chip:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}',
    '.dsh-hub__dot{flex:none;width:8px;height:8px;border-radius:50%;background:var(--dsw-alias-state-idle-primary)}',
    '.dsh-hub__chip--answer .dsh-hub__dot{background:var(--dsw-alias-state-warn-primary)}',
    '.dsh-hub__chip--error .dsh-hub__dot{background:var(--dsw-alias-state-error-primary)}',
    '.dsh-hub__chip--running .dsh-hub__dot{background:var(--dsw-static-blue-400,#60a5fa);animation:dsh-hub-pulse 1.4s ease-in-out infinite}',
    '.dsh-hub__chip--unread .dsh-hub__dot{background:var(--dsw-alias-state-success-primary)}',
    // 「未开始」用主题里的三级文字灰：比空闲点更清楚，又比红 / 黄 / 绿低调。
    '.dsh-hub__chip--draft .dsh-hub__dot{background:var(--dsw-alias-label-tertiary)}',
    // 「后台任务」用**实心青色点**，形状与其余状态点完全一致（8px 圆、无描边、无动画），
    // 只在色相上区分：红（报错）→ 黄（等待回答）→ 绿（待查看）→ 蓝（运行中）→ 灰（未开始）
    // → 青（后台任务）。青刻意取蓝与绿之间的色相（hsl(173,80%,40%)），读起来就是
    // 「比运行中更靠后、比待查看更冷」的一档。
    // 主题静态词表只有 amber / blue / deepseek / green / neutral / red / violet 七个家族，
    // 没有青色令牌，所以这里直接写字面值，并留成 var() 形式：将来主题若补上
    // --dsw-static-teal-500 会自动接管，两套主题都不必再改这一行。
    '.dsh-hub__chip--jobs .dsh-hub__dot{background:var(--dsw-static-teal-500,#14b8a6)}',
    '.dsh-hub__title{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.dsh-hub__state{flex:none;font-size:10px;line-height:1;color:var(--dsw-alias-label-secondary)}',
    '.dsh-hub__more{flex:none;display:inline-flex;align-items:center;height:26px;padding:0 9px;border:1px dashed var(--dsw-alias-border-l2);border-radius:999px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;line-height:1;cursor:pointer;white-space:nowrap}',
    '.dsh-hub__more:hover{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary)}',
    '.dsh-hub__more:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}',
    // 两组条目（状态会话 / 最近会话）：组内间距继承外层 gap（header 6px、chrome 4px），
    // 组本身不允许被压缩，否则窄窗口下两组会互相挤成省略号。
    '.dsh-hub__group{display:inline-flex;align-items:center;gap:inherit;flex:none;min-width:0}',
    // 两组之间一条竖直分隔线：两串 chip 直接相连时，读不出哪几条是需要处理的、哪几条是最近去过。
    '.dsh-hub__group--recent{border-left:1px solid var(--dsw-alias-border-l1);padding-left:8px}',
    // Windows 顶栏变体：fixed 在「应用 / 编辑」菜单之后，高度跟随原生顶栏（40px）。
    // 左偏移与最大宽度优先用组件运行时测出的 --dsh-hub-chrome-left / --dsh-hub-chrome-max-width：
    // 宿主多一个「帮助」菜单或别的插件往顶栏加按钮时，状态栏会自动让到空档里，不再压住对方。
    // 这两个变量量不到时的兜底才是旧的写死偏移（--dsh-windows-menu-start 由侧栏发布：
    // 展开 48px / 收起 84px；菜单本体约 100px）。
    '.dsh-hub--chrome{position:fixed;top:0;left:var(--dsh-hub-chrome-left,calc(var(--dsh-windows-menu-start,48px) + 108px));height:var(--dsh-windows-titlebar-height,40px);max-width:var(--dsh-hub-chrome-max-width,calc(100vw - 460px));padding:0 8px 0 0;gap:4px;z-index:1090;pointer-events:auto;-webkit-app-region:no-drag}',
    '.dsh-hub--chrome .dsh-hub__chip,.dsh-hub--chrome .dsh-hub__idle,.dsh-hub--chrome .dsh-hub__more{height:24px;padding:0 8px;font-size:11px;background:var(--dsw-specific-sidebar-fill)}',
    '.dsh-hub--chrome .dsh-hub__chip{max-width:180px}',
    // 顶栏变体里控件整体矮 2px，导航按钮跟着收，保证与 chip 中线对齐。
    '.dsh-hub--chrome .dsh-hub__navbtn{width:20px;height:20px}',
    '.dsh-hub--chrome .dsh-hub__label{font-size:11px}',
    '.dsh-hub--chrome .dsh-hub__state{font-size:9px}',
    // 「最近会话」chip：没有状态点，只用次级文字色，视觉上明显弱于状态会话组——
    // 它是回头入口，不是「需要你处理」的提示。
    '.dsh-hub .dsh-hub__chip--recent{max-width:150px;color:var(--dsw-alias-label-secondary)}',
    '.dsh-hub .dsh-hub__chip--recent:hover{color:var(--dsw-alias-label-primary)}',
    'html:not([data-windows-titlebar]) .dsh-hub--chrome{display:none}',
    'html[data-windows-titlebar] .dsh-hub--header{display:none}',
    '@keyframes dsh-hub-pulse{0%,100%{opacity:1}50%{opacity:.35}}',
    '@media (prefers-reduced-motion:reduce){.dsh-hub__chip--running .dsh-hub__dot{animation:none}}',
  ].join('')

  return function SessionHubRail(props) {
    const t = typeof props?.t === 'function' ? props.t : fallbackT
    const useSessions = typeof props?.useSessions === 'function' ? props.useSessions : useEmptySessions
    const useSessionStatus = typeof props?.useSessionStatus === 'function' ? props.useSessionStatus : useEmptyStatuses
    const list = useSessions((value) => value)
    const statuses = useSessionStatus((value) => value)
    // 归档集合来自工作区注册表的根级 hook（`useWorkspaces` 的 `archivedSessionIds`）：
    // 会话列表行里没有「已归档」字段，归档只存在于这份全局集合里。选择器只挑出这个数组，
    // 快照的其他字段变化（工作区标题、顺序等）不会引来重渲染。
    const useWorkspaces = typeof props?.useWorkspaces === 'function' ? props.useWorkspaces : useEmptyWorkspaces
    const archivedIds = useWorkspaces((value) => (
      Array.isArray(value?.archivedSessionIds) ? value.archivedSessionIds : EMPTY_ARCHIVED
    ))
    const ackErrors = useSnapshot(deps.acks)
    // 官方的 completionUnread 对主视图会话永不置位；「窗口在后台时跑完」的绿点来自
    // 本插件的补记（client-main 的 localUnread），这里必须一起喂给模型。
    const localUnread = useSnapshot(deps.unread ?? EMPTY_STORE)
    // 草稿表只带 `{ chars }`（不含正文）；没有注入时退化为空表。
    const drafts = useSnapshot(deps.drafts ?? EMPTY_DRAFT_STORE)
    // 后台任务表：`{ [sessionId]: { count, label } }`（宿主半 `/jobs` 路由的轮询快照，
    // 只有计数与首个任务标签）；没有注入时退化为空表。
    const jobs = useSnapshot(deps.jobs ?? EMPTY_JOBS_STORE)
    // 会话导航历史：只读快照，用来决定 ‹ › 两个按钮此刻可不可点。
    const nav = useSnapshot(deps.history ?? EMPTY_NAV_STORE)
    // 状态栏显示设置：「是否显示最近会话组」与「这一组留几条」（插件详情页的设置区块可改）。
    const settings = useSnapshot(deps.settings ?? EMPTY_SETTINGS_STORE)
    const showRecent = settings?.showRecentSessions !== false
    // 条数走模型层的归一化：配置是用户手改得动的数据，越界 / 坏类型都在这里被夹回来。
    const recentLimit = normalizeRecentRows(settings?.recentSessionsLimit)
    const rows = deriveHubRows({
      list,
      statuses,
      ackErrors,
      localUnread,
      drafts,
      jobs,
      blankTitle: t('blank.title'),
      archivedIds,
      now: Date.now(),
    })
    // 「最近会话」：状态组里没有的会话按更新时间取最近几条（默认 10，可设置），
    // 作为回头入口。判据与排序都在模型层（deriveRecentRows），这里只负责渲染。
    // 设置里关掉「最近会话」时连推导都省掉（少一次排序，也避免上游改动时白算）。
    const recentRows = showRecent ? deriveRecentRows({
      list,
      statusRows: rows,
      limit: recentLimit,
      blankTitle: t('blank.title'),
      archivedIds,
    }) : []
    const [expanded, setExpanded] = React.useState(false)
    // 「最近会话」组的「铺开 RECENT_VISIBLE_ROWS 条 → 全部」（与状态组的 `expanded` 同一套路，各自独立）。
    const [recentExpanded, setRecentExpanded] = React.useState(false)
    // 两组各自的「整组收起」开关：点组标题切换。它与 `expanded`（3 条 → 全部）是两件事：
    //   - expanded：这一组显示多少条（默认 3 条，其余收在 +N 里）；
    //   - collapsed：这一组还显不显示（收起后只剩标题，方便窄窗口 / 不想看时腾地方）。
    const [statusCollapsed, setStatusCollapsed] = React.useState(false)
    const [recentCollapsed, setRecentCollapsed] = React.useState(false)
    const visibleRows = expanded ? rows : rows.slice(0, 3)
    const hiddenCount = rows.length - visibleRows.length
    const visibleRecentRows = recentExpanded ? recentRows : recentRows.slice(0, RECENT_VISIBLE_ROWS)
    const hiddenRecentCount = recentRows.length - visibleRecentRows.length

    // 滚轮横向滚动：chip 区是一行横向排列的条目，溢出时只有纵向滚轮可用，浏览器不会自动折算。
    // 用原生监听（`passive: false`）而不是 React 的 onWheel：React 把 wheel 挂在根上且是
    // 被动监听，拿不到 preventDefault，滚轮会同时带动宿主页面 / 祖先滚动容器。
    //
    // 监听挂在**外层固定带**上（导航按钮上的滚轮事件也冒泡得到），但读 / 写的都是内层
    // `scrollerRef` 的尺寸与 `scrollLeft`：外层自己不滚，因此 ‹ › 永远钉在最左端。
    const railRef = typeof React.useRef === 'function' ? React.useRef(null) : null
    const scrollerRef = typeof React.useRef === 'function' ? React.useRef(null) : null
    React.useEffect(() => {
      const rail = railRef?.current
      const node = scrollerRef?.current
      if (rail === null || rail === undefined || typeof rail.addEventListener !== 'function') return undefined
      if (node === null || node === undefined) return undefined
      const onWheel = (event) => {
        const delta = wheelScrollDelta({
          deltaX: event.deltaX,
          deltaY: event.deltaY,
          deltaMode: event.deltaMode,
          scrollWidth: node.scrollWidth,
          clientWidth: node.clientWidth,
          scrollLeft: node.scrollLeft,
        })
        // 0 = 没溢出 / 横向意图 / 已到边界：不碰事件，让宿主页面 / 祖先滚动容器照常滚。
        if (delta === 0) return
        node.scrollLeft += delta
        try {
          event.preventDefault()
        } catch {
          /* 被动监听环境下拿不到：位置已经改了，忽略 */
        }
      }
      rail.addEventListener('wheel', onWheel, { passive: false })
      return () => {
        try {
          rail.removeEventListener('wheel', onWheel)
        } catch {
          /* 节点已经卸载 */
        }
      }
    }, [railRef, scrollerRef])

    // Windows 顶栏变体的自适应占位：只读测量原生菜单栏与顶栏里其他插件的按钮，
    // 把可用位置 / 最大宽度写回自身 CSS 变量，避免写死偏移被多出来的按钮压住。
    //
    // 监听三类变化：
    //   - 窗口尺寸（resize）；
    //   - 原生菜单栏尺寸（ResizeObserver，例如切换语言后菜单变宽）；
    //   - DOM 变化（MutationObserver）：只关心 body / html 直属、shell.overlay 内部、
    //     以及侧栏折叠标记（data-sidebar-collapsed，会改变 --dsh-windows-menu-start）。
    //     聊天流式输出等主区域里的高频改动不触发重测。
    // 测量通过 requestAnimationFrame 合并到每帧最多一次；量不到原生菜单栏时不写变量，
    // 让 CSS 里的旧偏移继续兜底（非桌面端、宿主改版、单元测试环境都走这条路）。
    React.useEffect(() => {
      if (variant !== 'chrome') return undefined
      if (typeof document === 'undefined' || typeof window === 'undefined') return undefined
      const rail = railRef?.current
      if (rail === null || rail === undefined || typeof rail.getBoundingClientRect !== 'function') return undefined
      if (typeof measureTitlebarChrome !== 'function') return undefined

      let frame = null
      let disposed = false
      const cancel = () => {
        if (frame === null) return
        if (typeof window.cancelAnimationFrame === 'function') window.cancelAnimationFrame(frame)
        else window.clearTimeout(frame)
        frame = null
      }
      const apply = () => {
        frame = null
        if (disposed) return
        let placement = null
        try {
          placement = measureTitlebarChrome(document, rail)
        } catch {
          placement = null
        }
        if (placement === null) {
          rail.style?.removeProperty?.('--dsh-hub-chrome-left')
          rail.style?.removeProperty?.('--dsh-hub-chrome-max-width')
          return
        }
        rail.style?.setProperty?.('--dsh-hub-chrome-left', `${placement.left}px`)
        rail.style?.setProperty?.('--dsh-hub-chrome-max-width', `${placement.maxWidth}px`)
      }
      const schedule = () => {
        if (disposed || frame !== null) return
        if (typeof window.requestAnimationFrame === 'function') frame = window.requestAnimationFrame(apply)
        else frame = window.setTimeout(apply, 16)
      }

      // 原生菜单栏宽度变化（语言切换、宿主加菜单项）时重测。
      const resizeObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(schedule) : null
      const observedMenus = new Set()
      const observeMenu = () => {
        if (resizeObserver === null) return
        const host = typeof document.querySelector === 'function' ? document.querySelector('[data-windows-menu]') : null
        if (host === null || host === undefined) return
        const menubar = host.shadowRoot?.querySelector?.('[role="menubar"]') ?? host
        if (!observedMenus.has(menubar)) {
          observedMenus.add(menubar)
          resizeObserver.observe(menubar)
        }
      }

      // DOM 变化：只对与顶栏相关的变化安排重测，避免主区域高频渲染拖着重排。
      const overlay = typeof document.querySelector === 'function' ? document.querySelector('[data-shell-overlay]') : null
      const rootNode = typeof document.getElementById === 'function' ? document.getElementById('root') : null
      const relevant = (record) => {
        const target = record?.target
        if (target === document.body || target === document.documentElement) return true
        if (target === null || target === undefined) return false
        if (rail === target || (typeof rail.contains === 'function' && rail.contains(target))) return false
        if (overlay !== null && overlay !== undefined && overlay.contains(target)) return true
        if (record?.type === 'attributes' && record.attributeName === 'data-sidebar-collapsed') return true
        if (rootNode !== null && rootNode !== undefined && rootNode.contains(target)) return false
        return true
      }
      const mutationObserver = typeof MutationObserver === 'function'
        ? new MutationObserver((records) => {
          for (const record of records) {
            if (relevant(record)) {
              observeMenu()
              schedule()
              return
            }
          }
        })
        : null
      if (mutationObserver !== null) {
        mutationObserver.observe(document.body, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['style', 'class', 'hidden', 'data-sidebar-collapsed', 'data-windows-titlebar', 'lang'],
        })
        if (document.documentElement !== null && document.documentElement !== undefined) {
          mutationObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'class', 'data-windows-titlebar'] })
        }
      }

      window.addEventListener('resize', schedule)
      observeMenu()
      schedule()
      return () => {
        disposed = true
        cancel()
        window.removeEventListener('resize', schedule)
        mutationObserver?.disconnect?.()
        resizeObserver?.disconnect?.()
        observedMenus.clear()
      }
    }, [railRef, scrollerRef, variant])

    /**
     * 造一个组标题按钮：点击整组收起 / 展开，chevron 图标随之转向。
     *
     * 收起时把「里面还有几条」用小号灰字补在标题后面，避免折起来就完全看不到信息；
     * `aria-expanded` 让读屏也知道这是可折叠区域。
     * @param {string} key React key。
     * @param {'status'|'recent'} group 组标识（同时写进 data 属性，便于诊断与测试定位）。
     * @param {string} label 可见标题文案。
     * @param {boolean} collapsed 当前是否收起。
     * @param {number} count 该组里有多少条（收起时用作提示）。
     * @param {() => void} onToggle 切换回调。
     * @returns {object} 标题按钮节点。
     */
    const groupToggle = (key, group, label, collapsed, count, onToggle) => h('button', {
      key,
      type: 'button',
      className: `dsh-hub__label dsh-hub__labelbtn${collapsed ? ' dsh-hub__labelbtn--collapsed' : ''}`,
      'data-dsh-hub-group-toggle': group,
      'aria-expanded': !collapsed,
      title: t(collapsed ? 'group.expand' : 'group.collapse', { label }),
      'aria-label': t(collapsed ? 'group.expand' : 'group.collapse', { label }),
      onClick: onToggle,
    }, [
      // 自绘 chevron：不引图标库、不依赖字体，靠 CSS rotate 完成「展开 ⌄ / 收起 ›」的转向。
      h('svg', {
        key: 'chevron',
        className: 'dsh-hub__chevron',
        viewBox: '0 0 16 16',
        width: 10,
        height: 10,
        'aria-hidden': 'true',
        focusable: 'false',
      }, h('path', {
        d: 'M4 6l4 4 4-4',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.8,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      })),
      h('span', { key: 'text' }, label),
      collapsed && count > 0 ? h('span', { key: 'count', className: 'dsh-hub__count' }, String(count)) : null,
    ])

    // 外层 children：样式 + 常驻导航 + 一个可横滚的 chip 区（两组条目都放进后者）。
    // 导航按钮**不能**放进滚动区，否则滚到右侧时 ‹ › 会被一起滚出视野。
    const children = [h('style', { key: 'style' }, CSS)]
    const scrollerChildren = []

    // ---- 会话导航：「状态会话」前一排 ‹ ›，沿访问历史在对话之间来回跳 ----
    //
    // DSH 没有 URL 路由，浏览器自带的返回键回到的是「上一次整页」，不是「上一个对话」；
    // 这里补上浏览器语义：每打开一个会话就压一次历史（记录点在 client-main 的观察里，
    // 因此侧栏点击 / chip / 通知点击都会进历史），按钮只负责沿游标前后移动。
    //
    // 按钮**永远渲染**：不可用时置灰 + disabled，位置固定，不会因为「历史为空时少画两个
    // 按钮」让整排 chip 左右跳动。
    const goBack = typeof deps.goBack === 'function' ? deps.goBack : null
    const goForward = typeof deps.goForward === 'function' ? deps.goForward : null

    /**
     * 造一个导航图标按钮。
     *
     * @param {string} key React key。
     * @param {'back'|'forward'} direction 方向（同时写进 data 属性，便于诊断与测试定位）。
     * @param {string} label 悬停提示与无障碍名称。
     * @param {boolean} enabled 此刻是否可点（由历史快照的 canBack / canForward 决定）。
     * @param {(() => void)|null} onClick 点击回调；不可用时为 null。
     * @returns {object} 按钮节点。
     */
    const navButton = (key, direction, label, enabled, onClick) => h('button', {
      key,
      type: 'button',
      className: 'dsh-hub__navbtn',
      'data-dsh-hub-nav': direction,
      title: label,
      'aria-label': label,
      disabled: !enabled,
      onClick: enabled ? onClick : undefined,
    }, [
      // 自绘 chevron：与组标题同一个套路——不引图标库、不依赖字体，只换 path。
      h('svg', {
        key: 'icon',
        viewBox: '0 0 16 16',
        width: 12,
        height: 12,
        'aria-hidden': 'true',
        focusable: 'false',
      }, h('path', {
        d: direction === 'back' ? 'M10 3L5 8l5 5' : 'M6 3l5 5-5 5',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.8,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      })),
    ])

    children.push(h('span', {
      key: 'nav',
      className: 'dsh-hub__navgroup',
      role: 'group',
      'aria-label': t('nav.aria'),
    }, [
      navButton('nav-back', 'back', t('nav.back'), nav?.canBack === true && goBack !== null, goBack),
      navButton('nav-forward', 'forward', t('nav.forward'), nav?.canForward === true && goForward !== null, goForward),
    ]))

    // ---- 第一组：状态会话（需要你处理 / 正在跑的会话 + 未发送草稿）----
    const statusChildren = [
      groupToggle('label', 'status', t('label'), statusCollapsed, rows.length,
        () => setStatusCollapsed((value) => !value)),
    ]
    if (statusCollapsed) {
      // 收起：只留标题（数字提示由 groupToggle 负责），一条 chip 都不渲染。
    } else if (rows.length === 0) {
      statusChildren.push(h('span', { key: 'idle', className: 'dsh-hub__idle' }, t('idle')))
    } else {
      for (const row of visibleRows) {
        const stateLabel = t(`state.${row.state}`)
        // 「后台任务」附带任务数（>1 显示 ×N）与首个任务标签（只有悬停提示读得到）：
        // 让人不用切过去就知道是哪个命令还在跑。
        const isJobs = row.state === 'jobs'
        const jobCountText = isJobs && Number.isInteger(row.jobCount) && row.jobCount > 1 ? ` ×${row.jobCount}` : ''
        const jobLabelText = isJobs && typeof row.jobLabel === 'string' && row.jobLabel !== ''
          ? ` · ${row.jobLabel}`
          : ''
        // 「运行中」有两种真相：这个会话自己的回合在跑，或者父回合已经结束、子智能体还在跑
        // （数据见 hub-model 的 runningSubagentCountOf）。后者的关键信息是「有几个子智能体」，
        // 所以这一格直接说子智能体（官方侧栏同款：那条状态行也换成「N 个子智能体运行中」）——
        // 蓝点本身已经表达了「正在干活」，把两句话叠在一起只会把标题挤成省略号。
        const subagentCount = Number.isInteger(row.subagentCount) && row.subagentCount > 0 ? row.subagentCount : 0
        const subagentText = subagentCount > 0 ? t('state.subagents', { count: subagentCount }) : ''
        const chipStateText = subagentText !== '' ? subagentText : `${stateLabel}${jobCountText}`
        // 悬停 / 无障碍提示把两件事都写全（可见那一格省略的部分由它补上）；
        // 没有子智能体时，提示与可见文本仍然是同一句，不会各说各的。
        const chipHint = `${subagentText !== '' ? `${stateLabel}（${subagentText}）` : chipStateText}：${row.title}${jobLabelText}`
        statusChildren.push(h('button', {
          key: row.id,
          type: 'button',
          className: `dsh-hub__chip dsh-hub__chip--${row.state}`,
          title: chipHint,
          'aria-label': chipHint,
          onClick: () => {
            try {
              deps.ackError(row.id, row.errorSeq)
            } catch (error) {
              console.warn('[dsh-session-status-hub] 确认报错失败', error)
            }
            // 点击 chip 时窗口本来就在前台：只做应用内跳转，不请求窗口前置，
            // 避免触发 Win32 的窗口状态处理（最大化被 SW_RESTORE 打回普通尺寸）。
            deps.openSession(row.id, { raise: false })
          },
        },
        h('span', { className: 'dsh-hub__dot', 'aria-hidden': 'true' }),
        h('span', { className: 'dsh-hub__title' }, row.title),
        h('span', { className: 'dsh-hub__state' }, chipStateText)))
      }
      if (hiddenCount > 0) {
        statusChildren.push(h('button', {
          key: 'more',
          type: 'button',
          className: 'dsh-hub__more',
          title: t('more', { count: hiddenCount }),
          'aria-label': t('more', { count: hiddenCount }),
          onClick: () => setExpanded(true),
        }, `+${hiddenCount}`))
      } else if (expanded && rows.length > 3) {
        statusChildren.push(h('button', {
          key: 'collapse',
          type: 'button',
          className: 'dsh-hub__more',
          onClick: () => setExpanded(false),
        }, t('collapse')))
      }
    }
    scrollerChildren.push(h('span', {
      key: 'status',
      className: 'dsh-hub__group dsh-hub__group--status',
      role: 'group',
      'aria-label': t('aria', { count: rows.length }),
    }, statusChildren))

    // ---- 第二组：最近会话（刚读完 / 刚确认 / 刚跑完的会话回头入口，条数可设置）----
    // 这一组与第一组同一套路：模型层按 `recentSessionsLimit` 截好上限（默认 10），
    // 渲染层只铺开前 3 条，其余收在 `+N` 里——上限管「留几条」，`+N` 管「铺开几条」。
    if (recentRows.length > 0) {
      const recentChildren = [
        groupToggle('label', 'recent', t('recent.label'), recentCollapsed, recentRows.length,
          () => setRecentCollapsed((value) => !value)),
      ]
      if (!recentCollapsed) {
        for (const row of visibleRecentRows) {
          recentChildren.push(h('button', {
            key: row.id,
            type: 'button',
            className: 'dsh-hub__chip dsh-hub__chip--recent',
            title: `${t('recent.label')}：${row.title}`,
            'aria-label': `${t('recent.label')}：${row.title}`,
            // 最近会话没有状态可确认，只需跳转。
            onClick: () => deps.openSession(row.id, { raise: false }),
          },
          h('span', { className: 'dsh-hub__title' }, row.title)))
        }
        // 与状态组同款：默认 3 条，其余收在 `+N` 里，展开后可以「收起」收回 3 条。
        if (hiddenRecentCount > 0) {
          recentChildren.push(h('button', {
            key: 'recent-more',
            type: 'button',
            className: 'dsh-hub__more',
            title: t('recent.more', { count: hiddenRecentCount }),
            'aria-label': t('recent.more', { count: hiddenRecentCount }),
            onClick: () => setRecentExpanded(true),
          }, `+${hiddenRecentCount}`))
        } else if (recentExpanded && recentRows.length > RECENT_VISIBLE_ROWS) {
          recentChildren.push(h('button', {
            key: 'recent-collapse',
            type: 'button',
            className: 'dsh-hub__more',
            title: t('collapse'),
            onClick: () => setRecentExpanded(false),
          }, t('collapse')))
        }
      }
      scrollerChildren.push(h('span', {
        key: 'recent',
        className: 'dsh-hub__group dsh-hub__group--recent',
        role: 'group',
        'aria-label': t('recent.aria', { count: recentRows.length }),
      }, recentChildren))
    }

    // 两组条目都装进内层滚动区：只有它会横滚，导航按钮留在外层固定带上。
    children.push(h('div', {
      key: 'scroller',
      className: 'dsh-hub__scroller',
      'data-dsh-hub-scroller': variant,
      ...(scrollerRef === null ? {} : { ref: scrollerRef }),
    }, scrollerChildren))

    return h('div', {
      className: `dsh-hub dsh-hub--${variant}`,
      'data-dsh-session-status-hub': variant,
      // 滚轮监听挂在外层（导航按钮上的滚轮也管用），ref 只用来 addEventListener，不参与渲染。
      ...(railRef === null ? {} : { ref: railRef }),
      // 无障碍名称交给两组各自的 aria-label（状态会话 / 最近会话），外层不再重复一份，
      // 否则读屏会把同一句话念两遍。
    }, children)
  }
}

/**
 * 创建「会话行悬停卡片里的失败提示」组件。
 *
 * ## 为什么需要它
 *
 * 侧栏会话行首那个圆点由官方 ui-workspace / ui-session 决定，只有四种：
 * 等待交互（黄）、运行中（蓝）、未读完成（绿）、空闲（不画）。它**没有「失败」态**，
 * 而 ui-session 在「running → 停止」时一律把会话记成 `completionUnread`，于是
 * **一轮因报错/中断结束的会话，行首也会显示成绿色的「已完成」**。
 *
 * 插件不能改写官方行状态机（`sidebar.session.row.leading` 只在空闲时才轮到插件渲染），
 * 所以这里用我们能控制的最近一个位置把真相补上：`sidebar.session.row.hover` 是行悬停
 * 卡片的内容位（list 插槽），在这里加一行红色提示，鼠标停在行上就能看到
 * 「本轮失败 / 本轮中断」，不会与官方绿点打架，也不去碰别人的 DOM。
 *
 * ## 数据来源
 *
 * 只读插槽标准 props：`useSessions`（会话列表快照）与 `t`；再加本插件自己的
 * 「已确认报错」表（`deps.acks`）。判据与状态栏完全一致（`failureKindOf`）。
 *
 * @param {object} React React 运行时。
 * @param {{ acks: { subscribe: (listener: () => void) => () => void, getSnapshot: () => object } }} deps
 *   本插件的确认表。
 * @returns {Function} React 函数组件。
 */
function createSessionHubRowHint(React, deps) {
  const h = React.createElement
  const EMPTY_LIST = { byId: {}, projectionsBySession: {} }
  const useEmptySessions = () => EMPTY_LIST
  const fallbackT = createFallbackT(HUB_STRINGS.zh)

  /**
   * 订阅「已确认报错」表。
   * @param {object} store 快照仓库。
   * @returns {object} 当前确认表。
   */
  function useAcks(store) {
    if (typeof React.useSyncExternalStore === 'function') {
      return React.useSyncExternalStore(store.subscribe, store.getSnapshot)
    }
    const [, force] = React.useState(0)
    React.useEffect(() => store.subscribe(() => force((n) => n + 1)), [store])
    return store.getSnapshot()
  }

  const CSS = [
    '.dsh-hub-hint{display:flex;align-items:center;gap:6px;min-width:0;font:inherit;font-size:12px;line-height:1.3;color:var(--dsw-alias-label-primary)}',
    '.dsh-hub-hint__dot{flex:none;width:8px;height:8px;border-radius:50%;background:var(--dsw-alias-state-error-primary)}',
    '.dsh-hub-hint__text{flex:none}',
    '.dsh-hub-hint__detail{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px;color:var(--dsw-alias-label-secondary)}',
  ].join('')

  return function SessionHubRowHint(props) {
    const t = typeof props?.t === 'function' ? props.t : fallbackT
    const useSessions = typeof props?.useSessions === 'function' ? props.useSessions : useEmptySessions
    const list = useSessions((value) => value)
    const ackErrors = useAcks(deps.acks)
    const sessionId = typeof props?.sessionId === 'string' ? props.sessionId : undefined
    if (sessionId === undefined) return null

    const projection = projectionOf(list, sessionId)
    const acked = Number.isInteger(ackErrors[sessionId]) ? ackErrors[sessionId] : -1
    const kind = failureKindOf(projection, acked)
    if (kind === null) return null

    const label = t(kind === 'interrupted' ? 'row.interrupted' : 'row.failed')
    const detail = typeof projection?.code === 'string' && projection.code !== '' ? projection.code : ''

    return h('div', {
      className: 'dsh-hub-hint',
      'data-dsh-session-status-hub-hint': kind,
      title: t('row.hint'),
      role: 'status',
    }, [
      h('style', { key: 'style' }, CSS),
      h('span', { key: 'dot', className: 'dsh-hub-hint__dot', 'aria-hidden': 'true' }),
      h('span', { key: 'text', className: 'dsh-hub-hint__text' }, label),
      detail === '' ? null : h('span', { key: 'detail', className: 'dsh-hub-hint__detail' }, detail),
    ])
  }
}

/**
 * 「最近会话」条数下拉的可选档位。
 *
 * 只给几档而不是随便填：这一组是回头入口，3 / 5 / 10 / 15 / 20 已经覆盖「只看刚才那两个」
 * 到「把今天的都摆出来」的全部实际需求，档位也都落在模型层
 * [{@link MIN_RECENT_ROWS}, {@link MAX_RECENT_ROWS}] 之内（单测有断言）。
 */
const RECENT_ROWS_CHOICES = Object.freeze([3, 5, 10, 15, 20])

/** 条数下拉的 `id`（`<label for>` 指过来，读屏点标签也能聚焦到下拉）。 */
const RECENT_ROWS_SELECT_ID = 'dsh-hub-recent-sessions-limit'

/**
 * 造本次渲染的条数选项：预设档位 + 当前值。
 *
 * 当前值不在预设里时补进去（用户可能从控制台写过 7 这种值）——否则 `<select>` 会显示成
 * 空白，看起来像「这一项坏了」。补进去后按升序排，选中项的位置仍然符合直觉。
 * @param {number} current 当前生效的条数（已归一化）。
 * @returns {number[]} 升序的候选条数。
 */
function recentRowsChoices(current) {
  if (RECENT_ROWS_CHOICES.includes(current)) return [...RECENT_ROWS_CHOICES]
  return [...RECENT_ROWS_CHOICES, current].sort((a, b) => a - b)
}

/**
 * 创建「插件详情页里的设置区块」组件。
 *
 * ## 为什么长在这里
 *
 * DSH 的插件管理详情页把「本插件自己的配置区块」开成一个 keyed 插槽
 * `plugins.bundle.config`（key = 包名）。我们把它注册进去，用户就能在插件详情页里
 * 直接切换状态栏的行为，不必去动 profile 的 `cordis.patch.yml`、也不必开 DevTools。
 *
 * 这套设置**只影响状态栏显示**，不走宿主半、不改投影与通知：
 *
 *   - `showRecentSessions`（默认 `true`）：是否渲染状态栏第二组「最近会话」；
 *   - `recentSessionsLimit`（默认 {@link DEFAULT_RECENT_ROWS}）：这一组最多留几条。
 *
 * 值存在客户端配置里（`localStorage` 的 `<pluginId>/config-v1`，与 `@see notify-core` 的
 * `DEFAULT_CONFIG` 同一份），由 client-main 的 `patchConfig` 包装统一落盘并广播给状态栏，
 * 因此勾选/取消、换一个条数的下一帧状态栏就跟着变，刷新页面依然生效。
 *
 * 条数用下拉而不是数字输入框：这一组是回头入口，只有几档有意义；下拉也省掉「输入框删空了
 * 该显示什么」「打一半的 1 被当成 1 条」这些边界。
 *
 * @param {object} React React 运行时（由客户端模块表提供）。
 * @param {{
 *   settings?: { subscribe: (listener: () => void) => () => void, getSnapshot: () => object },
 *   setShowRecentSessions?: (visible: boolean) => void,
 *   setRecentSessionsLimit?: (limit: number) => void,
 * }} deps 显示设置快照与两个写入动作（都来自 client-main）。
 * @returns {Function} React 函数组件。
 */
function createHubSettingsPanel(React, deps) {
  const h = React.createElement
  const fallbackT = createFallbackT(HUB_STRINGS.zh)
  /** 缺省设置：与 notify-core 的 DEFAULT_CONFIG 保持一致（显示最近会话、默认条数）。 */
  const DEFAULT_SETTINGS = Object.freeze({
    showRecentSessions: true,
    recentSessionsLimit: DEFAULT_RECENT_ROWS,
  })
  const EMPTY_SETTINGS_STORE = { subscribe: () => () => {}, getSnapshot: () => DEFAULT_SETTINGS }

  /**
   * 订阅设置快照仓库。
   * @param {object} store 快照仓库。
   * @returns {object} 当前设置。
   */
  function useSnapshot(store) {
    if (typeof React.useSyncExternalStore === 'function') {
      return React.useSyncExternalStore(store.subscribe, store.getSnapshot)
    }
    const [, force] = React.useState(0)
    React.useEffect(() => store.subscribe(() => force((n) => n + 1)), [store])
    return store.getSnapshot()
  }

  const CSS = [
    '.dsh-hub-cfg{display:flex;flex-direction:column;gap:8px;font:inherit;color:var(--dsw-alias-label-primary)}',
    '.dsh-hub-cfg__title{margin:0;font-size:12px;font-weight:600;line-height:1.4;color:var(--dsw-alias-label-secondary);letter-spacing:.02em}',
    // 整行可点：checkbox 只有 14px，点文字也能切换才是「设置行」该有的手感。
    '.dsh-hub-cfg__row{display:flex;align-items:flex-start;gap:8px;cursor:pointer;user-select:none}',
    '.dsh-hub-cfg__check{flex:none;width:14px;height:14px;margin:2px 0 0;accent-color:var(--dsw-alias-brand-primary);cursor:pointer}',
    '.dsh-hub-cfg__check:disabled{cursor:default;opacity:.5}',
    '.dsh-hub-cfg__check:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}',
    '.dsh-hub-cfg__text{display:flex;flex-direction:column;gap:2px;min-width:0}',
    '.dsh-hub-cfg__label{font-size:13px;line-height:1.4}',
    '.dsh-hub-cfg__hint{font-size:11px;line-height:1.5;color:var(--dsw-alias-label-tertiary)}',
    // 「条数」缩进到勾选框文字那一列（14px 框 + 8px 间距），读起来是上一个开关的下级设置。
    // margin-top 补一点呼吸：上级说明可能折成两三行，光靠容器 8px 间距会让人把这一项读成续行。
    '.dsh-hub-cfg__field{display:flex;flex-direction:column;gap:4px;margin:2px 0 0 22px}',
    '.dsh-hub-cfg__sublabel{font-size:12px;line-height:1.4;color:var(--dsw-alias-label-secondary)}',
    '.dsh-hub-cfg__select{align-self:flex-start;min-width:88px;margin-top:2px;padding:3px 6px;border:1px solid var(--dsw-alias-border-l1);border-radius:6px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;line-height:1.4;cursor:pointer;transition:border-color .12s ease,opacity .12s ease}',
    '.dsh-hub-cfg__select:hover:not(:disabled){border-color:var(--dsw-alias-border-l2)}',
    // 焦点环与勾选框同款（2px + 2px 偏移），避免同一区块里两种贴边距离。
    '.dsh-hub-cfg__select:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}',
    '.dsh-hub-cfg__select:disabled{opacity:.5;cursor:default}',
  ].join('')

  return function SessionHubSettings(props) {
    const t = typeof props?.t === 'function' ? props.t : fallbackT
    const settings = useSnapshot(deps.settings ?? EMPTY_SETTINGS_STORE)
    const setShowRecent = typeof deps.setShowRecentSessions === 'function' ? deps.setShowRecentSessions : null
    const setRecentLimit = typeof deps.setRecentSessionsLimit === 'function' ? deps.setRecentSessionsLimit : null
    // 只有显式 false 才算关：老配置里没有这个键时按默认显示。
    const checked = settings?.showRecentSessions !== false
    // 条数同样按模型层归一化后再显示：settings 里可能是老配置缺键、也可能是手改的越界值。
    const limit = normalizeRecentRows(settings?.recentSessionsLimit)
    // 整组关掉时条数没有落点，置灰（值仍然保留，重新勾上立刻恢复）。
    const limitDisabled = setRecentLimit === null || !checked
    // 说明文字按状态切换：置灰时若还写着「默认几条、先铺几条」就像在指挥一个坏掉的控件，
    // 而禁用控件不可聚焦，读屏用户也听不到任何解释——所以这里必须把原因说出来。
    const limitHint = !checked
      ? t('settings.recentLimit.offHint')
      // 两个数都从代码算：上限取模型层默认值，铺开条数取 RECENT_VISIBLE_ROWS，
      // 文案里不写死数字，改常量时界面不会说谎。
      : t('settings.recentLimit.hint', { limit: DEFAULT_RECENT_ROWS, visible: RECENT_VISIBLE_ROWS })

    return h('div', {
      className: 'dsh-hub-cfg',
      'data-dsh-session-status-hub-settings': 'rail',
    }, [
      h('style', { key: 'style' }, CSS),
      h('h4', { key: 'title', className: 'dsh-hub-cfg__title' }, t('settings.title')),
      h('label', { key: 'recent', className: 'dsh-hub-cfg__row' }, [
        h('input', {
          key: 'check',
          type: 'checkbox',
          className: 'dsh-hub-cfg__check',
          'data-dsh-hub-setting': 'recent-sessions',
          checked,
          disabled: setShowRecent === null,
          onChange: (event) => {
            if (setShowRecent === null) return
            setShowRecent(Boolean(event?.target?.checked))
          },
        }),
        h('span', { key: 'text', className: 'dsh-hub-cfg__text' }, [
          h('span', { key: 'label', className: 'dsh-hub-cfg__label' }, t('settings.showRecent')),
          h('span', { key: 'hint', className: 'dsh-hub-cfg__hint' }, t('settings.showRecent.hint')),
        ]),
      ]),
      h('div', { key: 'limit', className: 'dsh-hub-cfg__field' }, [
        h('label', {
          key: 'label',
          className: 'dsh-hub-cfg__sublabel',
          htmlFor: RECENT_ROWS_SELECT_ID,
        }, t('settings.recentLimit')),
        h('select', {
          key: 'select',
          id: RECENT_ROWS_SELECT_ID,
          className: 'dsh-hub-cfg__select',
          'data-dsh-hub-setting': 'recent-sessions-limit',
          value: String(limit),
          disabled: limitDisabled,
          onChange: (event) => {
            if (setRecentLimit === null) return
            // 顺手挡掉空值（`Number('')` 是 0，会被归一化成 1 条，看起来像自己跳了一档）；
            // 越界与取整交给写入方（client-main 的 setRecentSessionsLimit）。
            const raw = event?.target?.value
            if (typeof raw !== 'string' || raw === '') return
            const next = Number(raw)
            if (!Number.isFinite(next)) return
            setRecentLimit(next)
          },
        }, recentRowsChoices(limit).map((value) => h('option', {
          key: value,
          value: String(value),
        }, t('settings.recentLimit.option', { count: value })))),
        h('span', { key: 'hint', className: 'dsh-hub-cfg__hint' }, limitHint),
      ]),
    ])
  }
}
