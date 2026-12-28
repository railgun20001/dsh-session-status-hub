/**
 * dsh-session-status-hub —— 客户端 bundle（由 build/bundle.mjs 生成，请不要手改）
 *
 * 内联自 src/ 下的 15 个文件（顺序即作用域顺序）：
 *   - src/hub-identity.js     插件 id 与存储键（单一来源）
 *   - src/hub-strings.js      界面文案（单一来源）
 *   - src/hub-model.js        状态栏 / 任务栏纯逻辑
 *   - src/hub-history.js      会话导航（前进 / 后退）历史（纯逻辑）
 *   - src/hub-drafts.js       未发送草稿的读取与归一化（纯逻辑）
 *   - src/notify-core.js      通知边沿引擎（纯逻辑）
 *   - src/hub-scroll.js       侧栏会话行定位、滚动与揭示控制器
 *   - src/hub-json-store.js   localStorage JSON 读写
 *   - src/hub-stores.js       配置 / 水位 / 确认表 / 后台完成记账
 *   - src/hub-notify.js       通知落地（短 tag / 跨标签页去重 / 落地日志）
 *   - src/hub-host.js         宿主半路由（前置窗口 / 任务栏状态 / 在线探活）
 *   - src/hub-chrome.js       Windows 顶栏自适应占位（只读测量 + 区间计算）
 *   - src/hub-ui.js           React 状态栏与行悬停提示组件
 *   - src/hub-slots.js        插槽注册
 *   - src/client-main.js      接线：服务 → 模型 → 通知 / 状态栏 / 任务栏
 *
 * 协议：DSH 客户端模块系统用 classic <script> 加载本文件，脚本执行时通过
 * window.__ModuleLoader__.load({ id, factory }) 注册工厂；工厂在首次
 * import/require 时物化，并作为 Cordis 插件激活（apply + inject）。
 */
window.__ModuleLoader__.load({
	id: "dsh-session-status-hub",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

		/** 客户端半的构建版本；由 build/bundle.mjs 从 package.json 注入。 */
		const BUNDLE_VERSION = "0.6.3";

		//#region src/hub-identity.js —— 插件 id 与存储键（单一来源）
		/**
		 * dsh-session-status-hub —— 插件身份与存储键的**单一来源**
		 *
		 * 这些字符串以前散在三个地方（宿主半的 `PROJECTION_KEY`、客户端半的 `PLUGIN_ID`、
		 * 以及各处 localStorage 键字面量），注释还写着「两半共用同一个字符串」却没有共用的事实。
		 * 现在两半都从这里取：
		 *
		 *   - 宿主半 `index.js` 直接 import（Node ESM）；
		 *   - 客户端半被 `build/bundle.mjs` 内联进同一个 factory 作用域（去掉 `export` 前缀）。
		 *
		 * 因此本文件**不能** import 任何东西：内联要求它是自足的（否则 bundle 里会出现顶层
		 * `import`，浏览器 classic script 直接语法错误）。
		 *
		 * @module dsh-session-status-hub/hub-identity
		 */

		/**
		 * 插件 id，同时是：
		 *   - 客户端调宿主半路由的路径前缀（文档相对路径 `dsh-session-status-hub/<action>`）；
		 *   - 所有 localStorage 键的前缀（配置 / 水位 / 确认表 / 待查看记账）；
		 *   - `/ping` 里宿主半自报的身份，客户端据此判断「宿主半在不在」；
		 *   - 所有日志行的标签。
		 *
		 * 与 npm 包名、GitHub 仓库名、`cordis.patch.yml` 的 `name` 完全一致（三者都是这一个字符串）。
		 *
		 * ## 0.1.x 的历史包袱
		 *
		 * 0.1.0 发布时 npm 上还没有 `dsh-session-status-hub` 这个名字可用，插件 id 曾是
		 * {@link LEGACY_PLUGIN_ID}（`dsh-session-hub`）。0.2.0 起统一到当前名字，存储键前缀随之变化，
		 * 因此客户端半启动时会做一次一次性迁移（见 hub-stores 的 `migrateLegacyKeys`），
		 * 把旧键的内容搬到新键并删掉旧键——已存的配置、报错确认与「后台完成」记账不会丢。
		 *
		 * 唯一保持短名的只有 Cordis 的**节点 id**（`cordis.patch.yml` 的 `id` 与 index.js 的
		 * `export const name`，都是 `session-hub`）：它标识 profile 树里的那一行，不是包名，
		 * 也不出现在任何对外的名字里。
		 * @type {string}
		 */
		const PLUGIN_ID = 'dsh-session-status-hub'

		/**
		 * 0.1.x 用过的插件 id（存储键迁移的源前缀）。
		 * @type {string}
		 */
		const LEGACY_PLUGIN_ID = 'dsh-session-hub'

		/**
		 * 宿主半注册的会话投影键。宿主半与客户端半共用这一个字符串。
		 * @type {string}
		 */
		const PROJECTION_KEY = 'hubTurnOutcome'

		/**
		 * 宿主半挂载内部路由的前缀（`/ping` `/debug` `/warmup` `/raise` `/taskbar` 挂在它下面）。
		 * @type {string}
		 */
		const ROUTE_PATH = '/dsh-session-status-hub'

		/**
		 * 内部路由的签名头名称（值见 {@link ROUTE_HEADER_VALUE}）。
		 *
		 * 两半共用一份：客户端每条请求都带上它，宿主半见到它才处理。自定义头会把浏览器请求
		 * 升级成需要预检的跨站请求，而宿主半不返回任何 CORS 响应头——于是别的网页即使能
		 * POST 到本机端口，也到不了 handler（详见 index.js 里 createRouteHandler 的说明）。
		 * @type {string}
		 */
		const ROUTE_HEADER = 'x-dsh-session-status-hub'

		/**
		 * 签名头的唯一合法取值。没有语义，只是为了让头「非空且确定」，便于服务端做等值判断。
		 * @type {string}
		 */
		const ROUTE_HEADER_VALUE = '1'

		/**
		 * localStorage 键的后缀。
		 *
		 * 带版本后缀是刻意的：形状一变就改后缀，旧数据自然作废，不需要写迁移代码。
		 * @type {Readonly<Record<string, string>>}
		 */
		const STORAGE_SUFFIX = Object.freeze({
		  /** 用户配置（见 notify-core 的 DEFAULT_CONFIG）。 */
		  config: 'config-v1',
		  /** 通知水位：每个会话已消化到哪个事件。 */
		  watermarks: 'watermarks-v1',
		  /** 已确认的报错 `{ sessionId: seq }`：红点与任务栏红灯据此熄灭。 */
		  ack: 'error-acks-v1',
		  /** 补记的「后台完成、尚未查看」`{ sessionId: seq }`：绿点与任务栏绿灯的依据。 */
		  unread: 'local-unread-v1',
		  /** 跨标签页去重窗口（同一事件只允许一个页面真的弹通知）。 */
		  recent: 'recent-v1',
		  /** 通知落地结果诊断日志（环形，保留最近若干条）。 */
		  notifyLog: 'notify-log-v1',
		})

		/**
		 * 拼出当前插件的全部 localStorage 键。
		 * @param {string} [pluginId] 插件 id；默认 {@link PLUGIN_ID}。
		 * @returns {Record<string, string>} 例如 `{ config: 'dsh-session-status-hub/config-v1', … }`。
		 */
		function hubStorageKeys(pluginId = PLUGIN_ID) {
		  const keys = {}
		  for (const [name, suffix] of Object.entries(STORAGE_SUFFIX)) keys[name] = `${pluginId}/${suffix}`
		  return keys
		}
		//#endregion

		//#region src/hub-strings.js —— 界面文案（单一来源）
		/**
		 * dsh-session-status-hub —— 界面文案的**单一来源**
		 *
		 * 状态栏、会话行悬停提示、以及注册到宿主 locale 服务的字典，都必须从这里取。
		 * 之前同一个字符串存在三处（locale 注册一份、两个组件的 FALLBACK 各一份），加一条文案
		 * 要改三个地方，漏一处就会在界面上直接显示出 key 名（例如 `state.unread`）。
		 *
		 * 只放「可见文案」：状态的内部取值（`error` / `answer` / `running` / `unread` / `draft`）
		 * 与颜色优先级属于模型层（见 hub-model.js 的 STATE_ORDER），不要混进来。
		 *
		 * 键的命名约定：
		 *   - `label` / `idle` / `aria` / `more` / `collapse`：状态栏容器自身（「状态会话」组）
		 *   - `nav.*`：「状态会话」前面的会话前进 / 后退按钮（悬停提示与无障碍名称）
		 *   - `settings.*`：插件详情页里的设置区块（标题、开关与其说明）
		 *   - `recent.*`：「最近会话」组（组标题、无障碍标签）
		 *   - `group.expand` / `group.collapse`：组标题开关的悬停提示与无障碍名称（`{label}` 是组名）
		 *   - `blank.title`：空白「新会话」占位行在状态栏里的标题
		 *   - `state.<state>`：状态短标签，`<state>` 必须与 hub-model 的 STATE_ORDER 键一致
		 *   - `state.subagents`：「运行中」chip 在「父回合已结束、子智能体还在跑」时的状态位文案（替换「运行中」）
		 *   - `row.<kind>`：会话行悬停卡片里的失败提示，`<kind>` 与 failureKindOf 的返回值一致
		 *
		 * @module dsh-session-status-hub/hub-strings
		 */

		/**
		 * 两种语言的完整文案表。
		 *
		 * `zh` 同时充当「locale 服务不可用」时的回落（见 hub-ui.js 的 createFallbackT）：
		 * 回落不是另一套文案，就是中文这一份，避免两份内容各自漂移。
		 *
		 * @type {Readonly<Record<'zh'|'en', Readonly<Record<string, string>>>>}
		 */
		const HUB_STRINGS = Object.freeze({
		  zh: Object.freeze({
		    label: '状态会话',
		    idle: '全部空闲',
		    'nav.aria': '会话导航',
		    'nav.back': '后退会话',
		    'nav.forward': '前进会话',
		    'settings.title': '状态栏',
		    'settings.showRecent': '显示「最近会话」组',
		    'settings.showRecent.hint': '状态栏第二组：状态组里没有的会话按更新时间排开，最多留几条在下面选。关掉后只保留「状态会话」组（前进 / 后退按钮不受影响）',
		    'settings.recentLimit': '「最近会话」最多留几条',
		    'settings.recentLimit.hint': '默认 {limit} 条。状态栏先铺前 {visible} 条，其余收在 +N 里，点 +N 才展开。',
		    'settings.recentLimit.offHint': '整组已关闭：先勾上上面那一项，再回来调条数。',
		    'settings.recentLimit.option': '{count} 条',
		    'recent.label': '最近会话',
		    'recent.aria': '最近会话：{count} 个',
		    'recent.more': '还有 {count} 个最近会话',
		    'group.expand': '展开{label}',
		    'group.collapse': '收起{label}',
		    'blank.title': '新会话',
		    aria: '状态会话：{count} 个需要关注',
		    more: '还有 {count} 个状态会话',
		    collapse: '收起',
		    'state.answer': '等待回答',
		    'state.draft': '未开始',
		    'state.error': '报错',
		    'state.running': '运行中',
		    'state.subagents': '子智能体×{count}',
		    'state.unread': '待查看',
		    'state.jobs': '后台任务',
		    'row.failed': '本轮失败',
		    'row.interrupted': '本轮中断',
		    'row.hint': '该会话最后一轮没有正常结束',
		  }),
		  en: Object.freeze({
		    label: 'Status Sessions',
		    idle: 'All idle',
		    'nav.aria': 'Session navigation',
		    'nav.back': 'Back to the previous Session',
		    'nav.forward': 'Forward to the next Session',
		    'settings.title': 'Status rail',
		    'settings.showRecent': 'Show the Recent Sessions group',
		    'settings.showRecent.hint': 'The rail’s second group: recently updated Sessions that are not in the status group, ordered by update time. Pick how many to keep below. Turn it off to keep only Status Sessions (the back / forward buttons are unaffected)',
		    'settings.recentLimit': 'How many Recent Sessions to keep',
		    'settings.recentLimit.hint': '{limit} by default. The rail lays out {visible}; the rest sit behind +N — click +N to expand.',
		    'settings.recentLimit.offHint': 'Group is off. Turn it back on above to change this.',
		    'settings.recentLimit.option': '{count}',
		    'recent.label': 'Recent Sessions',
		    'recent.aria': 'Recent Sessions: {count}',
		    'recent.more': '{count} more Recent Sessions',
		    'group.expand': 'Expand {label}',
		    'group.collapse': 'Collapse {label}',
		    'blank.title': 'New Session',
		    aria: 'Status Sessions: {count} need attention',
		    more: '{count} more Status Sessions',
		    collapse: 'Collapse',
		    'state.answer': 'Waiting',
		    'state.draft': 'Not started',
		    'state.error': 'Failed',
		    'state.running': 'Running',
		    'state.subagents': 'subagents ×{count}',
		    'state.unread': 'Unread',
		    'state.jobs': 'Jobs',
		    'row.failed': 'Last turn failed',
		    'row.interrupted': 'Last turn interrupted',
		    'row.hint': 'The last turn of this Session did not finish normally',
		  }),
		})
		//#endregion

		//#region src/hub-model.js —— 状态栏 / 任务栏纯逻辑
		/**
		 * dsh-session-status-hub —— 状态栏与任务栏的纯逻辑模型（零依赖，可在 Node 里单测）
		 *
		 * 这一层把「会话列表 + 统一会话状态 + 最后回合结局投影」折叠成状态栏要显示的行，
		 * 以及任务栏要显示的聚合状态。它不碰 DOM、不碰 React、不碰 Cordis。
		 *
		 * ## 输入形状（均来自 DSH 受支持的客户端服务）
		 *
		 * 1. `ctx.sessions.list` 快照：
		 *    - `byId[id]`：`{ displayTitle, title, running, blank, origin, updatedAt, retainedBy }`
		 *    - `projectionsBySession[id].values.hubTurnOutcome`：宿主半折叠的最后一个回合结局
		 *      三态语义：对象 = 有结局；`null` = 键已注册但还没有回合；**缺失** = 宿主半未加载。
		 * 2. `ctx.uiSession.sessionStatus`：`{ running, pendingInteraction, completionUnread }`
		 *    - `pendingInteraction.kind` ∈ `approval` | `plan-review` | `question`
		 * 3. 草稿表：`{ [sessionId]: { chars } }`，由客户端半从 `dsh.conversation.<id>` 扫描
		 *    （见 hub-drafts；只有字符数，没有正文），用来推导「未开始」灰点。
		 * 4. 后台任务表：`{ [sessionId]: { count, label } }`，由客户端半轮询宿主半的
		 *    `/jobs` 路由得到（见 hub-host 的 fetchRunningJobs），用来推导「后台任务」青点。
		 *
		 * ## 状态与优先级
		 *
		 *   报错（error，红） > 等待回答（answer，黄） > 待查看（unread，绿）
		 *   > 运行中（running，蓝） > 未开始（draft，灰） > 后台任务（jobs，青点）
		 *
		 * 口径与任务栏一致：**红 → 黄 → 绿 → 蓝 → 灰 → 紫**，越靠前的颜色越需要你介入。
		 * 注意这只决定**显示顺序**；一个会话归到哪一类仍由 `deriveHubRows` 的判定顺序决定
		 * （同时在等你回答又还没确认上一轮失败时，按「等待回答」显示，因为它更要求你动手）。
		 *
		 * 「未开始」= 输入框里有尚未发送的草稿（由客户端半从 `dsh.conversation.<id>` 读取，
		 * 见 hub-drafts）。它是最弱的一类提示，排在所有状态之后：有报错 / 等待回答 / 待查看 /
		 * 运行中时先显示它们，草稿只在前面的条目都排完之后才占位，避免挤掉真正需要你处理的状态。
		 * 空白「新会话」占位行只在有草稿时进入状态栏，标题统一显示 `blankTitle`（默认「新会话」）。
		 *
		 * 「后台任务」= 回合已经结束、但宿主半的任务注册表里仍有该会话**运行中**的后台任务
		 * （bash 的 run_in_background 等）。它排在**全部既有状态之后**作为兜底：等待回答 /
		 * 报错 / 运行中 / 待查看 / 未开始都优先显示——那些是回合级别的状态，比「还有
		 * 任务在后台跑」更需要你介入。数据由客户端半轮询宿主半的 `/jobs` 路由得到
		 * （进程内注册表，宿主重启即清空，不存在跨重启的陈旧条目），因此它是唯一一类
		 * **不保证逐帧实时**的状态（最多有一个轮询周期的滞后）。
		 *
		 * ## 「运行中」为什么不能只看 status.running
		 *
		 * `subagent` 这类工具的契约是「启动一个独立管理的子智能体，然后立刻返回」：父会话的回合
		 * 会照常结束（`turn/end`，reason `completed`），子智能体在后台继续跑，跑完后再给父会话
		 * 送回一条消息。这段时间里父会话的 `status.running` 是 **false**——它的回合确实是结束了。
		 *
		 * 于是只看 `status.running` 会得出一个反直觉的结论：官方侧栏明明在说「子智能体运行中」，
		 * 状态栏里却找不到这个会话（它没在跑、没等你回答、也没有未读）。参考对话
		 * `session-c4a7dfb0` 就是这样：父回合 10:21:52 结束，子智能体一直跑到 10:23:41。
		 *
		 * 官方侧栏的判据是父会话上的 `subagentCatalog` 投影（直接子会话清单：`{ id, mode, label }`）
		 * 加每个子会话的 `running`（见 dsh-client-ui-workspace 的 `runningChildCount`）。这里用同一份
		 * 事实：**只要还有子智能体在跑，这个会话就算「运行中」**（蓝点）。它不点亮任务栏，与普通的
		 * 运行中同款——那是常态，不该让任务栏常亮。
		 *
		 * 判定顺序不受影响：这只是把「运行中」的来源从一处扩成两处（自己的回合 / 正在跑的子智能体），
		 * 因此仍然排在等待回答、报错之后，待查看之前（与官方侧栏 pending > running > completed 同口径）。
		 *
		 * ## 两组条目：状态会话 + 最近会话
		 *
		 * 状态栏渲染成两组（见 hub-ui）：
		 *
		 *   1. **状态会话**（{@link deriveHubRows}）：上面那五类「当下有事」的会话；
		 *   2. **最近会话**（{@link deriveRecentRows}）：状态组里没有的会话按更新时间取最近若干个
		 *      （默认 {@link DEFAULT_RECENT_ROWS} 个，可在插件详情页调），作为「刚才那个会话」的
		 *      回头入口——读完 / 确认完 / 跑完就从第一组消失的会话，还能在第二组点回去。
		 *      两组不会重复显示同一个会话。
		 *
		 * 这两组只影响**状态栏显示**；任务栏聚合（{@link aggregateTaskbarState}）只看第一组。
		 *
		 * **已归档的会话两组都不显示**：归档集合来自工作区注册表快照的 `archivedSessionIds`
		 * （会话列表行里没有这个字段，见 {@link isArchivedSession}）。归档意味着「我把它收起来了」，
		 * 让它继续以报错 / 未开始 / 最近会话的形式挂在标题栏上是反直觉的。
		 *
		 * 任务栏只点「需要你处理」的灯：
		 *   - 有报错 → red
		 *   - 否则有等待回答 → yellow
		 *   - 否则有**待查看**（未读完成）→ green
		 *   - 都没有 → none（清除覆盖图标）
		 *
		 * ## 「待查看」为什么不能只信官方的 completionUnread
		 *
		 * 官方 `ui-session` 的 `observeRunning` 只在「running → 停止」且**该会话不是主视图**
		 * （`retainedBy.mainView === 0`）时记 `completionUnread`；`reconcileStatus` 还会对
		 * 主视图会话主动清掉它。于是「你正在看这个对话、但 DSH 窗口被别的窗口盖住」这种最常见
		 * 的等任务场景里，回合结束**不会有任何待查看状态**——绿点、绿灯、状态栏 chip 全都不出现。
		 *
		 * 插件因此自带一份「后台完成」记账（`localUnread`）：窗口不在前台时观测到的回合完成
		 * 由客户端半补记，等窗口回到前台且真的在看这个会话时再清掉。判定见 {@link hasLocalUnread}。
		 *
		 * **运行中不点灯**：正在跑是常态，不需要你介入；把它点亮只会让任务栏一直是绿的，
		 * 反而盖掉真正的提示。运行中仍然出现在状态栏 chip 里（蓝色脉冲点）。
		 *
		 * @module dsh-session-status-hub/hub-model
		 */

		/** 三类「需要你回应」的待交互（与 dsh-client-ui-workspace 的 visiblePendingKind 同口径）。 */
		const HUB_PENDING_KINDS = Object.freeze(['approval', 'plan-review', 'question'])

		/**
		 * 状态排序：数字越小越靠前。
		 *
		 * 顺序刻意与颜色一致——**红（报错）> 黄（等待回答）> 绿（待查看）
		 * > 蓝（运行中）> 灰（未开始）> 青（后台任务）**：一眼扫过去就是「先看红的，
		 * 最后才看后台任务」。灰与青放最后是刻意的：「未开始」与「后台任务」都只是提醒，
		 * 不该挤占真正需要你处理的状态。
		 * 注意这只是**显示顺序**，不是状态判定顺序（判定见 deriveHubRows：
		 * 等待回答 > 报错 > 运行中 > 待查看 > 未开始 > 后台任务，既有状态全部优先，
		 * 后台任务作为最后一档兜底）。
		 */
		const STATE_ORDER = Object.freeze({
		  error: 0,
		  answer: 1,
		  unread: 2,
		  running: 3,
		  draft: 4,
		  jobs: 5,
		})

		/** 状态的中文短标签（状态栏 chip 与通知调试用）。 */
		const STATE_LABELS = Object.freeze({
		  answer: '等待回答',
		  error: '报错',
		  running: '运行中',
		  unread: '待查看',
		  draft: '未开始',
		  jobs: '后台任务',
		})

		/** 归到「报错」的回合结局。interrupted 是宿主异常退出后的合成收尾。 */
		const HUB_FAILURE_OUTCOMES = Object.freeze(['error', 'interrupted'])

		/** 状态栏最多渲染多少行（防止极端情况下渲染上千个 chip）。 */
		const MAX_HUB_ROWS = 40

		/**
		 * 「最近会话」组的默认条数。
		 *
		 * 这一组是**状态消失后的回头入口**：状态栏只保留当下需要你处理 / 正在跑的会话，
		 * 一个会话被读完、确认完、跑完之后就会从上面那组里消失；那一组只有 3 条默认可见，
		 * 很快就没有地方回到刚才那个会话了。所以这里按「最近更新时间」补一排入口。
		 *
		 * 默认 10 条：够翻回上午那几个对话，又不至于把标题栏挤成第二个侧栏。用户可以在
		 * **插件详情页的设置区块**里改成 {@link MIN_RECENT_ROWS}～{@link MAX_RECENT_ROWS}
		 * 之间的任意值，那个值存在配置的 `recentSessionsLimit` 里（见 notify-core 的
		 * DEFAULT_CONFIG —— 两处默认值必须一致，test/hub-stores-test.mjs 有断言兜着）。
		 */
		const DEFAULT_RECENT_ROWS = 10

		/**
		 * 「最近会话」条数设置的下限。
		 *
		 * 至少留一条：把这一组隐藏起来是 `showRecentSessions`（整组开关）的事，
		 * 条数设置只负责「留几条」。0 会被 {@link normalizeRecentRows} 夹到 1。
		 */
		const MIN_RECENT_ROWS = 1

		/**
		 * 「最近会话」条数设置的上限。
		 *
		 * 再往上就会把标题栏挤成第二个侧栏——真要看更久以前的对话，侧栏比标题栏合适。
		 * 上限同时兜住「手改配置写成 1000」这类坏数据，避免一次渲染上百个 chip。
		 */
		const MAX_RECENT_ROWS = 20

		/**
		 * 把配置里的「最近会话」条数归一化成一个可用的整数。
		 *
		 * 配置来自用户手改的 `localStorage` 或旧版本插件留下的数据，可能缺键、是字符串、
		 * 是负数，或者大到离谱，所以模型层自己兜一道，渲染层不必重复校验：
		 *
		 *   - 非数值（含 `undefined` / `null` / `NaN`）→ {@link DEFAULT_RECENT_ROWS}；
		 *   - 其余先取整，再夹到 [{@link MIN_RECENT_ROWS}, {@link MAX_RECENT_ROWS}]。
		 *
		 * @param {unknown} value 配置里的原始值。
		 * @returns {number} 落在 [MIN_RECENT_ROWS, MAX_RECENT_ROWS] 的整数。
		 */
		function normalizeRecentRows(value) {
		  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_RECENT_ROWS
		  return Math.min(MAX_RECENT_ROWS, Math.max(MIN_RECENT_ROWS, Math.floor(value)))
		}

		/**
		 * 取会话展示标题。
		 * @param {object} row 会话列表行。
		 * @param {string} [blankTitle] 空白「新会话」占位行的标题（跟随界面语言）。
		 * @returns {string} 标题；都没有时回落到 id。
		 */
		function hubTitleOf(row, blankTitle = '新会话') {
		  // 空白「新会话」的 displayTitle 可能是工作区名、也可能是空串 / id；
		  // 侧栏统一显示「新会话」，状态栏跟随同一语义，避免一串原始 id。
		  if (row?.blank === true) return blankTitle
		  const display = typeof row?.displayTitle === 'string' ? row.displayTitle.trim() : ''
		  if (display !== '') return display
		  const title = typeof row?.title === 'string' ? row.title.trim() : ''
		  if (title !== '') return title
		  return typeof row?.id === 'string' && row.id !== '' ? row.id : '未命名会话'
		}

		/**
		 * 从会话列表快照里解析当前打开的会话。
		 *
		 * 判据与侧栏一致：`retainedBy.mainView > 0` 的那一行就是主视图中的会话
		 * （dsh-client-ui-workspace 的 mainSessionId 同款）。
		 * @param {object} list 会话列表快照。
		 * @returns {string|undefined} 当前会话 id。
		 */
		function currentSessionIdOf(list) {
		  const byId = list?.byId
		  if (byId === null || typeof byId !== 'object') return undefined
		  for (const id of Object.keys(byId)) {
		    const row = byId[id]
		    if (row !== null && typeof row === 'object' && (row.retainedBy?.mainView ?? 0) > 0) return id
		  }
		  return undefined
		}

		/**
		 * 把「Map 或普通对象」统一成可按 id 查询的函数。
		 * @param {unknown} container Map 或对象。
		 * @returns {(id: string) => object|undefined} 查询函数。
		 */
		function lookupOf(container) {
		  if (container instanceof Map) return (id) => container.get(id)
		  if (container !== null && typeof container === 'object') return (id) => container[id]
		  return () => undefined
		}

		/**
		 * 取某会话的最后回合结局投影。
		 *
		 * 兼容两个位置：会话列表 RPC 的 `projectionsBySession`，以及单行 `projectionValues`
		 * （搜索 / 本地 fallback 行的形状）。两者都没有时返回 `undefined`，保留「宿主半未加载」
		 * 与「还没有回合」的三态区别。
		 * @param {object} list 会话列表快照。
		 * @param {string} id 会话 id。
		 * @returns {object|null|undefined} 投影值。
		 */
		function projectionOf(list, id) {
		  const fromList = list?.projectionsBySession?.[id]?.values
		  if (fromList !== null && typeof fromList === 'object' && Object.hasOwn(fromList, 'hubTurnOutcome')) {
		    return fromList.hubTurnOutcome
		  }
		  const values = list?.byId?.[id]?.projectionValues
		  if (values !== null && typeof values === 'object' && Object.hasOwn(values, 'hubTurnOutcome')) {
		    return values.hubTurnOutcome
		  }
		  return undefined
		}

		/**
		 * 取某会话的子智能体目录（父会话上的 `subagentCatalog` 投影）。
		 *
		 * 形状与 {@link projectionOf} 同款，两个位置都认：
		 *   - `list.projectionsBySession[id].values.subagentCatalog`（会话列表 RPC 的主通道）；
		 *   - `list.byId[id].projectionValues.subagentCatalog`（搜索 / 本地 fallback 行的形状）。
		 *
		 * 值是一个**直接子会话清单**数组：`{ id, createdAt, mode, label? }`（见 dsh-subagent 的
		 * `subagentCatalogEntries`）。注意这里**没有** `running` 字段——子智能体在不在跑，要看它
		 * 自己那行 / 那份状态（见 {@link runningSubagentCountOf}）。
		 *
		 * @param {object} list 会话列表快照。
		 * @param {string} id 父会话 id。
		 * @returns {object[]|undefined} 目录数组；拿不到时 undefined。
		 */
		function subagentCatalogOf(list, id) {
		  const fromList = list?.projectionsBySession?.[id]?.values?.subagentCatalog
		  if (Array.isArray(fromList)) return fromList
		  const values = list?.byId?.[id]?.projectionValues
		  if (values !== null && typeof values === 'object' && Array.isArray(values.subagentCatalog)) {
		    return values.subagentCatalog
		  }
		  return undefined
		}

		/**
		 * 数一个会话「正在跑的子智能体」有几个。
		 *
		 * 判据与官方侧栏（dsh-client-ui-workspace 的 `runningChildCount`）逐字对齐：
		 *
		 *     statuses.get(childId)?.running ?? list.byId[childId]?.running
		 *
		 * 先用统一会话状态快照（真值来源，会跟着远端 `api-session/status` 事件更新），缺失时回落到
		 * 会话列表行上的 `running`（子会话是列表里独立的一行，`origin: 'subagent'`）。刻意用 `??`
		 * 而不是 `||`：状态快照明确说 `false`（刚跑完）时不该被列表行上的旧值翻回 true。
		 *
		 * 目录里每个条目的 `id` 缺失 / 不是字符串时跳过，坏数据一律算「没在跑」而不是抛错。
		 *
		 * @param {object} list 会话列表快照。
		 * @param {string} id 父会话 id。
		 * @param {(childId: string) => object|undefined} [statusOf] 按 id 取统一会话状态的查询函数。
		 * @returns {number} 运行中的子智能体数量（>= 0）。
		 */
		function runningSubagentCountOf(list, id, statusOf) {
		  const catalog = subagentCatalogOf(list, id)
		  if (catalog === undefined) return 0
		  const lookupStatus = typeof statusOf === 'function' ? statusOf : () => undefined
		  const byId = list?.byId
		  let count = 0
		  for (const child of catalog) {
		    if (child === null || typeof child !== 'object') continue
		    const childId = typeof child.id === 'string' ? child.id : ''
		    if (childId === '') continue
		    const fromStatus = lookupStatus(childId)?.running
		    const fromRow = byId !== null && typeof byId === 'object' ? byId[childId]?.running : undefined
		    if ((fromStatus ?? fromRow) === true) count += 1
		  }
		  return count
		}

		/**
		 * 判断一个投影是否构成「尚未确认的报错」。
		 * @param {object|null|undefined} projection 投影值。
		 * @param {number} ackedSeq 已确认到的 seq（没有确认过是 -1）。
		 * @returns {boolean} 是否应显示报错。
		 */
		function isUnackedFailure(projection, ackedSeq) {
		  if (projection === null || typeof projection !== 'object') return false
		  if (!HUB_FAILURE_OUTCOMES.includes(projection.outcome)) return false
		  const seq = Number.isInteger(projection.seq) ? projection.seq : -1
		  return seq > ackedSeq
		}

		/**
		 * 判断某会话是否被本插件补记为「后台完成、尚未查看」。
		 *
		 * 接受的形状（都按 id 命中即可，值本身不参与判定）：
		 *   - `{ [sessionId]: seq }`（客户端半落盘的形状）；
		 *   - `Set<string>` / `Map<string, number>`（测试与调用方便利）。
		 *
		 * @param {object|Set<string>|Map<string, number>|null|undefined} localUnread 记账表。
		 * @param {string} id 会话 id。
		 * @returns {boolean} 是否属于「后台完成未查看」。
		 */
		function hasLocalUnread(localUnread, id) {
		  if (localUnread === null || localUnread === undefined) return false
		  if (localUnread instanceof Set || localUnread instanceof Map) return localUnread.has(id)
		  if (typeof localUnread !== 'object') return false
		  const value = localUnread[id]
		  return value !== undefined && value !== null && value !== false
		}

		/**
		 * 判断某会话是否有「尚未发送的非空草稿」。
		 *
		 * 接受的形状（都按 id 命中）：
		 *   - `{ [sessionId]: { chars: number } }`（hub-drafts 扫描结果，客户端半实际使用的形状）；
		 *   - `{ [sessionId]: string }`（测试 / 调用方便利，非空即算）；
		 *   - `Set<string>` / `Map<string, unknown>`（测试便利）。
		 *
		 * 注意：草稿正文永远不进入模型层，这里只判断「有没有」。
		 * @param {object|Set<string>|Map<string, unknown>|null|undefined} drafts 草稿表。
		 * @param {string} id 会话 id。
		 * @returns {boolean} 是否有草稿。
		 */
		function hasDraftContent(drafts, id) {
		  if (drafts === null || drafts === undefined) return false
		  let value
		  if (drafts instanceof Set) value = drafts.has(id) ? true : undefined
		  else if (drafts instanceof Map) value = drafts.get(id)
		  else value = drafts[id]
		  if (typeof value === 'string') return value.trim() !== ''
		  if (typeof value === 'number') return value > 0
		  if (value === null || typeof value !== 'object') return value === true
		  if (typeof value.chars === 'number') return value.chars > 0
		  return typeof value.text === 'string' && value.text.trim() !== ''
		}

		/**
		 * 读取一个会话当前运行中的后台任务数量（0 = 没有）。
		 *
		 * 与 hasDraftContent / hasLocalUnread 同一套形状约定：
		 *   - `{ [sessionId]: { count, label? } }`（客户端半轮询宿主半 `/jobs` 后的实际形状）；
		 *   - `{ [sessionId]: number }`（测试 / 调用方便利，> 0 即有）；
		 *   - `Set<string>` / `Map<string, unknown>`（测试便利，命中即算 1 个）。
		 *
		 * 只读「数量」，label 由 {@link runningJobEntryOf} 单独取（两者都命中才算有任务）。
		 *
		 * @param {object|Set<string>|Map<string, unknown>|null|undefined} jobs 后台任务表。
		 * @param {string} id 会话 id。
		 * @returns {boolean} 是否有运行中的后台任务。
		 */
		function hasRunningJobs(jobs, id) {
		  return runningJobCountOf(jobs, id) > 0
		}

		/**
		 * 取一个会话的后台任务计数与首个任务标签（给 chip 的 `×N` 与悬停提示用）。
		 *
		 * @param {object|Set<string>|Map<string, unknown>|null|undefined} jobs 后台任务表。
		 * @param {string} id 会话 id。
		 * @returns {{ count: number, label: string|null }} 计数（>= 0）与第一个任务的标签。
		 */
		function runningJobEntryOf(jobs, id) {
		  if (jobs === null || jobs === undefined) return { count: 0, label: null }
		  let value
		  if (jobs instanceof Set) value = jobs.has(id) ? 1 : undefined
		  else if (jobs instanceof Map) value = jobs.get(id)
		  else value = jobs[id]
		  if (value === undefined || value === null || value === false) return { count: 0, label: null }
		  if (typeof value === 'number') return { count: Number.isFinite(value) && value > 0 ? Math.floor(value) : 0, label: null }
		  if (typeof value === 'string') return { count: value.trim() !== '' ? 1 : 0, label: null }
		  if (typeof value !== 'object') return { count: 0, label: null }
		  const count = typeof value.count === 'number' && Number.isFinite(value.count) && value.count > 0
		    ? Math.floor(value.count)
		    : 0
		  const label = typeof value.label === 'string' && value.label.trim() !== '' ? value.label : null
		  return { count, label }
		}

		/**
		 * 内部：只读计数。
		 * @param {object|Set<string>|Map<string, unknown>|null|undefined} jobs 后台任务表。
		 * @param {string} id 会话 id。
		 * @returns {number} 任务数（>= 0）。
		 */
		function runningJobCountOf(jobs, id) {
		  return runningJobEntryOf(jobs, id).count
		}

		/**
		 * 判断某会话是否属于「已归档」。
		 *
		 * ## 为什么归档要单独判
		 *
		 * 归档集合**不在会话列表行里**：官方把 `archivedSessionIds` 放在工作区注册表快照
		 * （客户端 `useWorkspaces` 的 `archivedSessionIds`，宿主侧是 `workspaceRegistry` 的全局
		 * 归档集）。会话列表 `byId` 的行仍会包含已归档会话（它们只是不在侧栏列表里显示），
		 * 所以状态栏必须自己按这份 id 集合过滤——否则归档掉的旧对话会以「最近会话」甚至
		 * 「未开始 / 报错」的形式一直挂在标题栏上。
		 *
		 * 接受的形状（都只做 id 命中判断）：
		 *   - `string[]`（`useWorkspaces` 快照实际给的形状）；
		 *   - `Set<string>` / `Map<string, unknown>`（调用方便利）；
		 *   - `{ [sessionId]: true }`（调用方便利）。
		 *
		 * @param {readonly string[]|Set<string>|Map<string, unknown>|object|null|undefined} archivedIds 归档集合。
		 * @param {string} id 会话 id。
		 * @returns {boolean} 是否已归档。
		 */
		function isArchivedSession(archivedIds, id) {
		  if (archivedIds === null || archivedIds === undefined) return false
		  if (archivedIds instanceof Set || archivedIds instanceof Map) return archivedIds.has(id)
		  if (Array.isArray(archivedIds)) return archivedIds.includes(id)
		  if (typeof archivedIds !== 'object') return false
		  const value = archivedIds[id]
		  return value !== undefined && value !== null && value !== false
		}

		/**
		 * 归一化一张「会话 id → seq」的持久表：只保留非空字符串 id 与非负整数 seq。
		 *
		 * 「已确认的报错」与「补记的后台完成」是**同一形状**的两张表，以前各写了一份逐行相同的
		 * 实现；现在共用这一个函数（下面两个名字是语义别名，保留是为了调用处的可读性）。
		 * @param {unknown} value 读到的 JSON。
		 * @returns {object} `{ [sessionId]: number }`。
		 */
		function normalizeSeqMap(value) {
		  const out = {}
		  if (value === null || typeof value !== 'object' || Array.isArray(value)) return out
		  for (const [id, seq] of Object.entries(value)) {
		    if (typeof id === 'string' && id !== '' && Number.isInteger(seq) && seq >= 0) out[id] = seq
		  }
		  return out
		}

		/**
		 * 归一化持久化的「后台完成」记账：只保留整数 seq（>= 0）的会话。
		 *
		 * seq 是「补记时那一轮回合的投影序号」，只用于诊断与去重；判定只看键是否存在。
		 * @type {(value: unknown) => object}
		 */
		const normalizeLocalUnread = normalizeSeqMap

		/**
		 * 从快照推导状态栏行。
		 *
		 * @param {object} input 输入。
		 * @param {object} input.list 会话列表快照。
		 * @param {Map|object} input.statuses 统一会话状态（Map 或对象）。
		 * @param {object} [input.ackErrors] 已确认的报错 seq：`{ [sessionId]: number }`。
		 * @param {object|Set<string>|Map<string, number>} [input.localUnread] 本插件补记的
		 *   「后台完成、尚未查看」会话（见 {@link hasLocalUnread}）。
		 * @param {object|Set<string>|Map<string, unknown>} [input.drafts] 有未发送草稿的会话
		 *   （见 {@link hasDraftContent}；正文不会传进来，只传元数据）。
		 * @param {object|Set<string>|Map<string, unknown>} [input.jobs] 有运行中后台任务的会话
		 *   （见 {@link hasRunningJobs}；数据来自宿主半 `/jobs` 路由的轮询快照）。
		 * @param {string} [input.blankTitle] 空白「新会话」占位行的显示标题（默认「新会话」）。
		 * @param {boolean} [input.includeSubagents] 是否包含子代理会话（默认 false）。
		 * @param {readonly string[]|Set<string>|object} [input.archivedIds] 已归档会话 id 集合
		 *   （见 {@link isArchivedSession}）；已归档会话一律不显示。
		 * @param {number} [input.now] 当前时间（保留给未来排序/过期策略）。
		 * @returns {Array<{id: string, title: string, state: string, pendingKind: string|null, errorSeq: number|null, jobCount: number|null, jobLabel: string|null, subagentCount: number|null, updatedAt: number}>}
		 *   按颜色优先级（红 > 黄 > 绿 > 蓝 > 灰 > 青）与更新时间排好序的行；
		 *   `jobCount` / `jobLabel` 只在该会话确实有运行中任务时给出（其他会话为 null），
		 *   与它最终归到哪一类无关——分组更高的 chip 也可以在悬停提示里带上任务数；
		 *   `subagentCount` 同理：只在「有子智能体正在跑」时给出（其他会话为 null），
		 *   它同时也是「运行中」的第二处来源（父回合结束、子智能体还在跑）。
		 */
		function deriveHubRows({
		  list,
		  statuses,
		  ackErrors = {},
		  localUnread = {},
		  drafts = {},
		  jobs = {},
		  blankTitle = '新会话',
		  includeSubagents = false,
		  archivedIds = null,
		  now = 0,
		} = {}) {
		  const byId = list?.byId
		  if (byId === null || typeof byId !== 'object') return []
		  const statusOf = lookupOf(statuses)
		  const rows = []

		  for (const [id, row] of Object.entries(byId)) {
		    if (row === null || typeof row !== 'object') continue
		    // 已归档的会话不显示：归档 = 用户主动收起来的东西，不该继续在标题栏上提醒。
		    if (isArchivedSession(archivedIds, id)) continue
		    // 「未开始」只代表输入框里有未发送草稿；它是最弱的一类事实，不能盖住任何既有状态。
		    // 需要先算出来：空白「新会话」占位行只有在有草稿时才值得进入状态栏。
		    const draft = hasDraftContent(drafts, id)
		    // 空白「新会话」占位行没有内容时不进入状态栏；已经打了字但还没发送时，
		    // 它就是一个真实的「未开始」会话，应当显示。
		    if (row.blank === true && !draft) continue
		    // 子代理会话默认不打扰用户；一次任务会被子代理的成败淹没。
		    if (row.origin === 'subagent' && !includeSubagents) continue

		    const status = statusOf(id)
		    const pendingKind = HUB_PENDING_KINDS.includes(status?.pendingInteraction?.kind)
		      ? status.pendingInteraction.kind
		      : null
		    const projection = projectionOf(list, id)
		    const acked = Number.isInteger(ackErrors[id]) ? ackErrors[id] : -1
		    const failed = isUnackedFailure(projection, acked)
		    // 「运行中」有两个来源：这个会话自己的回合在跑，或者它的子智能体还在跑。
		    // 后者是 subagent 工具的常态——父回合先结束、子智能体在后台继续干，此时
		    // status.running 是 false；不把这条算进来的话，状态栏会「看不见」这个会话，
		    // 而官方侧栏同时在说「子智能体运行中」。
		    const subagentRuns = runningSubagentCountOf(list, id, statusOf)
		    const running = status?.running === true || row.running === true || subagentRuns > 0
		    // 「待查看」有两个来源：官方 completionUnread（非主视图会话），以及本插件为
		    // 「窗口不在前台时完成的当前会话」补记的记账（官方对主视图会话永远不会置位）。
		    const unread = status?.completionUnread === true || hasLocalUnread(localUnread, id)
		    // 后台任务：回合已结束、但宿主半注册表里还有该会话运行中的任务。
		    // 计数与标签先算出来（悬停提示不管归类都要用），归类时它排在全部既有状态之后兜底。
		    const { count: jobCount, label: jobLabel } = runningJobEntryOf(jobs, id)

		    // 判定顺序（一个会话只归一类，取第一个命中的）：
		    //   等待回答 > 报错 > 运行中（含子智能体在跑） > 待查看 > 未开始 > 后台任务。
		    // 这与 STATE_ORDER（显示顺序 红 > 黄 > 绿 > 蓝 > 灰 > 青）是两件事：同时「等你回答」
		    // 又「上一轮还没确认失败」时，归为「等待回答」——它才是当下马上要你动手的那件事；
		    // 「后台任务」刻意放到最后一档兜底：回合级状态（含未开始草稿）全部显示优先，
		    // 前面任何一类命中时都不再降级到它。
		    let state = null
		    if (pendingKind !== null) state = 'answer'
		    else if (failed) state = 'error'
		    else if (running) state = 'running'
		    else if (unread) state = 'unread'
		    else if (draft) state = 'draft'
		    else if (jobCount > 0) state = 'jobs'
		    if (state === null) continue

		    rows.push({
		      id,
		      title: hubTitleOf(row, blankTitle),
		      state,
		      pendingKind,
		      errorSeq: failed && typeof projection?.seq === 'number' ? projection.seq : null,
		      jobCount: jobCount > 0 ? jobCount : null,
		      jobLabel,
		      subagentCount: subagentRuns > 0 ? subagentRuns : null,
		      updatedAt: Number.isFinite(row.updatedAt) ? row.updatedAt : 0,
		    })
		  }

		  // 显示顺序：红（报错）> 黄（等待回答）> 绿（待查看）> 蓝（运行中）> 灰（未开始）> 青（后台任务）；
		  // 同一类里更新时间新的靠前，最后用 id 兜底保证顺序稳定（避免 React key 跳动）。
		  rows.sort((a, b) => {
		    const byState = (STATE_ORDER[a.state] ?? 99) - (STATE_ORDER[b.state] ?? 99)
		    if (byState !== 0) return byState
		    if (b.updatedAt !== a.updatedAt) return b.updatedAt - a.updatedAt
		    return a.id.localeCompare(b.id)
		  })
		  return rows.slice(0, MAX_HUB_ROWS)
		}

		/**
		 * 推导「最近会话」组的行：按更新时间取最近若干个**不在**「状态会话」组里的会话。
		 *
		 * ## 为什么是「不在状态组里」而不是「曾经进过状态组又移出的」
		 *
		 * 「移出」这个事件在客户端没有可靠的观测点：会话的状态是**当前值快照**而不是事件流
		 * （见 README 第 5 节），一个会话「刚才还在报错、现在被你确认了」与「一直空闲」在两次
		 * 快照之间完全不可区分。要精确记录「移出」就得维护一张持久化移出表，还要处理刷新、
		 * 多标签页、宿主重启后的对账——代价与收益不成比例。
		 *
		 * 等价的观察结果是：**状态组已经不显示的会话**，按最近更新时间取前 N 个，就是用户
		 * 刚才在处理的那批会话（刚读完 / 刚确认 / 刚跑完 / 刚切换过去的会话必然排在最前）。
		 * 所以这里直接按 `updatedAt` 排序，不再引入第二份会漂移的状态。
		 *
		 * ## 排除规则
		 *
		 *   - 已经在状态组里显示的会话（`statusRows` 里出现过的 id）：同一行状态栏里出现两次
		 *     只会让人怀疑自己点错了；
		 *   - 已归档会话（见 {@link isArchivedSession}）：归档是「收起来」的意思，不该在标题栏复活；
		 *   - 空白「新会话」占位行（`blank === true`）：没有内容，列出来就是一串同名「新会话」；
		 *   - 子代理会话（`origin === 'subagent'`，除非显式 `includeSubagents`）：与状态栏同口径，
		 *     一次任务子代理的成败不该出现在这里。
		 *
		 * @param {object} input 输入。
		 * @param {object} input.list 会话列表快照（`byId` 形状与 {@link deriveHubRows} 相同）。
		 * @param {Array<{id: string}>} [input.statusRows] 「状态会话」组当前已经显示的行。
		 * @param {number} [input.limit] 最多返回多少行（默认 {@link DEFAULT_RECENT_ROWS}；
		 *   `<= 0` 表示不显示该组；超过 {@link MAX_RECENT_ROWS} 按上限截断）。
		 * @param {string} [input.blankTitle] 空白占位行标题（这里只会用来做兜底，正常不会出现）。
		 * @param {boolean} [input.includeSubagents] 是否包含子代理会话（默认 false）。
		 * @param {readonly string[]|Set<string>|object} [input.archivedIds] 已归档会话 id 集合
		 *   （见 {@link isArchivedSession}）；已归档会话一律不出现。
		 * @returns {Array<{id: string, title: string, updatedAt: number}>} 按更新时间倒序的行。
		 */
		function deriveRecentRows({
		  list,
		  statusRows = [],
		  limit = DEFAULT_RECENT_ROWS,
		  blankTitle = '新会话',
		  includeSubagents = false,
		  archivedIds = null,
		} = {}) {
		  const byId = list?.byId
		  if (byId === null || typeof byId !== 'object') return []
		  if (!Number.isFinite(limit) || limit <= 0) return []
		  // 上限在这里再夹一道：调用方可能直接把配置里的数值传进来（旧配置 / 手改的
		  // localStorage 可能是 999），模型层兜住之后，渲染层就不必重复校验一遍。
		  const capped = Math.min(MAX_RECENT_ROWS, Math.floor(limit))

		  const shown = new Set()
		  if (Array.isArray(statusRows)) {
		    for (const item of statusRows) {
		      if (typeof item?.id === 'string' && item.id !== '') shown.add(item.id)
		    }
		  }

		  const rows = []
		  for (const [id, row] of Object.entries(byId)) {
		    if (row === null || typeof row !== 'object') continue
		    if (shown.has(id)) continue
		    if (isArchivedSession(archivedIds, id)) continue
		    if (row.blank === true) continue
		    if (row.origin === 'subagent' && !includeSubagents) continue
		    rows.push({
		      id,
		      title: hubTitleOf(row, blankTitle),
		      updatedAt: Number.isFinite(row.updatedAt) ? row.updatedAt : 0,
		    })
		  }

		  // 更新时间新的靠前；同一时刻用 id 兜底，保证顺序稳定（避免 React key 跳动）。
		  rows.sort((a, b) => {
		    if (b.updatedAt !== a.updatedAt) return b.updatedAt - a.updatedAt
		    return a.id.localeCompare(b.id)
		  })
		  return rows.slice(0, capped)
		}

		/**
		 * 把状态栏行聚合为任务栏状态（红 > 黄 > 绿 > 无）。
		 *
		 * 绿只来自「待查看」（未读完成），**不含运行中、未开始草稿，也不含后台任务**：
		 * 三者都不需要你立刻处理，任务栏常亮只会盖掉真正的红/黄提示。它们仍然在状态栏
		 * chip 里可见（蓝色脉冲 / 灰点 / 青圈）。
		 * @param {Array<{state: string}>} rows 状态栏行。
		 * @returns {'red'|'yellow'|'green'|'none'} 任务栏状态。
		 */
		function aggregateTaskbarState(rows) {
		  if (!Array.isArray(rows) || rows.length === 0) return 'none'
		  if (rows.some((row) => row?.state === 'error')) return 'red'
		  if (rows.some((row) => row?.state === 'answer')) return 'yellow'
		  if (rows.some((row) => row?.state === 'unread')) return 'green'
		  return 'none'
		}

		/**
		 * 判定某会话「尚未确认的失败」属于哪一类，供行内提示挑选文案。
		 *
		 * 与 {@link isUnackedFailure} 同判据，只是把布尔换成可读的类别：
		 * `error`（模型/工具报错）、`interrupted`（宿主异常退出后的合成收尾）。
		 * @param {object|null|undefined} projection 投影值。
		 * @param {number} ackedSeq 已确认到的 seq。
		 * @returns {'error'|'interrupted'|null} 失败类别；没有未确认失败时为 null。
		 */
		function failureKindOf(projection, ackedSeq) {
		  if (!isUnackedFailure(projection, ackedSeq)) return null
		  return projection.outcome === 'interrupted' ? 'interrupted' : 'error'
		}

		/**
		 * 归一化持久化的报错确认表：只保留整数 seq，丢掉坏值。
		 *
		 * 实现见 {@link normalizeSeqMap}（与「后台完成」记账共用一份）。
		 * @type {(value: unknown) => object}
		 */
		const normalizeAckErrors = normalizeSeqMap
		//#endregion

		//#region src/hub-history.js —— 会话导航（前进 / 后退）历史（纯逻辑）
		/**
		 * dsh-session-status-hub —— 「会话导航」的前进 / 后退历史（纯逻辑，零依赖，可在 Node 里单测）
		 *
		 * ## 为什么需要它
		 *
		 * DSH 的 Web / 桌面外壳**没有 URL 路由**：会话切换只是应用内状态（`uiWorkspace.openSession`），
		 * 地址栏永远停在同一个 URL，浏览器自带的「后退 / 前进」完全帮不上忙。于是在侧栏点来点去之后，
		 * 「刚才那个对话」只能靠侧栏一行行找回。这里用一份**会话访问历史**补上浏览器语义：
		 *
		 *   - 每打开一个会话 = 一次「访问」，压入历史并移动游标；
		 *   - `back()` / `forward()` 沿游标前后移动，返回该跳去的会话 id；
		 *   - 在历史中段打开一个新会话 = 截断前面（前进分支），与浏览器一致。
		 *
		 * ## 谁往里写：只有一个入口 `observe`
		 *
		 * 记录点刻意**不是**「点按钮时」，而是「观察到当前主视图会话变了」：
		 * 侧栏点击、状态栏 chip、系统通知点击、宿主快捷键……所有跳转最终都会让
		 * `sessions.list` 快照里 `retainedBy.mainView` 换一行，客户端半在每次观察里把当前会话
		 * 交给 {@link createNavHistory} 的 `observe`。这样无论用户从哪条路切过去都会进历史，
		 * 而插件自己不需要在每个跳转分支里各写一次记录。
		 *
		 * ## 前进 / 后退自身的反馈回路
		 *
		 * `back()` 已经移动了游标，真正的跳转却是异步的：`openSession` 之后至少还有一帧，
		 * 列表快照才变成目标会话——在那之前的下一次观察里，**当前会话仍是「刚离开的那个」**。
		 * 若把它当成一次新访问，刚刚保留的前进分支就会被自己截断。所以 `back()` / `forward()`
		 * 会留下一条 {@link PendingHop}：
		 *
		 *   - 观察到 `target`（跳转落地）→ 清掉 pending，历史不变（游标早就位了）；
		 *   - 观察到 `stale`（跳转前的旧快照）→ 忽略；
		 *   - 观察到别的会话 → 说明用户在这期间自己去了别处，按正常新访问记录。
		 *
		 * @module dsh-session-status-hub/hub-history
		 */

		/**
		 * 历史最多保留多少个会话。
		 *
		 * 这是「最近去过的对话」，不是审计日志：50 条足够覆盖一个人一天在侧栏里的来回切换，
		 * 又不会让内存与快照无限长大（超出后从最旧的一端丢弃，与浏览器 history 同向）。
		 */
		const MAX_NAV_ENTRIES = 50

		/**
		 * 前进 / 后退之后等待落地的跳转。
		 *
		 * @typedef {object} PendingHop
		 * @property {string} target 期望观察到的会话（跳转目标）。
		 * @property {string} stale 跳转前正在看的会话（落地前会再次被观察到的旧值）。
		 */

		/**
		 * 创建一个会话导航历史。
		 *
		 * 返回的对象同时是一个**快照仓库**（`subscribe` / `getSnapshot`），可以直接喂给
		 * React 的 `useSyncExternalStore`：按钮的可用状态随历史变化重渲染。
		 *
		 * 快照形状：`{ entries: string[], index: number, canBack: boolean, canForward: boolean }`
		 * ——`entries` 是只读副本，`index === -1` 表示「还没有访问记录」。
		 *
		 * @param {{ limit?: number }} [options] 选项。
		 * @param {number} [options.limit] 最多保留多少条（默认 {@link MAX_NAV_ENTRIES}）。
		 * @returns {{
		 *   subscribe: (listener: () => void) => () => void,
		 *   getSnapshot: () => { entries: readonly string[], index: number, canBack: boolean, canForward: boolean },
		 *   observe: (sessionId: string|undefined) => boolean,
		 *   peek: (delta: number) => string|null,
		 *   back: () => string|null,
		 *   forward: () => string|null,
		 *   clear: () => void,
		 * }} 历史仓库。
		 */
		function createNavHistory({ limit = MAX_NAV_ENTRIES } = {}) {
		  const max = Number.isFinite(limit) && limit > 1 ? Math.floor(limit) : MAX_NAV_ENTRIES
		  /** 访问过的会话 id，按访问顺序。 */
		  let entries = []
		  /** 游标：当前停在 `entries[index]`；`-1` 表示还没有任何访问。 */
		  let index = -1
		  /** @type {PendingHop|null} 等待落地的跳转（见模块注释）。 */
		  let pending = null
		  const listeners = new Set()
		  let snapshot = freezeSnapshot(entries, index)

		  /**
		   * 生成一份不可变快照（React 靠引用比较判断变化）。
		   * @param {string[]} ids 会话 id 列表。
		   * @param {number} cursor 游标。
		   * @returns {{ entries: readonly string[], index: number, canBack: boolean, canForward: boolean }} 快照。
		   */
		  function freezeSnapshot(ids, cursor) {
		    return Object.freeze({
		      entries: Object.freeze(ids.slice()),
		      index: cursor,
		      canBack: cursor > 0,
		      canForward: cursor >= 0 && cursor < ids.length - 1,
		    })
		  }

		  /** 发布新快照并通知订阅者；快照没变化时不打扰任何人。 */
		  function publish() {
		    const next = freezeSnapshot(entries, index)
		    const unchanged = next.index === snapshot.index
		      && next.entries.length === snapshot.entries.length
		      && next.entries.every((id, position) => id === snapshot.entries[position])
		    if (unchanged) return
		    snapshot = next
		    for (const listener of [...listeners]) {
		      try {
		        listener()
		      } catch (error) {
		        console.warn('[dsh-session-status-hub] 会话导航订阅者抛错', error)
		      }
		    }
		  }

		  /**
		   * 记录一次访问（当前主视图会话变了时调用，幂等）。
		   *
		   * @param {string|undefined} sessionId 当前主视图会话 id；空值直接忽略。
		   * @returns {boolean} 历史是否发生了变化。
		   */
		  function observe(sessionId) {
		    if (typeof sessionId !== 'string' || sessionId === '') return false

		    if (pending !== null) {
		      // 跳转落地：游标在 back()/forward() 里已经移动过，这里不再记一次访问。
		      if (sessionId === pending.target) {
		        pending = null
		        return false
		      }
		      // 跳转前的旧快照：等目标落地，别把它当成新访问（否则前进分支被截断）。
		      if (sessionId === pending.stale) return false
		      // 用户中途自己去了别处：按一次真实的新访问处理。
		      pending = null
		    }

		    if (index >= 0 && entries[index] === sessionId) return false

		    // 新访问：丢弃游标之后的前进分支，再压入；超出上限时从最旧的一端丢弃。
		    const next = entries.slice(0, index + 1)
		    next.push(sessionId)
		    while (next.length > max) next.shift()
		    entries = next
		    index = entries.length - 1
		    publish()
		    return true
		  }

		  /**
		   * 看一眼「前进 / 后退一步会去哪」而不移动游标。
		   *
		   * 调用方用它在真正跳转之前校验目标会话是否还在目录里：目标已被删除时直接放弃这次跳转，
		   * 游标不会白白移动。
		   *
		   * @param {number} delta `-1` 后退、`1` 前进。
		   * @returns {string|null} 目标会话 id；没有可去的地方时为 null。
		   */
		  function peek(delta) {
		    if (!Number.isInteger(delta) || delta === 0) return null
		    const next = index + delta
		    if (next < 0 || next >= entries.length) return null
		    return entries[next]
		  }

		  /**
		   * 沿历史走一步：移动游标、留下 pending，返回目标会话。
		   * @param {number} delta `-1` 后退、`1` 前进。
		   * @returns {string|null} 目标会话 id；没有可去的地方时为 null。
		   */
		  function step(delta) {
		    const target = peek(delta)
		    if (target === null) return null
		    // 落地前那次观察会看到「跳转前的会话」，记为 stale 忽略掉。
		    pending = { target, stale: entries[index] }
		    index += delta
		    publish()
		    return target
		  }

		  return {
		    subscribe(listener) {
		      listeners.add(listener)
		      return () => { listeners.delete(listener) }
		    },
		    getSnapshot: () => snapshot,
		    observe,
		    peek,
		    back: () => step(-1),
		    forward: () => step(1),
		    /** 清空历史（插件卸载 / 排障用；游标回到「还没有访问」）。 */
		    clear() {
		      pending = null
		      if (entries.length === 0 && index === -1) return
		      entries = []
		      index = -1
		      publish()
		    },
		  }
		}
		//#endregion

		//#region src/hub-drafts.js —— 未发送草稿的读取与归一化（纯逻辑）
		/**
		 * dsh-session-status-hub —— 「未开始」草稿的读取与归一化（零依赖，可单测）
		 *
		 * ## 为什么是 localStorage，而不是某个客户端服务
		 *
		 * DSH 的 `ui-conversation` 会把每个会话的输入框草稿持久化到浏览器存储：
		 *
		 *   localStorage["dsh.conversation.<sessionId>"] = JSON.stringify({
		 *     draft: "纯文本" | { text: "…", references: [...], command?: { token } },
		 *     view: null,
		 *     viewRequest: null,
		 *   })
		 *
		 * 旧版本 `draft` 是字符串；当前版本是语义快照对象（`parseStoredDraft` 两种都认）。
		 * 但 DSH 没有暴露「按会话读取草稿」的公开服务：`conversation.input.shell(id)` 只覆盖
		 * 已经被 retain 的会话，且会顺带创建一整套输入机 / 编辑器，代价远大于读一个键。
		 * 因此这里只读上述**持久化键**，不碰 DOM、不碰编辑器、不 retain 会话。
		 *
		 * ## 隐私边界
		 *
		 * 本模块只回答「这个会话有没有非空草稿」，返回值里**没有草稿正文**——解析出 `text`
		 * 后立即 `trim()` 取长度，正文不进入插件状态、不落盘、不外发、不渲染。
		 *
		 * ## 失败策略
		 *
		 * 存储不可用、键不存在、JSON 坏了、形状不认识，一律当作「没有草稿」。草稿状态是
		 * 锦上添花，任何异常都不能影响报错 / 等待回答 / 待查看 / 运行中这四类既有状态。
		 *
		 * @module dsh-session-status-hub/hub-drafts
		 */

		/** `ui-conversation` 的 per-session 存储键前缀（与其源码里的 CONVERSATION_STORE_KEY 一致）。 */
		const CONVERSATION_STORE_KEY = 'dsh.conversation'

		/**
		 * 某个会话的草稿存储键。
		 * @param {string} sessionId 会话 id。
		 * @returns {string} localStorage 键。
		 */
		function draftStorageKeyOf(sessionId) {
		  return `${CONVERSATION_STORE_KEY}.${sessionId}`
		}

		/**
		 * 从「草稿字段」里提取文本。只接受字符串（旧版）或 `{ text: string }`（新版）。
		 * @param {unknown} draft `stored.draft` 字段。
		 * @returns {string} 草稿文本；形状不认识时返回空串。
		 */
		function draftTextOf(draft) {
		  if (typeof draft === 'string') return draft
		  if (draft === null || typeof draft !== 'object') return ''
		  return typeof draft.text === 'string' ? draft.text : ''
		}

		/**
		 * 解析一条 `dsh.conversation.<id>` 的原始值。
		 *
		 * 返回值刻意只带 `chars`（trim 后的字符数）：调用方只需要「有没有草稿」，
		 * 不需要、也不应该把用户输入正文留在内存里。
		 * @param {string|null|undefined} raw localStorage 原始字符串。
		 * @returns {{ chars: number }|null} 非空草稿的元数据；没有草稿时为 null。
		 */
		function parseConversationDraft(raw) {
		  if (typeof raw !== 'string' || raw === '') return null
		  let stored
		  try {
		    stored = JSON.parse(raw)
		  } catch {
		    return null
		  }
		  if (stored === null || typeof stored !== 'object') return null
		  if (!Object.hasOwn(stored, 'draft')) return null
		  const chars = draftTextOf(stored.draft).trim().length
		  return chars > 0 ? { chars } : null
		}

		/**
		 * 读取一个会话的草稿元数据。
		 * @param {{ getItem: (key: string) => string|null }|null|undefined} storage 浏览器存储。
		 * @param {string} sessionId 会话 id。
		 * @returns {{ chars: number }|null} 非空草稿的元数据；没有时为 null。
		 */
		function readSessionDraft(storage, sessionId) {
		  if (storage === null || storage === undefined || typeof storage.getItem !== 'function') return null
		  if (typeof sessionId !== 'string' || sessionId === '') return null
		  try {
		    return parseConversationDraft(storage.getItem(draftStorageKeyOf(sessionId)))
		  } catch {
		    return null
		  }
		}

		/**
		 * 扫描一批会话的草稿。
		 *
		 * `previous` 用来复用未变化的 `{ chars }` 对象：React 侧按引用比较，
		 * 每次轮询都造新对象会让状态栏无谓重渲染。传入上一次的扫描结果即可。
		 * @param {{ getItem: (key: string) => string|null }|null|undefined} storage 浏览器存储。
		 * @param {string[]} sessionIds 会话 id 列表。
		 * @param {object|null} [previous] 上一次扫描结果。
		 * @returns {Record<string, { chars: number }>} 会话 id → 草稿元数据（只含非空草稿）。
		 */
		function scanSessionDrafts(storage, sessionIds, previous = null) {
		  const drafts = {}
		  if (!Array.isArray(sessionIds)) return drafts
		  const previousMap = previous !== null && typeof previous === 'object' ? previous : null
		  for (const sessionId of sessionIds) {
		    const draft = readSessionDraft(storage, sessionId)
		    if (draft === null) continue
		    const before = previousMap?.[sessionId]
		    drafts[sessionId] = before !== undefined && before !== null && before.chars === draft.chars ? before : draft
		  }
		  return drafts
		}

		/**
		 * 判断两份草稿表是否等价（只比较键与 `chars`）。
		 *
		 * 用来决定要不要通知 React 订阅者：内容没变就不发布新快照。
		 * @param {object|null|undefined} left 旧表。
		 * @param {object|null|undefined} right 新表。
		 * @returns {boolean} 是否等价。
		 */
		function sameDraftMap(left, right) {
		  if (left === right) return true
		  if (left === null || right === null || typeof left !== 'object' || typeof right !== 'object') return false
		  const leftKeys = Object.keys(left)
		  if (leftKeys.length !== Object.keys(right).length) return false
		  return leftKeys.every((sessionId) => {
		    const before = left[sessionId]
		    const after = right[sessionId]
		    return before === after || (before !== null && after !== null
		      && typeof before === 'object' && typeof after === 'object' && before.chars === after.chars)
		  })
		}
		//#endregion

		//#region src/notify-core.js —— 通知边沿引擎（纯逻辑）
		/**
		 * dsh-session-status-hub —— 通知决策引擎（纯逻辑，零依赖）
		 *
		 * 这一层只做一件事：把「会话事实快照」折叠成「本次应当弹出的通知列表」。
		 * 它不碰 DOM、不碰 Notification、不碰 Cordis，因此可以在 Node 里直接单测。
		 * 用例走真实 bundle：`test/client-half-test.mjs` 用桩浏览器环境加载 `lib/client.js`，
		 * 逐条断言「哪种状态变化该弹哪条通知」与 `completions` 的边沿。
		 *
		 * ## 事实来源（客户端半从 DSH 受支持服务读取）
		 *
		 * 1. 会话列表 `ctx.sessions.list`（SnapshotStore<SessionListState>）
		 *    - `byId[id]`：`{ displayTitle, title, running, blank, origin, updatedAt, retainedBy }`
		 *    - `projectionsBySession[id].values.<key>`：宿主侧投影值（本插件注册的
		 *      `hubTurnOutcome` 就在其中）
		 * 2. 统一会话状态 `ctx.uiSession.sessionStatus`（HostObservable<ReadonlyMap<id, SessionStatus>>）
		 *    - `{ running, pendingInteraction, completionUnread }`
		 *    - `pendingInteraction.kind` ∈ `approval` | `plan-review` | `question`
		 *
		 * ## 为什么事件要自己算边沿
		 *
		 * DSH 的这两路数据都是「当前状态」而不是「事件流」：running 是布尔、
		 * pendingInteraction 是当前值、投影是「最后一个回合的结局」。所以通知必须由状态
		 * 边沿推导，不能每收到一次推送就弹一次——后者正是「无问答也提示」的病灶
		 * （把实时活动当成通知发：正在思考…、正在执行 pwsh…）。
		 *
		 * 本引擎的边沿规则：
		 *  - `answer`：pendingInteraction 出现，且 key 与上次观察到的不相同；
		 *  - `failed` / `completed` / `stopped` / `max-tokens`：`hubTurnOutcome` 投影的
		 *    `seq` 严格大于上次观察到值；
		 *  - `completed` 退化路径：**只有调用方确认宿主半缺失**（`allowRunningFallback`
		 *    为 true，客户端由 `/ping` 探活得出）时，才用 running 的 true→false 兜底。
		 *    「读不到投影值」绝不等于「宿主半缺失」——实时取值只来自连接基线、变更帧与列表
		 *    块，新会话在第一个回合结束前本来就没有值，把它当成宿主的缺失就会在首个回合结束
		 *    的瞬间弹出一条假的「完成」；
		 *  - 每个会话每次观察最多产出一条通知，优先级 answer > 回合结局 > 兜底。
		 *
		 * 启动基线：插件刚激活时，所有会话的当前状态只记为基线、不通知；之后只有真正的新边沿
		 * 才通知。再加一层「新鲜度窗口」：事件 `time` 早于 `now - freshnessWindowMs` 的边沿
		 * 只推进水位、不通知（宿主重启后补写的历史事件不会变成一串迟到的通知）。
		 *
		 * ## 为什么除了通知还要回报 `completions`
		 *
		 * 「这一轮结束了」是一个**状态事实**，不只是「该不该弹通知」：官方的
		 * `completionUnread`（待查看绿点 / 任务栏绿灯）对主视图会话永远不置位，所以
		 * 「正在看的对话在后台跑完」这个最常见场景需要客户端半自己补记。边沿判定只应该有一份
		 * 实现，因此引擎把本次观测到的**回合完成边沿**（completed / max-tokens）连同通知一起
		 * 回报给调用方；是否补记由调用方按「窗口是否在前台」决定（见 `planNotifications` 的
		 * `completions` 返回值）。注意它与分类开关、静默无关——关掉「完成通知」不影响绿点。
		 *
		 * @module notify-core
		 */

		/** 配置默认值；客户端半用 localStorage 覆盖其中任意字段。 */
		const DEFAULT_CONFIG = Object.freeze({
		  /** 总开关。关掉后引擎照样跑（保持水位一致），只是不产出通知。 */
		  enabled: true,
		  /** 任务完成（正常收尾）。 */
		  onComplete: true,
		  /** 运行失败（turn/end 的 error，含账号登出重分类）。 */
		  onFailure: true,
		  /** 需要你回应：提问 / 待审批 / 计划待审。 */
		  onAnswer: true,
		  /** 达到单步输出上限（不算失败，但值得知道）。 */
		  onMaxTokens: true,
		  /** 手动停止 / 被中断（默认关：这是你自己的动作，不必再提醒一次）。 */
		  onStopped: false,
		  /** 子代理会话是否也通知（默认关：否则一次任务会被子代理的成败淹没）。 */
		  includeSubagents: false,
		  /** 窗口聚焦、而且正在看的正是这个会话时不弹（内容就在眼前）。 */
		  silenceCurrentWhenFocused: true,
		  /** 窗口聚焦时一律不弹。 */
		  silenceAllWhenFocused: false,
		  /** 判定「聚焦」时是否要求页面可见（最小化/隐藏视作不聚焦）。 */
		  requireVisibleForFocus: true,
		  /** 事件时间早于该窗口的边沿只推进水位、不通知。0 表示关闭该保护。 */
		  freshnessWindowMs: 120000,
		  /** 系统提示音。 */
		  sound: true,
		  /**
		   * 通知标题前加彩色圆点（🟢 完成 / 🟡 等你回应 / 🔴 失败），与状态栏、任务栏同源。
		   *
		   * Windows 上 toast 图标固定是应用图标，`icon` / `badge` 都没有落点，所以颜色只能靠
		   * 文本里的 emoji（见 {@link NOTIFY_MARKERS}）。不想要可以关掉。
		   */
		  colorMarkers: true,
		  /** 点击通知时请求宿主半把桌面窗口提到前台（见 lib/raise-window.js）。 */
		  raiseWindow: true,
		  /**
		   * 状态栏是否显示第二组「最近会话」。
		   *
		   * 这是**状态栏显示偏好**，与通知无关；放在这里是因为配置只有这一份（见 hub-stores），
		   * 再开一张表反而要处理两份配置的对账。默认显示：那一组是「刚才那个对话」的回头入口。
		   * 插件详情页的设置区块（`plugins.bundle.config`）直接读写它，关掉后状态栏只剩
		   * 「状态会话」一组（导航按钮、滚轮、分组折叠都不受影响）。
		   */
		  showRecentSessions: true,
		  /**
		   * 状态栏第二组「最近会话」最多显示多少条。
		   *
		   * 同样是**状态栏显示偏好**（与通知无关，理由同上）。默认 10 条，用户可以在插件
		   * 详情页的设置区块里改；配置层只收非负数字（小数取整），可调范围与最终归一化
		   * 在模型层（hub-model 的 MIN_RECENT_ROWS / MAX_RECENT_ROWS / normalizeRecentRows），
		   * 读取方一律过一遍它——这样「用户手写成 999」也不会变成上百个 chip。
		   *
		   * 注意：默认值必须与 hub-model 的 DEFAULT_RECENT_ROWS 一致（两处字面量，
		   * 因为 bundled 模块之间不互相 import）；test/hub-stores-test.mjs 断言它们相等。
		   */
		  recentSessionsLimit: 10,
		  /** 水位表保留条数上限（按 updatedAt 新的优先）。 */
		  maxRememberedSessions: 300,
		})

		/** 三类「需要你回应」的待交互（与 dsh-client-ui-workspace 的 visiblePendingKind 同口径）。 */
		const PENDING_KINDS = Object.freeze(['approval', 'plan-review', 'question'])

		/** 归到「失败」的回合结局。interrupted 是宿主异常退出后的合成收尾。 */
		const FAILURE_OUTCOMES = Object.freeze(['error', 'interrupted'])

		/**
		 * 归到「完成」的回合结局。
		 *
		 * 刻意不含 `blocked`：它是收件箱为空的良性拒绝（智能体没活可干），用户通常并不在
		 * 等它，弹「任务完成」是虚假信息。宁可不提醒，也不要提醒错。
		 */
		const COMPLETION_OUTCOMES = Object.freeze(['completed'])

		/**
		 * 算作「这一轮跑完了」的候选类别。
		 *
		 * 除通知外，它们还要被回报成 `completions`，供客户端半补记「待查看」（绿点 / 绿灯）：
		 * `max-tokens` 也是「这一轮不会再继续」，用户回来时要能看出结果已经在那儿了。
		 */
		const COMPLETION_CATEGORIES = Object.freeze(['completed', 'max-tokens'])

		/** 水位表版本：形状变化时递增，旧版本数据直接丢弃。 */
		const STATE_VERSION = 1

		/**
		 * 单会话水位：记录「上次观察到哪」的全部状态。
		 * @returns {object} 空水位。
		 */
		function emptyWatcher() {
		  return {
		    /** 已消化的 hubTurnOutcome.seq；-1 表示还没见过任何回合结局。 */
		    seq: -1,
		    /** 已观察到的 pendingInteraction.key；null 表示当前无待交互。 */
		    pendingKey: null,
		    /** 上次观察到的 running，用于退化路径的边沿判定。 */
		    running: false,
		    /** 该会话是否已经建立过启动基线。 */
		    seeded: false,
		  }
		}

		/**
		 * 归一化配置：只接受已知键，布尔键强制布尔，数值键做有界数值；未知键丢弃。
		 * @param {object|undefined|null} raw 用户覆盖值。
		 * @returns {object} 完整配置。
		 */
		function normalizeConfig(raw) {
		  const out = { ...DEFAULT_CONFIG }
		  if (raw === null || typeof raw !== 'object') return out
		  for (const [key, fallback] of Object.entries(DEFAULT_CONFIG)) {
		    const value = raw[key]
		    if (value === undefined) continue
		    if (typeof fallback === 'boolean') {
		      if (typeof value === 'boolean') out[key] = value
		      continue
		    }
		    if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
		      out[key] = Math.floor(value)
		    }
		  }
		  return out
		}

		/**
		 * 把宿主投影里的回合结局映射成通知类别。
		 * @param {unknown} outcome 投影 outcome。
		 * @returns {'failed'|'completed'|'stopped'|'max-tokens'|null} 类别；null 表示不通知。
		 */
		function classifyOutcome(outcome) {
		  if (typeof outcome !== 'string') return null
		  if (FAILURE_OUTCOMES.includes(outcome)) return 'failed'
		  if (COMPLETION_OUTCOMES.includes(outcome)) return 'completed'
		  if (outcome === 'aborted') return 'stopped'
		  if (outcome === 'max-tokens') return 'max-tokens'
		  // 'forked' 是分叉产生的合成收尾，不是任务结局。
		  return null
		}

		/**
		 * 类别是否被配置开启。
		 * @param {string} category 'answer'|'failed'|'completed'|'stopped'|'max-tokens'。
		 * @param {object} config 归一化配置。
		 * @returns {boolean} 是否允许通知。
		 */
		function categoryEnabled(category, config) {
		  switch (category) {
		    case 'answer': return config.onAnswer
		    case 'failed': return config.onFailure
		    case 'completed': return config.onComplete
		    case 'stopped': return config.onStopped
		    case 'max-tokens': return config.onMaxTokens
		    default: return false
		  }
		}

		/**
		 * 静默判定。
		 * @param {object} args 判定输入。
		 * @param {boolean} args.focused 窗口是否聚焦（已按 requireVisibleForFocus 折算）。
		 * @param {boolean} args.isCurrent 该会话是否是当前打开的会话。
		 * @param {object} args.config 归一化配置。
		 * @returns {boolean} true 表示静默。
		 */
		function shouldSilence({ focused, isCurrent, config }) {
		  if (!focused) return false
		  if (config.silenceAllWhenFocused) return true
		  return config.silenceCurrentWhenFocused && isCurrent
		}

		/**
		 * 每个通知类别对应的彩色圆点标识。
		 *
		 * ## 为什么用 emoji 而不是 `icon`
		 *
		 * Windows 的 toast 图标是**应用图标**（取自 AUMID 对应的快捷方式），HTML5
		 * `Notification` 的 `icon` 字段在 Windows 上不会落到 toast 里，`badge` 更是只在
		 * macOS / Android 实现。想在不放弃「点击跳回会话」的前提下（那样只能用宿主半的
		 * WinRT toast，但点击就回不到页面了）给通知加颜色，唯一可靠的落点就是文本本身，
		 * 所以用 emoji 圆点——Windows 用 Segoe UI Emoji 渲染成真正的彩色字形。
		 *
		 * 配色与状态栏 / 任务栏同源：红（失败）> 黄（等你回应）> 绿（完成）。
		 * @type {Readonly<Record<string, string>>}
		 */
		const NOTIFY_MARKERS = Object.freeze({
		  completed: '🟢',
		  failed: '🔴',
		  answer: '🟡',
		  stopped: '⚪',
		  'max-tokens': '🟠',
		  /** 手动测试通知：不是状态变化，用铃铛而不是状态色，避免被误读成真事件。 */
		  test: '🔔',
		})

		/**
		 * 生成一条通知的标题与正文。
		 * @param {object} args 输入。
		 * @param {string} args.category 通知类别。
		 * @param {string} args.title 会话展示标题。
		 * @param {object|null} args.projection 该会话的 hubTurnOutcome 投影值。
		 * @param {object|null} args.pending pendingInteraction 值。
		 * @returns {{category: string, marker: string, title: string, body: string}} 通知文案（`marker` 为彩色圆点，可能为空串）。
		 */
		function describeNotification({ category, title, projection, pending }) {
		  const name = typeof title === 'string' && title.trim() !== '' ? title : '未命名会话'
		  const marker = NOTIFY_MARKERS[category] ?? ''
		  if (category === 'answer') {
		    const kind = pending?.kind
		    const what = kind === 'approval' ? '需要你批准' : kind === 'plan-review' ? '有一个计划待审' : '需要你回答'
		    return { category, marker, title: 'DSH · 需要你回应', body: `${what}：${name}` }
		  }
		  if (category === 'failed') {
		    const message = typeof projection?.message === 'string' && projection.message !== '' ? projection.message : null
		    const code = typeof projection?.code === 'string' && projection.code !== '' ? projection.code : null
		    const suffix = message !== null ? `：${message}` : (code !== null ? `（${code}）` : '')
		    return { category, marker, title: 'DSH · 任务失败', body: `${name}${suffix}` }
		  }
		  if (category === 'stopped') return { category, marker, title: 'DSH · 任务已停止', body: name }
		  if (category === 'max-tokens') return { category, marker, title: 'DSH · 达到输出上限', body: name }
		  return { category, marker, title: 'DSH · 任务完成', body: name }
		}

		/**
		 * 折叠一次观察，产出本轮应弹的通知与新的水位。
		 *
		 * 纯函数：同样的输入必然给出同样的输出，入参不会被就地修改。
		 *
		 * @param {object} input 观察输入。
		 * @param {object|Map} input.sessions 会话行，按 id 索引。
		 *   每行：`{ id?, title?, displayTitle?, origin?, blank?, running?, updatedAt? }`。
		 * @param {object|Map} input.statuses 统一状态，按 id 索引。
		 *   每条：`{ running?, pendingInteraction?, completionUnread? }`。
		 * @param {object|Map} input.projections 投影值，按 id 索引。三态语义：
		 *   - 对象：`{ outcome, turn, seq, time, code, message }`，宿主半已记录该会话的回合结局；
		 *   - `null`：宿主半已注册该投影键，只是这个会话还没有任何 turn/end；
		 *   - **键缺失（undefined）**：宿主半根本没加载（投影键未注册），此时才允许走
		 *     running 下降沿的兜底路径。
		 * @param {object} input.state 上次水位（`{ [id]: watcher }`）。
		 * @param {object} input.config 归一化配置。
		 * @param {number} input.now 当前时间（epoch 毫秒）。
		 * @param {boolean} input.focused 窗口是否聚焦（已折算可见性）。
		 * @param {string|undefined|null} input.currentSessionId 当前打开的会话 id。
		 * @param {boolean} [input.allowRunningFallback] 是否允许 running 下降沿兜底；
		 *   **默认 false**，只有调用方确证宿主半缺失时才传 true。
		 * @returns {{notifications: Array<object>, state: object, notes: Array<string>, completions: Array<object>}}
		 *   通知列表、新水位、诊断说明（用于调试与单测断言）、以及本次观测到的**回合完成边沿**
		 *   （`{ sessionId, seq, time, category }`，与通知开关/静默无关）。
		 */
		function planNotifications(input) {
		  const {
		    sessions = {},
		    statuses = {},
		    projections = {},
		    state = {},
		    config = DEFAULT_CONFIG,
		    now = 0,
		    focused = false,
		    currentSessionId = undefined,
		    allowRunningFallback = false,
		  } = input ?? {}

		  const next = {}
		  const notifications = []
		  const completions = []
		  const notes = []
		  const recency = new Map()

		  const rows = toEntries(sessions)
		  // 固定产出顺序，便于测试与日志阅读。
		  rows.sort((a, b) => String(a[0]).localeCompare(String(b[0])))

		  for (const [rawId, row] of rows) {
		    const id = String(rawId)
		    if (row === null || typeof row !== 'object') continue
		    // 空白「新会话」占位行没有内容，不值得通知。
		    if (row.blank === true) continue

		    recency.set(id, typeof row.updatedAt === 'number' ? row.updatedAt : 0)

		    const watcher = normalizeWatcher(state[id])
		    const status = lookup(statuses, id)
		    const projection = coerceProjection(lookup(projections, id))
		    const running = pickRunning(status, row)
		    const isCurrent = currentSessionId !== undefined && currentSessionId !== null
		      && String(currentSessionId) === id

		    // 1) 启动基线：第一次见到这个会话时只记水位，不通知。
		    if (!watcher.seeded) {
		      next[id] = {
		        seq: projectionSeq(projection),
		        pendingKey: pendingKey(status),
		        running,
		        seeded: true,
		      }
		      continue
		    }

		    // 2) 子代理会话默认不打扰用户；水位照常推进，之后打开开关也不会补弹历史。
		    if (row.origin === 'subagent' && !config.includeSubagents) {
		      next[id] = advance(watcher, status, projection, running)
		      continue
		    }

		    // 3) 本次观察的候选通知（每个会话最多一条）。
		    const candidate = deriveCandidate({
		      id, watcher, status, projection, running, now, config, notes, allowRunningFallback,
		    })
		    next[id] = advance(watcher, status, projection, running)

		    if (candidate === null) continue

		    // 3.5) 回合完成边沿：这是「状态事实」，与通知开关、静默无关，单独回报给调用方。
		    // 只认真正的投影边沿（退化路径的兜底没有 seq，也就没有可补记的「哪一轮」）。
		    if (candidate.projection !== null && COMPLETION_CATEGORIES.includes(candidate.category)) {
		      completions.push({
		        sessionId: id,
		        seq: projectionSeq(candidate.projection),
		        time: typeof candidate.projection?.time === 'number' ? candidate.projection.time : 0,
		        category: candidate.category,
		      })
		    }

		    // 4) 总开关 / 分类开关 / 静默。
		    if (!config.enabled || !categoryEnabled(candidate.category, config)) {
		      notes.push(`${id}: ${candidate.category} 未开启，跳过`)
		      continue
		    }
		    if (shouldSilence({ focused, isCurrent, config })) {
		      notes.push(`${id}: ${candidate.category} 因${config.silenceAllWhenFocused ? '窗口聚焦' : '当前会话且聚焦'}静默`)
		      continue
		    }

		    notifications.push({
		      sessionId: id,
		      dedupeKey: candidate.dedupeKey,
		      // 「需要你回应」通知携带它所对应的待交互 key：用户回答 / 批准后（该 key 消失或换成
		      // 新的），客户端半据此把仍然常驻在系统通知中心里的那条提醒撤掉（见 hub-notify 的
		      // `dismissStaleAnswers`）。其他类别没有对应关系，固定为 null。
		      pendingKey: candidate.category === 'answer' ? (candidate.pending?.key ?? null) : null,
		      ...describeNotification({
		        category: candidate.category,
		        title: titleOf(row),
		        projection: candidate.projection,
		        pending: candidate.pending,
		      }),
		    })
		  }

		  return { notifications, state: prune(next, recency, config), notes, completions }
		}

		/**
		 * 从一次观察里推导候选通知。
		 *
		 * `dedupeKey` 描述「这是哪一个事件」，供多标签页去重使用：同一个事件在多个页面
		 * 里会被算成同一个键（同一会话 + 同一事件），因此只有一个页面会真的弹。
		 * @param {object} args 推导输入。
		 * @returns {{category: string, projection: object|null, pending: object|null, dedupeKey: string}|null} 候选。
		 */
		function deriveCandidate({ id, watcher, status, projection, running, now, config, notes, allowRunningFallback = false }) {
		  const pending = lookup2(status, 'pendingInteraction')
		  const key = pendingKey(status)
		  if (pending !== null && PENDING_KINDS.includes(pending.kind) && key !== watcher.pendingKey) {
		    return { category: 'answer', projection, pending, dedupeKey: `answer:${key}` }
		  }

		  const seq = projectionSeq(projection)
		  if (seq > watcher.seq) {
		    const category = classifyOutcome(projection.outcome)
		    if (category === null) return null
		    const time = typeof projection.time === 'number' ? projection.time : 0
		    if (config.freshnessWindowMs > 0 && time > 0 && now - time > config.freshnessWindowMs) {
		      notes.push(`${id}: ${category} 事件过旧（${now - time}ms），只推进水位`)
		      return null
		    }
		    return { category, projection, pending: null, dedupeKey: `${category}:${seq}` }
		  }

		  // 退化路径：**只有调用方确证宿主半缺失**（allowRunningFallback）时才用 running
		  // 下降沿兜底成「完成」。projection === undefined 只说明「客户端这个连接上还没有
		  // 拿到该键的值」，那可能是新会话的第一个回合、也可能是连接刚建立——把它当成宿主
		  // 缺失就会弹出假「完成」。
		  if (allowRunningFallback && projection === undefined && watcher.running && running === false) {
		    return { category: 'completed', projection: null, pending: null, dedupeKey: 'completed:fallback' }
		  }
		  return null
		}

		/**
		 * 推进水位：消化本次观察到的投影 seq、待交互 key 与 running。
		 * @param {object} watcher 旧水位。
		 * @param {object|undefined} status 统一状态。
		 * @param {object|null} projection 投影值。
		 * @param {boolean} running 本次 running。
		 * @returns {object} 新水位。
		 */
		function advance(watcher, status, projection, running) {
		  return {
		    seq: Math.max(watcher.seq, projectionSeq(projection)),
		    pendingKey: pendingKey(status),
		    running,
		    seeded: true,
		  }
		}

		/** 归一化一份水位记录；非法形状回落到空水位。 */
		function normalizeWatcher(value) {
		  if (value === null || typeof value !== 'object') return emptyWatcher()
		  return {
		    seq: Number.isInteger(value.seq) ? value.seq : -1,
		    pendingKey: typeof value.pendingKey === 'string' ? value.pendingKey : null,
		    running: value.running === true,
		    seeded: value.seeded === true,
		  }
		}

		/** 把对象或 Map 统一成 [key, value] 数组。 */
		function toEntries(container) {
		  if (container instanceof Map) return [...container.entries()]
		  if (container !== null && typeof container === 'object') return Object.entries(container)
		  return []
		}

		/** 按 id 取值（对象或 Map 都支持）。 */
		function lookup(container, id) {
		  if (container instanceof Map) return container.get(id)
		  if (container !== null && typeof container === 'object') return container[id]
		  return undefined
		}

		/** 取统一状态里的一个字段；缺失统一成 null。 */
		function lookup2(status, field) {
		  if (status === null || typeof status !== 'object') return null
		  const value = status[field]
		  return value === undefined ? null : value
		}

		/**
		 * 投影值归一化：保留三态。
		 *
		 * - `undefined`：投影键缺失（宿主半未加载）；
		 * - `null`：键在但还没有回合结局；
		 * - 对象：真实结局（形状不对的对象也退化为 null，避免把脏值当事实）。
		 * @param {unknown} value 原始值。
		 * @returns {object|null|undefined} 归一化结果。
		 */
		function coerceProjection(value) {
		  if (value === undefined) return undefined
		  if (value === null || typeof value !== 'object') return null
		  return value
		}

		/** 投影里已消化的 seq；没有投影时返回 -1。 */
		function projectionSeq(projection) {
		  if (projection === null || projection === undefined) return -1
		  return Number.isInteger(projection.seq) ? projection.seq : -1
		}

		/** 待交互的 key（没有待交互时为 null）。 */
		function pendingKey(status) {
		  const pending = lookup2(status, 'pendingInteraction')
		  if (pending === null || typeof pending !== 'object') return null
		  const key = pending.key
		  return typeof key === 'string' && key !== '' ? key : null
		}

		/** running 取值：统一状态优先，其次会话行。 */
		function pickRunning(status, row) {
		  const running = lookup2(status, 'running')
		  if (typeof running === 'boolean') return running
		  return row?.running === true
		}

		/** 通知里展示的会话标题。 */
		function titleOf(row) {
		  const display = typeof row?.displayTitle === 'string' ? row.displayTitle.trim() : ''
		  if (display !== '') return display
		  const title = typeof row?.title === 'string' ? row.title.trim() : ''
		  return title
		}

		/**
		 * 裁剪水位表：按 updatedAt 保留最近的若干会话。
		 * @param {object} state 水位表。
		 * @param {Map<string, number>} recency 会话 id → updatedAt。
		 * @param {object} config 归一化配置。
		 * @returns {object} 裁剪后的水位表。
		 */
		function prune(state, recency, config) {
		  const ids = Object.keys(state)
		  const limit = config.maxRememberedSessions
		  if (limit <= 0 || ids.length <= limit) return state
		  const sorted = [...ids].sort((a, b) => (recency.get(b) ?? 0) - (recency.get(a) ?? 0))
		  const kept = sorted.slice(0, limit)
		  const out = {}
		  for (const id of kept) out[id] = state[id]
		  return out
		}
		//#endregion

		//#region src/hub-scroll.js —— 侧栏会话行定位、滚动与揭示控制器
		/**
		 * dsh-session-status-hub —— 侧栏会话行定位与滚动（纯浏览器 DOM 辅助，可在 Node 里单测）
		 *
		 * 两件事：
		 *
		 *   1. **侧栏揭示**：点击状态栏 chip / 通知跳转到某个会话后，让**左侧会话列表也滚动到该
		 *      会话行**（尽量垂直居中），见 {@link createRowRevealer}；
		 *   2. **状态栏滚轮**：标题栏那条窄带溢出时只有纵向滚轮可用，这里把纵向滚轮折算成横向
		 *      滚动量，见 {@link wheelScrollDelta}。
		 *
		 * ## 为什么插件要自己补侧栏滚动这一步
		 *
		 * 官方 ui-workspace 的侧栏**有**一套完整的 reveal 机制：
		 *   1. 展开目标会话所在的折叠分组；
		 *   2. 抬高该组的水位线（watermark），保证目标行不被「只显示前 N 条」折叠；
		 *   3. 目标行渲染后调用 `scrollIntoView({ block: "nearest" })`。
		 *
		 * 但这套机制只挂在**侧栏搜索结果点击**上（组件内部的 `openSearchResult` 会设置
		 * `revealSessionId`）。插件调用的是公开的 `uiWorkspace.openSession()`，它只切换主视图，
		 * 不会设置组件的内部 reveal 状态，因此列表不会滚动。
		 *
		 * ## 定位约定
		 *
		 * 官方侧栏列表行的 `data-row-key`（由 ui-workspace 的 Rows 组件写入，也用于它自身的
		 * 布局动画）：
		 *   - 会话行：`session:<sessionId>`
		 *   - 工作区分组行：`workspace:<workspaceId>`
		 *
		 * 这里按「先按属性前缀粗筛，再用 dataset 精确比较」查找，**不把会话 id 拼进 CSS
		 * 选择器**——id 里可能带引号/反斜杠，拼进选择器会抛异常或误匹配。
		 *
		 * @module dsh-session-status-hub/hub-scroll
		 */

		/** 会话行 `data-row-key` 的前缀。 */
		const SESSION_ROW_PREFIX = 'session:'

		/** 工作区分组行 `data-row-key` 的前缀。 */
		const WORKSPACE_ROW_PREFIX = 'workspace:'

		/**
		 * 跳转后等待侧栏渲染出目标会话行的上限（毫秒）。
		 *
		 * 点一下 chip 后列表要等 React 提交、必要时还要先抬高 watermark 才渲染目标行，
		 * 所以不是同步可见的；1.5 秒足够覆盖正常渲染，超过就静默放弃（绝不长时间占用帧）。
		 */
		const REVEAL_RETRY_TIMEOUT_MS = 1500

		/**
		 * 揭示重试的最大帧数。
		 *
		 * 与 {@link REVEAL_RETRY_TIMEOUT_MS} 取先到者：文档很大时每次重试都要扫一遍
		 * `[data-row-key]`，40 帧（约 0.7 秒 @60fps）已足够覆盖正常渲染，再等只是浪费。
		 */
		const REVEAL_MAX_ATTEMPTS = 40

		/**
		 * 按 `data-row-key` 精确定位一行。
		 * @param {Document|object|null} doc 文档（真实 DOM 或测试桩）。
		 * @param {string} key 目标 `data-row-key` 的完整值。
		 * @returns {Element|null} 命中的行元素；文档或行不存在时为 null。
		 */
		function findRowByKey(doc, key) {
		  if (doc === null || typeof doc !== 'object' || typeof doc.querySelectorAll !== 'function') return null
		  if (typeof key !== 'string' || key === '') return null
		  let rows
		  try {
		    rows = doc.querySelectorAll('[data-row-key]')
		  } catch {
		    // DOM 不可用（例如极早期的客户端或测试桩）时静默放弃：滚动只是锦上添花。
		    return null
		  }
		  if (rows === null || typeof rows !== 'object' || typeof rows.length !== 'number') return null
		  for (let index = 0; index < rows.length; index += 1) {
		    const row = rows[index]
		    if (row !== null && typeof row === 'object' && row.dataset?.rowKey === key) return row
		  }
		  return null
		}

		/**
		 * 找到侧栏里属于某个会话的行。
		 * @param {Document|object|null} doc 文档。
		 * @param {string} sessionId 会话 id。
		 * @returns {Element|null} 会话行；尚未渲染（未展开 / 被过滤）时为 null。
		 */
		function findSessionRow(doc, sessionId) {
		  if (typeof sessionId !== 'string' || sessionId === '') return null
		  return findRowByKey(doc, `${SESSION_ROW_PREFIX}${sessionId}`)
		}

		/**
		 * 找到某个工作区的分组行。
		 * @param {Document|object|null} doc 文档。
		 * @param {string} workspaceId 工作区 id；空串表示官方的「未分组」桶。
		 * @returns {Element|null} 分组行；不存在时为 null。
		 */
		function findWorkspaceRow(doc, workspaceId) {
		  if (typeof workspaceId !== 'string') return null
		  return findRowByKey(doc, `${WORKSPACE_ROW_PREFIX}${workspaceId}`)
		}

		/**
		 * 从 `uiWorkspace.workspaces.list` 的快照里找出某会话所属的工作区 id。
		 *
		 * 与官方 `owningGroupKey()` 同口径：第一个 `sessionIds` 包含该会话的工作区即归属；
		 * 快照可用但没有归属时返回空串（官方用空串表示「未分组」桶）；快照不可用（服务尚未
		 * 注册 / 形状不符）时返回 null，把「不知道」与「确定未分组」区分开。
		 * @param {object|undefined|null} snapshot 工作区列表快照，形如 `{ items: [{ workspaceId, sessionIds }] }`。
		 * @param {string} sessionId 会话 id。
		 * @returns {string|null} 工作区 id（可能是空串）；无法判定时为 null。
		 */
		function owningWorkspaceIdOf(snapshot, sessionId) {
		  if (typeof sessionId !== 'string' || sessionId === '') return null
		  const items = Array.isArray(snapshot?.items) ? snapshot.items : null
		  if (items === null) return null
		  for (const item of items) {
		    if (item === null || typeof item !== 'object') continue
		    if (!Array.isArray(item.sessionIds) || !item.sessionIds.includes(sessionId)) continue
		    return typeof item.workspaceId === 'string' ? item.workspaceId : null
		  }
		  return ''
		}

		/**
		 * 把一行滚动到可滚动祖先的**垂直居中**位置。
		 *
		 * 用 `block: "center"` 而不是官方 reveal 的 `nearest`：点击 chip / 通知是一次
		 * 「带我去看看这个会话」的显式跳转，目标行落在列表中部最醒目，也方便继续上下浏览；
		 * `nearest` 只保证「不被裁剪」，长列表里目标行会贴在列表顶部或底部的边缘，不够明确。
		 *
		 * 列表首尾的行无法真正居中时，浏览器会自动收敛到可滚动范围的边界——这正是
		 * 「尽量居中」：能居中就居中，不能就贴边，不会滚过头。滚动失败（宿主不支持
		 * 该选项等）只当没发生，绝不抛出。
		 * @param {Element|null} row 行元素。
		 */
		function scrollRowIntoView(row) {
		  if (row === null || typeof row !== 'object' || typeof row.scrollIntoView !== 'function') return
		  try {
		    row.scrollIntoView({ block: 'center' })
		  } catch {
		    /* 滚动只是锦上添花：失败不影响跳转与列表本身 */
		  }
		}

		/**
		 * 把侧栏列表滚动到某个会话行。
		 *
		 * 优先滚到会话行本身；找不到时退化为它所属的工作区分组行——分组被折叠时会话行
		 * 根本不会渲染，把用户带到分组标题仍比什么都不做强。
		 * @param {Document|object|null} doc 文档。
		 * @param {string} sessionId 会话 id。
		 * @param {{ workspaces?: object }} [context] 可选：`uiWorkspace.workspaces.list` 的快照，
		 *   仅用于「会话行不在 DOM 时找分组行」。
		 * @returns {'session'|'workspace'|null} 实际滚动到的行类型；没有滚动时为 null。
		 */
		function scrollSessionRowIntoView(doc, sessionId, context = {}) {
		  const sessionRow = findSessionRow(doc, sessionId)
		  if (sessionRow !== null) {
		    scrollRowIntoView(sessionRow)
		    return 'session'
		  }
		  const workspaceId = owningWorkspaceIdOf(context?.workspaces, sessionId)
		  if (workspaceId === null) return null
		  const workspaceRow = findWorkspaceRow(doc, workspaceId)
		  if (workspaceRow === null) return null
		  scrollRowIntoView(workspaceRow)
		  return 'workspace'
		}

		/**
		 * 创建一个「跳转后把侧栏滚到目标行」的控制器。
		 *
		 * ## 为什么要重试
		 *
		 * 跳转先改当前会话，侧栏列表要等 React 提交后才会（必要时先抬高该组 watermark 再）渲染
		 * 目标行，所以刚跳完那一刻目标行**可能还不在 DOM 里**。这里用 rAF 反复试到
		 * {@link REVEAL_RETRY_TIMEOUT_MS} 与 {@link REVEAL_MAX_ATTEMPTS} 先到者为止，
		 * 每次只扫一遍 `[data-row-key]`。
		 *
		 * ## 为什么只认最新一次跳转
		 *
		 * 连续点几个 chip 时，前几次的重试循环不能把列表再拉回旧会话——所以每次跳转领一个自增
		 * 序号，循环里发现序号变了就立刻退出。
		 *
		 * @param {object} options 依赖注入。
		 * @param {string} options.pluginId 日志标签。
		 * @param {() => Document|object|null} options.getDocument 取当前文档（测试注入）。
		 * @param {() => object|undefined} [options.getWorkspaces] 取 `uiWorkspace.workspaces.list`
		 *   快照，仅用于「会话行不在 DOM 时找所属分组行」。
		 * @param {() => boolean} [options.isCancelled] 插件已卸载时返回 true，让等待循环退出。
		 * @param {() => number} [options.now] 当前时间（测试注入）。
		 * @param {(callback: () => void) => void} [options.schedule] 下一帧调度（默认 rAF，缺省退回定时器）。
		 * @returns {(sessionId: string) => void} 揭示动作。
		 */
		function createRowRevealer({
		  pluginId,
		  getDocument,
		  getWorkspaces,
		  isCancelled = () => false,
		  now = () => Date.now(),
		  schedule,
		}) {
		  /** 每次跳转的序号：新跳转让旧的等待循环立刻退出。 */
		  let sequence = 0

		  /**
		   * 在下一帧再试一次（优先 rAF，没有时退回定时器）。
		   * @param {() => void} callback 回调。
		   * @returns {void}
		   */
		  const nextFrame = schedule ?? ((callback) => {
		    try {
		      if (typeof requestAnimationFrame === 'function') {
		        requestAnimationFrame(callback)
		        return
		      }
		    } catch {
		      /* 某些宿主没有 rAF：退回定时器 */
		    }
		    setTimeout(callback, 16)
		  })

		  return (sessionId) => {
		    if (typeof sessionId !== 'string' || sessionId === '') return
		    const doc = getDocument()
		    if (doc === null || doc === undefined) return
		    const mine = (sequence += 1)
		    const deadline = now() + REVEAL_RETRY_TIMEOUT_MS
		    let attempts = 0
		    const attempt = () => {
		      if (isCancelled() || mine !== sequence) return
		      let hit = null
		      try {
		        hit = scrollSessionRowIntoView(doc, sessionId, { workspaces: getWorkspaces?.() })
		      } catch (error) {
		        console.debug(`[${pluginId}] 滚动会话列表失败`, error)
		        return
		      }
		      if (hit !== null) return
		      attempts += 1
		      if (attempts >= REVEAL_MAX_ATTEMPTS) return
		      if (now() >= deadline) return
		      nextFrame(attempt)
		    }
		    attempt()
		  }
		}

		/** 鼠标滚轮「按行滚动」时，一行折算成多少像素（Firefox 的 deltaMode === 1）。 */
		const WHEEL_LINE_HEIGHT_PX = 16

		/**
		 * 把一次 `wheel` 事件换算成状态栏的**横向**滚动量（纯函数，可单测）。
		 *
		 * ## 为什么需要它
		 *
		 * 状态栏是一行横向排列的 chip，溢出时容器是 `overflow-x: auto`（滚动条被隐藏）。
		 * 但用户的鼠标只有**纵向**滚轮：浏览器不会把纵向滚轮自动变成横向滚动，于是「滚轮滚不动
		 * 顶部这一排会话」。这里把纵向滚轮量折算成 `scrollLeft` 增量，让滚轮在这条窄带上可用。
		 *
		 * ## 什么时候「不吃」事件
		 *
		 * 返回 0 表示调用方**不要动 `scrollLeft`、也不要 `preventDefault`**：
		 *
		 *   - 容器根本没横向溢出（`scrollWidth <= clientWidth`）：没有可滚的东西，事件该给外层；
		 *   - 本来就是横向意图（`|deltaX| >= |deltaY|`，触控板左右滑 / Shift+滚轮）：交给浏览器原生处理；
		 *   - 已经滚到这一方向的头 / 尾：继续吞事件会让「滚到底之后整个应用像卡住」，交回外层更自然。
		 *
		 * @param {object} input 输入。
		 * @param {number} [input.deltaX] 横向滚轮量（像素或按 {@link input.deltaMode} 的单位）。
		 * @param {number} [input.deltaY] 纵向滚轮量。
		 * @param {number} [input.deltaMode] DOM 的 `WheelEvent.deltaMode`：0 像素、1 行、2 页。
		 * @param {number} [input.scrollWidth] 容器的 `scrollWidth`。
		 * @param {number} [input.clientWidth] 容器的 `clientWidth`。
		 * @param {number} [input.scrollLeft] 容器当前的 `scrollLeft`。
		 * @returns {number} 需要叠加到 `scrollLeft` 上的像素增量；0 表示不处理这次事件。
		 */
		function wheelScrollDelta({
		  deltaX = 0,
		  deltaY = 0,
		  deltaMode = 0,
		  scrollWidth = 0,
		  clientWidth = 0,
		  scrollLeft = 0,
		} = {}) {
		  const max = (Number.isFinite(scrollWidth) ? scrollWidth : 0) - (Number.isFinite(clientWidth) ? clientWidth : 0)
		  if (!(max > 0)) return 0
		  const scale = deltaMode === 1 ? WHEEL_LINE_HEIGHT_PX : deltaMode === 2 ? (clientWidth > 0 ? clientWidth : 0) : 1
		  const dx = (Number.isFinite(deltaX) ? deltaX : 0) * scale
		  const dy = (Number.isFinite(deltaY) ? deltaY : 0) * scale
		  // 横向意图（或纯横向滚动）原样交给浏览器：我们只负责「纵向 → 横向」这一步。
		  if (Math.abs(dx) >= Math.abs(dy)) return 0
		  const start = Number.isFinite(scrollLeft) ? scrollLeft : 0
		  // 到边界就让位：否则滚到最右之后滚轮会一直被这条窄带吞掉。
		  if ((dy < 0 && start <= 0) || (dy > 0 && start >= max)) return 0
		  return Math.max(-start, Math.min(max - start, dy))
		}
		//#endregion

		//#region src/hub-json-store.js —— localStorage JSON 读写
		/**
		 * dsh-session-status-hub —— localStorage 的 JSON 读写层（零依赖，可单测）
		 *
		 * 只做一件事：把「读一个 JSON 键」和「写一个 JSON 键」的**全部失败路径**关在这里。
		 *
		 * 为什么值得单独一层：这些读写散落在配置、水位、确认表、待查看记账、去重窗口、诊断日志
		 * 六处，每处都要处理「没有 localStorage（纯 Node 测试）」「键不存在」「JSON 坏了」
		 * 「配额满 / 隐私模式」四件事，抄六遍必然漏。这里统一成「读失败回落默认值、写失败只记日志」。
		 *
		 * 依赖通过参数注入（`storage` / `warn`），因此可以在 Node 里用假存储直接测，不碰真全局。
		 *
		 * @module dsh-session-status-hub/hub-json-store
		 */

		/**
		 * 创建一个 JSON 存储读写器。
		 *
		 * @param {object} [options] 注入点。
		 * @param {string} [options.pluginId] 日志标签前缀。
		 * @param {{ getItem: (key: string) => string|null, setItem: (key: string, value: string) => void }|null} [options.storage]
		 *   存储后端；缺省用当前环境的 `localStorage`（纯 Node 下没有则所有读写静默降级）。
		 * @param {(message: string, error?: unknown) => void} [options.warn] 告警回调（默认 console.warn）。
		 * @returns {{
		 *   read: (key: string, fallback: unknown) => unknown,
		 *   write: (key: string, value: unknown) => void,
		 *   remove: (key: string) => void,
		 * }} 读写器。
		 */
		function createJsonStore(options = {}) {
		  const {
		    pluginId = 'dsh-session-status-hub',
		    storage = typeof localStorage === 'undefined' ? null : localStorage,
		    warn = (message, error) => console.warn(message, error),
		  } = options

		  /**
		   * 读一个 JSON 键；任何异常都回落到默认值。
		   * @param {string} key 存储键。
		   * @param {unknown} fallback 默认值。
		   * @returns {unknown} 解析结果或默认值（`null` / `undefined` 也按默认值处理）。
		   */
		  const read = (key, fallback) => {
		    try {
		      if (storage === null) return fallback
		      const raw = storage.getItem(key)
		      if (raw === null || raw === '') return fallback
		      const value = JSON.parse(raw)
		      return value === null || value === undefined ? fallback : value
		    } catch (error) {
		      warn(`[${pluginId}] 读取 ${key} 失败，使用默认值`, error)
		      return fallback
		    }
		  }

		  /**
		   * 写一个 JSON 键；配额 / 隐私模式导致的失败只记日志，绝不抛出。
		   * @param {string} key 存储键。
		   * @param {unknown} value 待写入值。
		   * @returns {void}
		   */
		  const write = (key, value) => {
		    try {
		      if (storage === null) return
		      storage.setItem(key, JSON.stringify(value))
		    } catch (error) {
		      warn(`[${pluginId}] 写入 ${key} 失败`, error)
		    }
		  }

		  /**
		   * 删掉一个键（迁移旧前缀时用）。存储后端不支持删除、或删除失败，都只当没发生。
		   * @param {string} key 存储键。
		   * @returns {void}
		   */
		  const remove = (key) => {
		    try {
		      if (storage === null) return
		      storage.removeItem?.(key)
		    } catch (error) {
		      warn(`[${pluginId}] 删除 ${key} 失败`, error)
		    }
		  }

		  return { read, write, remove }
		}
		//#endregion

		//#region src/hub-stores.js —— 配置 / 水位 / 确认表 / 后台完成记账
		/**
		 * dsh-session-status-hub —— 客户端半的四份持久状态（配置 / 水位 / 报错确认 / 后台完成记账）
		 *
		 * 这一层把「插件在浏览器里记着什么」收拢到一处，其余模块只通过它读写：
		 *
		 * | 状态 | 形状 | 谁写 | 谁读 |
		 * |---|---|---|---|
		 * | 配置 | 见 notify-core 的 DEFAULT_CONFIG | `patchConfig` | 通知落地、状态栏、宿主路由 |
		 * | 通知水位 | `{ [id]: { seq, pendingKey, running, seeded } }` | tick（合并落盘） | `planNotifications` |
		 * | 报错确认 | `{ [id]: seq }` | `ackError` | `deriveHubRows`、行悬停提示 |
		 * | 后台完成 | `{ [id]: seq }` | `markLocalUnread` | `deriveHubRows`（绿点 / 绿灯） |
		 *
		 * 设计要点：
		 *
		 *   - **写盘与调度分离**。水位是高频变化的（每次推送都可能推进），所以不在这里落盘；
		 *     由调用方合并成一次 `watermarks.flush()`。其余三份都是「用户动作级」的低频写入，
		 *     直接落盘更简单。
		 *   - **变化与否要说清楚**。`ackError` / `markLocalUnread` / `clearLocalUnread` 都返回
		 *     布尔，调用方据此决定要不要重新观察一次（`scheduleTick`）——否则会陷入
		 *     「写→观察→再写」的空转。
		 *   - **归一化靠注入**。非法持久值（老版本、手工改过）必须被丢掉，但归一化函数住在
		 *     模型层（`normalizeConfig` / `normalizeSeqMap`），这里用参数接进来，避免这一层
		 *     反过来依赖模型层的实现细节。
		 *
		 * @module dsh-session-status-hub/hub-stores
		 */

		/**
		 * 一个极简快照仓库，供 React 的 `useSyncExternalStore` 订阅。
		 *
		 * 只在引用真的变化时才通知订阅者：`set` 收到同一个引用直接返回。
		 * @param {object} initial 初始值。
		 * @returns {{ getSnapshot: () => object, subscribe: (listener: () => void) => () => void, set: (next: object) => void }}
		 *   仓库接口。
		 */
		function createSnapshotStore(initial) {
		  let value = initial
		  const listeners = new Set()
		  return {
		    getSnapshot: () => value,
		    subscribe: (listener) => {
		      listeners.add(listener)
		      return () => { listeners.delete(listener) }
		    },
		    set: (next) => {
		      if (next === value) return
		      value = next
		      for (const listener of [...listeners]) {
		        try {
		          listener()
		        } catch (error) {
		          console.warn('[dsh-session-status-hub] 状态栏订阅者抛错', error)
		        }
		      }
		    },
		  }
		}

		/**
		 * 把旧前缀下的持久状态搬到新前缀（插件改名时用，一次性）。
		 *
		 * 规则：
		 *   - 只搬「新键还没有数据、旧键有数据」的那些项；新键已有数据一律不覆盖（用户已经在用新键了）；
		 *   - 搬完删掉旧键，避免下次重复搬；
		 *   - 全程只读写 localStorage，不做任何归一化——搬过去的原样继续走各自的归一化入口。
		 *
		 * @param {object} options 迁移输入。
		 * @param {{ read: Function, write: Function, remove: Function }} options.store JSON 读写器。
		 * @param {Record<string, string>} options.keys 新键集合。
		 * @param {Record<string, string>} options.legacyKeys 旧键集合（与 `keys` 同名）。
		 * @returns {string[]} 真正搬迁过的状态名（用于日志）。
		 */
		function migrateLegacyKeys({ store, keys, legacyKeys }) {
		  const moved = []
		  if (legacyKeys === null || typeof legacyKeys !== 'object') return moved
		  for (const [name, target] of Object.entries(keys)) {
		    const source = legacyKeys[name]
		    if (typeof source !== 'string' || source === '' || source === target) continue
		    if (store.read(target, undefined) !== undefined) continue
		    const legacy = store.read(source, undefined)
		    if (legacy === undefined) continue
		    store.write(target, legacy)
		    store.remove?.(source)
		    moved.push(name)
		  }
		  return moved
		}

		/**
		 * 创建四份持久状态。
		 *
		 * @param {object} options 依赖注入。
		 * @param {{ read: (key: string, fallback: unknown) => unknown, write: (key: string, value: unknown) => void }} options.store
		 *   JSON 读写器（见 hub-json-store）。
		 * @param {{ config: string, watermarks: string, ack: string, unread: string }} options.keys 四个存储键。
		 * @param {{ config?: (raw: unknown) => object, seqMap?: (raw: unknown) => object }} [options.normalize]
		 *   归一化函数；缺省时按「不认识的值一律丢掉」处理。
		 * @returns {{
		 *   config: object,
		 *   patchConfig: (patch: object) => object,
		 *   watermarks: { get: () => object, set: (next: object) => void, flush: () => void },
		 *   acks: { getSnapshot: () => object, subscribe: (listener: () => void) => () => void, set: (next: object) => void },
		 *   localUnread: { getSnapshot: () => object, subscribe: (listener: () => void) => () => void, set: (next: object) => void },
		 *   ackError: (sessionId: string, seq: number) => boolean,
		 *   markLocalUnread: (sessionId: string, seq: number) => boolean,
		 *   clearLocalUnread: (sessionId?: string) => boolean,
		 * }} 状态仓库。
		 */
		function createHubStores({ store, keys, normalize = {} }) {
		  const normalizeConfig = typeof normalize.config === 'function' ? normalize.config : () => ({})
		  const normalizeSeqMap = typeof normalize.seqMap === 'function' ? normalize.seqMap : () => ({})

		  /** 生效中的配置：对象本身被就地更新（组件通过 getConfig 读快照）。 */
		  const config = normalizeConfig(store.read(keys.config, {}))

		  let watermarks = store.read(keys.watermarks, {})
		  if (watermarks === null || typeof watermarks !== 'object') watermarks = {}

		  /** 已确认的报错回合：`{ [sessionId]: seq }`。 */
		  const acks = createSnapshotStore(normalizeSeqMap(store.read(keys.ack, {})))

		  /** 「后台完成、尚未查看」的会话：`{ [sessionId]: seq }`。 */
		  const localUnread = createSnapshotStore(normalizeSeqMap(store.read(keys.unread, {})))

		  return {
		    config,

		    /**
		     * 合并写入配置（立即生效并落盘）。
		     * @param {object} patch 部分配置。
		     * @returns {object} 生效后的完整配置（与 {@link config} 同一个对象）。
		     */
		    patchConfig(patch) {
		      Object.assign(config, normalizeConfig({ ...config, ...patch }))
		      store.write(keys.config, config)
		      return config
		    },

		    watermarks: {
		      /** @returns {object} 通知水位表。 */
		      get: () => watermarks,
		      /** 替换水位表（由 tick 每次观察后调用，不落盘）。 */
		      set: (next) => { watermarks = next },
		      /** 把当前水位落盘（由调用方按合并窗口调用）。 */
		      flush: () => { store.write(keys.watermarks, watermarks) },
		    },

		    acks,
		    localUnread,

		    /**
		     * 确认某个会话的报错（点击状态栏条目 / 正在看该会话时自动确认）。
		     *
		     * 只前进不后退：seq 不大于已确认值时不写入、不通知订阅者。
		     * @param {string} sessionId 会话 id。
		     * @param {number|null} seq 报错回合的投影序号；null 不是合法确认值。
		     * @returns {boolean} 记账是否发生了变化。
		     */
		    ackError(sessionId, seq) {
		      if (typeof sessionId !== 'string' || sessionId === '') return false
		      if (!Number.isInteger(seq) || seq < 0) return false
		      const current = acks.getSnapshot()
		      if ((current[sessionId] ?? -1) >= seq) return false
		      const next = { ...current, [sessionId]: seq }
		      store.write(keys.ack, next)
		      acks.set(next)
		      return true
		    },

		    /**
		     * 补记一条「后台完成、尚未查看」。
		     *
		     * 只在窗口不在前台时由调用方使用：这正是官方 `completionUnread` 漏掉的那一类
		     * （主视图会话）。同一个会话的旧 seq 不会被更旧的边沿覆盖；重复调用是幂等的。
		     * @param {string} sessionId 会话 id。
		     * @param {number} seq 该回合结局的投影序号。
		     * @returns {boolean} 记账是否发生了变化。
		     */
		    markLocalUnread(sessionId, seq) {
		      if (typeof sessionId !== 'string' || sessionId === '') return false
		      if (!Number.isInteger(seq) || seq < 0) return false
		      const current = localUnread.getSnapshot()
		      if ((current[sessionId] ?? -1) >= seq) return false
		      const next = { ...current, [sessionId]: seq }
		      store.write(keys.unread, next)
		      localUnread.set(next)
		      return true
		    },

		    /**
		     * 清掉某个会话（或缺省全部）的「后台完成」记账。
		     *
		     * 触发时机：窗口回到前台且正在看该会话、用户点了该会话的通知 / chip（openSession）。
		     * @param {string} [sessionId] 会话 id；不传表示全部清掉。
		     * @returns {boolean} 记账是否发生了变化。
		     */
		    clearLocalUnread(sessionId) {
		      const current = localUnread.getSnapshot()
		      if (sessionId === undefined) {
		        if (Object.keys(current).length === 0) return false
		        store.write(keys.unread, {})
		        localUnread.set({})
		        return true
		      }
		      if (!Object.hasOwn(current, sessionId)) return false
		      const next = { ...current }
		      delete next[sessionId]
		      store.write(keys.unread, next)
		      localUnread.set(next)
		      return true
		    },
		  }
		}
		//#endregion

		//#region src/hub-notify.js —— 通知落地（短 tag / 跨标签页去重 / 落地日志）
		/**
		 * dsh-session-status-hub —— 通知落地层（跨标签页去重 / 短 tag / 落地诊断日志）
		 *
		 * 这一层只负责「把引擎算出来的通知真的交给系统，并留下可查的证据」。它不判断该不该弹
		 * （那是 `planNotifications` 的事），也不决定文案（`describeNotification` 的事）。
		 *
		 * 三件容易踩坑、因此集中在这里的事：
		 *
		 * 1. **tag 必须短**：Windows 的 toast 对 `tag` 长度有硬限制，超了会让整条通知在 Chromium
		 *    内部被静默丢弃（`show` / `failed` 都不派发，Windows 连 2416 都没有）。见
		 *    {@link shortToastTag} 的实测表。
		 * 2. **多标签页去重**：同一事件在多个页面里会各算一次，靠 `claimEvent` 落 localStorage
		 *    抢一个 4 秒窗口，只有一个页面真的弹。
		 * 3. **落地日志**：桌面端渲染进程的控制台平时没人看，而「通知没弹」是现场过去之后才被
		 *    发现的故障。把权限、构造结果、`show` / `failed` / `no-event` 留在 localStorage 里，
		 *    事后能判断是插件没发、Electron 没交给系统，还是系统没显示。
		 * 4. **撤回过期通知**：Windows 的 toast 一旦弹出，插件不主动 `close()` 它就会一直留在
		 *    操作中心里（屏幕上那一条按系统默认时间淡出；「需要你回应」例外——它常驻，见
		 *    `show()` 里的按钮设计）。本层登记还活着的通知，供调用方在「用户已经看了这个
		 *    会话」或「待交互已经处理」时撤掉；不登记就只能等它自己消失。
		 *
		 * 「需要你回应」的常驻与按钮设计也集中在 `show()`：常驻（`requireInteraction`）意味着
		 * Windows 必须给 toast 配至少一颗动作按钮，这颗按钮由我们自己给——「打开对话」——而不是
		 * 让平台自动补一颗语义含糊的「关闭」（点它同样会跳会话，见 `show()` 里的实测记录）。
		 *
		 * @module dsh-session-status-hub/hub-notify
		 */

		/** 多标签页去重窗口：同一事件在此窗口内只允许一个页面真的弹通知。 */
		const CROSS_TAB_WINDOW_MS = 4000

		/** 通知结果诊断日志保留条数（环形，只留最近若干条）。 */
		const NOTIFY_LOG_LIMIT = 20

		/**
		 * 登记表最多保留多少条仍然活着的通知。
		 *
		 * 单个页面开着几天不关时，通知会一直累积；每条都要留一个 `Notification` 引用来支持
		 * 「之后打开会话再撤回」。超过上限时只丢弃**最旧记录的引用**（不调用 `close()`，那条
		 * 通知本来也早就沉到操作中心底部了），避免登记表无界增长。
		 */
		const MAX_LIVE_TOASTS = 100

		/**
		 * 等待通知回执事件的上限（毫秒）。
		 *
		 * 超过这个时间 `show` / `failed` 都没来，记成 `no-event`。**它只表示「没等到回执」，
		 * 不表示「没显示」**：也可能显示了但回执没派发。因此 `no-event` 只能当「未知」看，
		 * 绝不能用它去判定失败或触发重发——那会在已经显示过的通知上再补一条重复的。
		 * 真正要确认「到没到系统」，查 Windows 的
		 * `Microsoft-Windows-PushNotification-Platform/Operational` 有没有 2416。
		 */
		const NOTIFY_SHOW_TIMEOUT_MS = 2500

		/**
		 * 「需要你回应」通知上自带按钮的文案与激活 ID。
		 *
		 * Windows 规定常驻 toast 必须至少带一颗动作按钮（见 `show()` 里的完整来龙去脉）；
		 * 这颗按钮由我们显式给出，语义就是它的行为本身：点下去跳回会话。文案与
		 * `describeNotification` 里的标题一样硬编码中文——桌面端文案尚未做 locale，同一口径。
		 *
		 * ## 走的是 Web Notifications API，不是 Electron 主进程的那套
		 *
		 * 插件在**渲染进程**里弹通知，动作字典是 **Web Notifications API** 的形状：
		 * `{ action, title }` —— `action` 是激活时回传的标识（任意非空字符串，值本身没有语义），
		 * `title` 才是按钮上显示的文字。**不要**写成 Electron **主进程** `Notification` 的
		 * `NotificationAction`（`{ type, text }`，那是 Node 侧结构）：渲染进程的构造器按 Web 字典
		 * 逐成员解构，`action` 缺失会当场抛 TypeError，整条通知直接没了——2026-11-18 实测：
		 * 一批「需要你回应」通知全部停在 `construct-failed`，其余类别因为不带按钮而照常弹。
		 */
		const OPEN_SESSION_ACTION_TEXT = '打开对话'

		/** 按钮的激活 ID：只在诊断日志里出现，用于对应「这颗按钮被点了」的回传标识。 */
		const OPEN_SESSION_ACTION_ID = 'open-session'

		/**
		 * 把一条通知的身份压成可以安全交给 Windows 的短 `tag`。
		 *
		 * ## 为什么必须压短（2026-10-26 实测）
		 *
		 * Windows 的 toast 对 `tag` 长度有硬限制，超了之后**整条通知在 Chromium 里被悄悄
		 * 丢掉**：`new Notification()` 构造成功、`show` 和 `failed` 都不派发、Windows 的
		 * `PushNotification-Platform` 连 `2416`（本地通知提交）都没有——表现跟「插件压根没发」
		 * 一模一样，所以这个坑一直查不出来。同机（Windows 11 + Electron 44.7.0）对照实验：
		 *
		 * | tag | 结果 |
		 * |---|---|
		 * | 不带 tag | `show`，Windows 有 2416 |
		 * | `ab-x`（4 字符） | `show`，Windows 有 2416 |
		 * | `abcdefghij123456`（16 字符） | `show`，Windows 有 2416 |
		 * | `dsh-session-hub:session-82ed72ce-…#completed:1345`（63 字符） | 无 `show`、无 `failed`、Windows 无 2416 |
		 *
		 * 结论：**16 字符以内安全，几十个字符必丢**。因此不再把可读的
		 * `<插件>:<会话>#<事件>` 直接当 tag，而是取它的哈希，压成「`dsh` + 12 位十六进制」
		 * ＝ 15 个字符，严格低于那 16 字符的实验安全上限。
		 *
		 * ## 为什么是 48 位而不是 32 位
		 *
		 * tag 的唯一性只用来避开平台侧「同 tag 替换」分支；但 32 位哈希在几百条通知的量级上
		 * 已经有可观的碰撞概率，而碰撞的后果是「新通知顶掉旧通知」。两趟不同偏移基的 FNV-1a
		 * 拼成 48 位，碰撞概率降到可以忽略，长度也只多 4 个字符。
		 *
		 * 去重本身**不**依赖 tag：同一事件只弹一次由 `claimEvent` + 水位负责，tag 只影响
		 * 平台侧的替换 / 合并语义。所以哈希不可读不影响正确性；可读的身份原样记进诊断日志。
		 *
		 * @param {string} identity 完整身份串（`<插件>:<会话>#<事件键>`）。
		 * @returns {string} 15 个字符的 tag，只含 `[a-z0-9]`。
		 */
		function shortToastTag(identity) {
		  /** FNV-1a 32 位；换一个偏移基就是另一趟独立散列。 */
		  const fnv1a = (seed) => {
		    let hash = seed >>> 0
		    for (let index = 0; index < identity.length; index += 1) {
		      hash ^= identity.charCodeAt(index)
		      hash = Math.imul(hash, 0x01000193) >>> 0
		    }
		    return hash
		  }
		  const high = fnv1a(0x811c9dc5)
		  const low = fnv1a(0x9e3779b9)
		  return `dsh${high.toString(16).padStart(8, '0')}${(low & 0xffff).toString(16).padStart(4, '0')}`
		}

		/**
		 * 创建一个通知落地器。
		 *
		 * @param {object} options 依赖注入。
		 * @param {string} options.pluginId 插件 id（日志标签、tag 身份前缀）。
		 * @param {{ recent: string, notifyLog: string }} options.keys 去重窗口与诊断日志的存储键。
		 * @param {{ read: (key: string, fallback: unknown) => unknown, write: (key: string, value: unknown) => void }} options.store
		 *   JSON 读写器（见 hub-json-store）。
		 * @param {() => object} options.getConfig 读取当前配置（每次都读，改配置立即生效）。
		 * @param {() => boolean} options.isFocused 窗口此刻是否「用户就在看」（决定点击是否请求前置窗口）。
		 * @param {(sessionId: string, options?: { raise?: boolean }) => void} options.openSession 点击通知的跳转动作。
		 * @param {() => void} [options.onFirstShow] 首次成功弹出通知时的钩子（用来预热宿主半的 worker）。
		 * @param {() => number} [options.now] 当前时间（测试注入）。
		 * @returns {{
		 *   show: (notification: object) => void,
		 *   dismissSession: (sessionId: string) => number,
		 *   dismissStaleAnswers: (currentPendingKeyOf: (sessionId: string) => (string|null|undefined)) => number,
		 *   getLive: () => Array<object>,
		 *   getLog: () => Array<object>,
		 *   clearLog: () => Array<object>,
		 * }} 落地器。
		 */
		function createNotifySink({
		  pluginId,
		  keys,
		  store,
		  getConfig,
		  isFocused,
		  openSession,
		  onFirstShow = () => {},
		  now = () => Date.now(),
		}) {
		  /** 预热只发一次：通知一弹出就去让宿主半把 PowerShell 编译好。 */
		  let warmedUp = false

		  /**
		   * 仍然挂在系统里的通知：短 tag → 登记项。
		   *
		   * 保留 `toast` 引用是「之后还能撤掉」的唯一前提：`Notification` 对象一旦被回收，
		   * 就没法再对 Windows 里那条 toast 调 `close()`。登记项在点击、用户手动关闭、系统拒绝
		   * 或调用方主动撤回时移除；`MAX_LIVE_TOASTS` 兜住极端情况下（`close` 事件不派发）的增长。
		   * @type {Map<string, { toast: object, sessionId: string, category: string, dedupeKey: string, pendingKey: string|null }>}
		   */
		  const liveToasts = new Map()

		  /**
		   * 把一条仍然活着的通知从登记表里移除（只丢引用，不关闭）。
		   * @param {string} tag 通知的短 tag。
		   * @returns {void}
		   */
		  const forgetLive = (tag) => {
		    liveToasts.delete(tag)
		  }

		  /**
		   * 关闭并移除一条仍然活着的通知。
		   *
		   * Windows 上 `close()` 会同时把 toast 从屏幕和操作中心删除（Electron 文档语义）；
		   * 关闭失败只告警——调用方（打开会话 / 待交互消失）绝不能被通知清理拖垮。
		   * @param {string} tag 通知的短 tag。
		   * @returns {boolean} 登记表里确实有这条通知并尝试了关闭。
		   */
		  const closeLive = (tag) => {
		    const entry = liveToasts.get(tag)
		    if (entry === undefined) return false
		    liveToasts.delete(tag)
		    try {
		      entry.toast.close()
		    } catch (error) {
		      console.warn(`[${pluginId}] 关闭通知失败`, error)
		    }
		    return true
		  }

		  /**
		   * 登记一条刚构造成功的通知，并裁掉过旧的引用。
		   * @param {string} tag 通知的短 tag。
		   * @param {object} toast 通知对象。
		   * @param {object} notification 引擎产出的通知描述。
		   * @returns {void}
		   */
		  const rememberLive = (tag, toast, notification) => {
		    // 同一个 tag 再次出现（去重窗口过期后的重复事件）：旧对象只丢引用、不关闭。
		    // 平台侧同 tag 的通知已经被新 toast 替换，这时再 close 旧对象有可能把新弹窗一起关掉。
		    forgetLive(tag)
		    liveToasts.set(tag, {
		      toast,
		      sessionId: String(notification.sessionId),
		      category: String(notification.category ?? ''),
		      dedupeKey: String(notification.dedupeKey ?? ''),
		      pendingKey: typeof notification.pendingKey === 'string' && notification.pendingKey !== ''
		        ? notification.pendingKey
		        : null,
		    })
		    while (liveToasts.size > MAX_LIVE_TOASTS) {
		      const oldest = liveToasts.keys().next().value
		      if (oldest === undefined) break
		      liveToasts.delete(oldest)
		    }
		  }

		  /**
		   * 跨标签页去重：同一事件在多个页面里只会有一个页面真的弹通知。
		   *
		   * 判定依据是引擎给出的 `dedupeKey`（同一会话 + 同一事件）。窗口外的键会被清理，
		   * 因此这张表不会无限增长；多页面同时写入的竞态最多导致一次重复通知。
		   * @param {string} dedupeKey 事件键。
		   * @returns {boolean} true 表示本次由自己弹。
		   */
		  const claimEvent = (dedupeKey) => {
		    const at = now()
		    const recent = store.read(keys.recent, {})
		    const kept = {}
		    if (recent !== null && typeof recent === 'object') {
		      for (const [key, time] of Object.entries(recent)) {
		        if (typeof time === 'number' && at - time < CROSS_TAB_WINDOW_MS) kept[key] = time
		      }
		    }
		    const claimed = kept[dedupeKey] === undefined
		    if (claimed) kept[dedupeKey] = at
		    store.write(keys.recent, kept)
		    return claimed
		  }

		  /**
		   * 记录一条通知结果诊断（环形日志，落 localStorage）。
		   *
		   * 为什么要落盘而不是只 `console.warn`：桌面端的渲染进程控制台平时没人看，
		   * 而「通知没弹」恰恰是**现场已经过去**才被发现的故障；把最近若干条的
		   * 权限状态 / 构造结果 / `show` / `failed` 留在 `notify-log-v1` 里，
		   * 事后读 localStorage 就能判断是插件没发、浏览器没交给系统，还是系统没显示。
		   * 记录本身失败绝不影响通知流程。
		   * @param {object} entry 一条诊断（stage 为阶段，其余字段随阶段变化）。
		   * @returns {void}
		   */
		  const record = (entry) => {
		    try {
		      const log = store.read(keys.notifyLog, [])
		      const list = Array.isArray(log) ? log : []
		      list.push({ at: new Date().toISOString(), ...entry })
		      while (list.length > NOTIFY_LOG_LIMIT) list.shift()
		      store.write(keys.notifyLog, list)
		    } catch (error) {
		      console.warn(`[${pluginId}] 写入通知诊断日志失败`, error)
		    }
		  }

		  /**
		   * 弹一条系统通知，并把它登记为「之后可以撤回」。
		   *
		   * @param {object} notification 引擎产出的通知描述。
		   * @param {string} [notification.pendingKey] 「需要你回应」对应的待交互 key；其他类别为空。
		   * @param {boolean} [notification.dismissible] 传 `false` 表示只弹不登记（测试通知用，
		   *   否则窗口正看着当前会话时会被下一次观察立刻当成「已读」撤掉）。
		   * @returns {void}
		   */
		  const show = (notification) => {
		    const config = getConfig()
		    /** 可读的事件身份：`<插件>:<会话>#<事件键>`。只进诊断日志，不直接当 tag。 */
		    const tagKey = `${pluginId}:${notification.sessionId}#${notification.dedupeKey}`
		    /**
		     * 真正交给系统显示的标题：默认带彩色圆点（🟢 完成 / 🟡 等你回应 / 🔴 失败）。
		     *
		     * Windows 的 toast **没有可定制的图标**——图标固定是应用图标，HTML5
		     * `Notification` 的 `icon` / `badge` 在 Windows 上都不落地，所以颜色只能进文本。
		     * 圆点配色与状态栏 chip、任务栏状态点同源。
		     */
		    const marker = config.colorMarkers === false ? '' : String(notification.marker ?? '')
		    const shownTitle = marker === '' ? notification.title : `${marker} ${notification.title}`
		    /** 诊断日志的公共字段。 */
		    const base = {
		      sessionId: notification.sessionId,
		      category: notification.category,
		      title: shownTitle,
		      key: tagKey,
		      permission: typeof Notification === 'undefined' ? 'unsupported' : String(Notification.permission),
		    }
		    if (typeof Notification === 'undefined') {
		      record({ ...base, stage: 'unsupported' })
		      return
		    }
		    if (Notification.permission !== 'granted') {
		      record({ ...base, stage: 'permission' })
		      console.warn(`[${pluginId}] 通知权限为 ${String(Notification.permission)}，跳过：${shownTitle}`)
		      return
		    }
		    if (!claimEvent(notification.dedupeKey)) {
		      // 别的标签页已经抢先弹了同一条事件；不是故障，但记下来免得被误当成「没通知」。
		      record({ ...base, stage: 'deduped' })
		      return
		    }

		    // 通知已经弹出，用户很可能一两秒内点它：提前把宿主半的窗口前置器烧热。
		    if (!warmedUp) {
		      warmedUp = true
		      onFirstShow()
		    }

		    // 每条事件一个**唯一**、且足够短的 tag，避开平台侧「同 tag 替换」分支。
		    //
		    // 可读身份在 `tagKey` 里（诊断日志要用），但**不能直接当 tag 用**：2026-10-26 实测
		    // 63 个字符的 tag 会让整条通知在 Chromium 内部被静默丢弃，Windows 侧连提交记录
		    // 都没有（详见 {@link shortToastTag} 的对照表）。这里把它压成 15 个字符的哈希。
		    const tag = shortToastTag(tagKey)
		    /** 交给系统的通知选项；「需要你回应」再补两笔（常驻 + 自带按钮），见下方的 if。 */
		    const toastOptions = {
		      body: notification.body,
		      tag,
		      // 刻意不传 renotify：它只在「同 tag 替换」时才有意义，而现在根本没有替换。
		      // 同一个现场里 renotify=true 与通知丢失同时出现，少一个变量少一次踩坑。
		      // silent=true 表示不出声。
		      silent: config.sound !== true,
		    }
		    if (notification.category === 'answer') {
		      // 「需要你回应」要**常驻屏幕**，并且自带一颗语义明确的「打开对话」按钮。
		      //
		      // 为什么常驻：问答通知的价值就在于「人不在屏幕前也能看到」；非常驻的 toast 只在
		      // 屏幕上停几秒就沉进通知中心，回来的人什么都看不见（2026-11-18 实测反馈：
		      // 去掉 requireInteraction 的当天，用户以为「不弹通知了」）。
		      //
		      // 为什么必须给按钮：Windows 的硬规则——想在屏幕上停留的 toast 必须至少带一颗
		      // 动作按钮。不给的话平台会自动补一颗「关闭」（whatwg/notifications#236），而那颗
		      // 自动按钮点下去同样以 `click` 回到页面（electron#27088）——名字叫「关闭」、
		      // 行为却是「跳回会话还把窗口提到前台」，语义完全拧着（2026-11-17 用户实测）。
		      //
		      // 所以按钮由我们自己给：`打开对话`。形状必须是 Web Notifications API 的
		      // `{ action, title }`（`action` 是激活回传的 ID，`title` 是按钮文字）——别写成
		      // Electron 主进程的 `{ type, text }`，那个形状在这里构造即抛 TypeError，会让
		      // 整条问答通知消失（2026-11-18 实测）。点按钮和点正文在 Electron 里走的是
		      // 同一个 `click`（见下方 onClick），两种点法都 = 跳回会话，语义一致；右上角
		      // 原生「×」仍然只是关掉。万一运行时忽略 `actions`，最坏也只是回到
		      // 「常驻 + 平台自动补关闭按钮」的旧行为，不会更糟；构造层面抛错则由下面的
		      // 降级重试兜住。
		      toastOptions.requireInteraction = true
		      toastOptions.actions = [{ action: OPEN_SESSION_ACTION_ID, title: OPEN_SESSION_ACTION_TEXT }]
		    }
		    let toast
		    try {
		      toast = new Notification(shownTitle, toastOptions)
		    } catch (error) {
		      // 不带按钮的构造失败：没有任何退路，按真正的构造失败记录。
		      if (toastOptions.actions === undefined) {
		        record({ ...base, tag, stage: 'construct-failed', detail: String(error) })
		        console.warn(`[${pluginId}] 创建通知失败`, error)
		        return
		      }
		      // 带按钮的构造失败：**先降级重试**。按钮是锦上添花，常驻横幅才是这则通知的本体，
		      // 绝不能因为一颗按钮（或某个运行时对 `actions` 的挑剔解构）让整条「需要你回应」
		      // 消失——2026-11-18 的教训正是如此，四十多分钟里所有 answer 通知都停在
		      // `construct-failed`。降级 = 去掉 `actions` 再构造一次，`requireInteraction`
		      // 保留；最坏回到「平台自动补关闭按钮」的旧行为。
		      record({ ...base, tag, stage: 'construct-failed-actions', detail: String(error) })
		      try {
		        const { actions: droppedActions, ...withoutActions } = toastOptions
		        toast = new Notification(shownTitle, withoutActions)
		      } catch (retryError) {
		        record({ ...base, tag, stage: 'construct-failed', detail: String(retryError) })
		        console.warn(`[${pluginId}] 创建通知失败（含降级重试）`, retryError)
		        return
		      }
		    }

		    // 登记这条通知：用户打开会话 / 回应待交互时要靠这里的引用把它从系统里撤掉。
		    // 测试通知不登记（`dismissible: false`），否则「正在看当前会话」的下一次观察会把它
		    // 当成已读立刻撤掉，人工验证通路时反而看不到弹窗。
		    if (notification.dismissible !== false) rememberLive(tag, toast, notification)

		    // 结果诊断：`shown` 表示浏览器确认已显示；`failed` 表示浏览器/系统明确拒绝；
		    // `no-event` 表示 2.5 秒内什么事件都没来——**只是「未确认」**。要确认「到底到没到
		    // 系统」，最终还得看 Windows 的
		    // `Microsoft-Windows-PushNotification-Platform/Operational` 有没有 2416/3052。
		    //
		    // 事件名必须两套都挂：Electron 的通知对象派发 `show` / `failed`，HTML5
		    // `Notification` 派发的是 `show` / `error`。2026-10-26 之前这里只挂了 `onerror`
		    // （HTML5 的名字），在 Electron 里**永远不会触发**，于是任何真实失败都被记成
		    // `no-event`——诊断在这里断掉，正是「收不到通知」查不出来的直接原因。
		    let settled = false
		    const settle = (stage, detail) => {
		      if (settled) return
		      settled = true
		      // 系统明确拒绝 = 这条通知根本不在屏幕上，留着引用也撤不掉任何东西。
		      if (stage === 'failed') forgetLive(tag)
		      record({ ...base, tag, stage, detail })
		    }
		    const onShown = () => settle('shown')
		    const onFailed = (event) => {
		      settle('failed', event?.error?.message ?? event?.message ?? 'unknown')
		      console.warn(`[${pluginId}] 通知显示失败：${shownTitle}`)
		    }
		    /**
		     * 订阅一个事件。
		     *
		     * 同时兼容 EventTarget 与只暴露属性回调的实现；不支持订阅时静默跳过，
		     * 仍然有下面的 2.5 秒兜底，所以绝不让订阅本身把通知拖垮。
		     * @param {string} type 事件名。
		     * @param {(event?: object) => void} handler 处理函数。
		     */
		    const subscribe = (type, handler) => {
		      try {
		        if (typeof toast.addEventListener === 'function') toast.addEventListener(type, handler)
		      } catch {
		        /* 订阅失败不影响兜底超时 */
		      }
		    }
		    try {
		      // 属性回调与事件订阅同时挂：`settle` 只认第一次，重复派发没有副作用。
		      toast.onshow = onShown
		      toast.onerror = onFailed
		      subscribe('show', onShown)
		      subscribe('failed', onFailed)
		      subscribe('error', onFailed)
		      if (typeof setTimeout === 'function') {
		        setTimeout(() => settle('no-event'), NOTIFY_SHOW_TIMEOUT_MS)
		      }
		    } catch (error) {
		      record({ ...base, tag, stage: 'hook-failed', detail: String(error) })
		    }

		    /** 点击处理只认第一次：属性回调与事件订阅可能同时命中。 */
		    let clicked = false
		    const onClick = () => {
		      if (clicked) return
		      clicked = true
		      // 用户点了它：这条通知已经完成使命，不需要再登记为「可以撤回」。
		      forgetLive(tag)
		      try {
		        toast.close()
		      } catch {
		        /* 关闭失败无所谓，下面照常跳转 */
		      }
		      // 窗口已经在前台时不需要再前置（也就不会触碰窗口状态）；后台/最小化时才请求。
		      openSession(notification.sessionId, { raise: !isFocused() })
		    }
		    /** 用户自己关掉（或系统替用户关掉）时，登记项也要跟着消失。 */
		    const onClosed = () => forgetLive(tag)
		    toast.onclick = onClick
		    subscribe('click', onClick)
		    toast.onclose = onClosed
		    subscribe('close', onClosed)
		  }

		  return {
		    show,
		    /**
		     * 撤掉某个会话仍然挂在系统里的全部通知。
		     *
		     * 触发时机：用户点了通知 / 状态栏 chip / 在侧栏切到这个会话（`openSession`），
		     * 或者窗口在前台、正在看这个会话（每次观察）。Windows 上会把 toast 从屏幕上
		     * 和操作中心里一起删除。
		     * @param {string} sessionId 会话 id。
		     * @returns {number} 实际撤掉的条数。
		     */
		    dismissSession: (sessionId) => {
		      if (typeof sessionId !== 'string' || sessionId === '') return 0
		      let closed = 0
		      // 复制一份键：`closeLive` 会在遍历中删除当前项。
		      for (const tag of [...liveToasts.keys()]) {
		        if (liveToasts.get(tag)?.sessionId !== sessionId) continue
		        if (closeLive(tag)) closed += 1
		      }
		      return closed
		    },
		    /**
		     * 撤掉已经过期的「需要你回应」通知。
		     *
		     * 判定只看事实：登记时捕获的 `pendingKey` 与「这个会话现在的待交互 key」不一致
		     * （key 消失 = 用户已经回答 / 批准；换成新 key = 旧问题已经过去），那条催办就过期了。
		     * `currentPendingKeyOf` 返回 `undefined` 表示「此刻判断不了」，按保留处理——宁可多留
		     * 一会儿，也不要把还在等你回应的通知撤掉。测试通知没有 `pendingKey`，永不在此被撤。
		     * @param {(sessionId: string) => (string|null|undefined)} currentPendingKeyOf 读取会话当前待交互 key。
		     * @returns {number} 实际撤掉的条数。
		     */
		    dismissStaleAnswers: (currentPendingKeyOf) => {
		      if (typeof currentPendingKeyOf !== 'function') return 0
		      let closed = 0
		      for (const tag of [...liveToasts.keys()]) {
		        const entry = liveToasts.get(tag)
		        if (entry === undefined || entry.pendingKey === null) continue
		        let current
		        try {
		          current = currentPendingKeyOf(entry.sessionId)
		        } catch {
		          continue
		        }
		        if (current === undefined || current === entry.pendingKey) continue
		        if (closeLive(tag)) closed += 1
		      }
		      return closed
		    },
		    /**
		     * 仍然登记在案、还能被撤回的通知（排障用）。
		     * @returns {Array<{ sessionId: string, category: string, dedupeKey: string, pendingKey: string|null }>}
		     *   当前活着的通知（不含内部 `toast` 引用）。
		     */
		    getLive: () => [...liveToasts.values()].map(({ sessionId, category, dedupeKey, pendingKey }) => ({
		      sessionId,
		      category,
		      dedupeKey,
		      pendingKey,
		    })),
		    /**
		     * 最近若干条通知的落地结果（排障用）。
		     *
		     * `stage` 取值：`shown`（浏览器确认已显示）/ `failed`（浏览器或系统明确拒绝，
		     * Electron 派发 `failed`、HTML5 叫 `error`，两个事件名都挂）/ `no-event`（2.5 秒内
		     * 什么回执都没来，**只是未确认，可能已显示**）/ `permission`（权限不是 granted，
		     * 根本没发）/ `deduped`（别的标签页已弹）/ `construct-failed`（构造函数抛错）/
		     * `construct-failed-actions`（带按钮的构造抛错，去掉 `actions` 降级重试成功；按钮
		     * 没了但通知弹出来了）/ `hook-failed`（挂回调时抛错）/ `unsupported`（环境没有
		     * Notification）。
		     *
		     * 每条带 `key`（可读身份 `<插件>:<会话>#<事件键>`）与 `tag`（真正交给系统的短哈希）——
		     * **tag 超长会导致通知被 Chromium 静默丢弃**，所以两者分开记。
		     * @returns {Array<object>} 诊断日志（时间正序，最多 {@link NOTIFY_LOG_LIMIT} 条）。
		     */
		    getLog: () => {
		      const log = store.read(keys.notifyLog, [])
		      return Array.isArray(log) ? log : []
		    },
		    /**
		     * 清空通知诊断日志（排障用）。
		     * @returns {Array<object>} 空数组。
		     */
		    clearLog: () => {
		      store.write(keys.notifyLog, [])
		      return []
		    },
		  }
		}
		//#endregion

		//#region src/hub-host.js —— 宿主半路由（前置窗口 / 任务栏状态 / 在线探活）
		/**
		 * dsh-session-status-hub —— 客户端半通往宿主半的三条路（窗口前置 / 任务栏状态 / 在线探活）
		 *
		 * 渲染进程做不到「把窗口提到前台」和「在任务栏图标上画点」，这两件事只能请求宿主半
		 * （见 lib/raise-window.js 的说明）。这一层把三条请求收敛到一处，并统一成两种姿态：
		 *
		 *   - **永远是「发了不管」**：路由不存在、宿主半没加载、请求失败都只记日志，绝不抛错，
		 *     也绝不影响界面本身——跳转是应用内的事，前置窗口只是锦上添花。
		 *   - **状态只在本层维护**：任务栏状态的去重（`lastTaskbarState`）与宿主半在线状态机
		 *     （`unknown` / `checking` / `present` / `absent`）都是本层的私有状态，调用方只读。
		 *
		 * ## 为什么探活结论不能靠「有没有投影值」
		 *
		 * 新装的插件在任何会话产生回合结局之前本来就没有投影值，把「没有值」当成「宿主半没加载」
		 * 会误报；反过来，宿主半与客户端半**版本错位**是真实存在的运行状态（宿主半随 DSH 启动
		 * 加载，客户端半每次刷新页面都重新取）。因此这里只认 `/ping` 的应答：`host` 字段对得上
		 * 就是在；返回路由家族的 404 JSON 说明「路由在、宿主半是旧构建」，同样算在线。
		 *
		 * @module dsh-session-status-hub/hub-host
		 */

		/** 探活失败后的重试间隔：不管上次结论如何，5 分钟内只问一次。 */
		const HOST_HALF_RECHECK_MS = 5 * 60 * 1000
		/**
		 * 创建宿主半桥接器。
		 *
		 * @param {object} options 依赖注入。
		 * @param {string} options.pluginId 插件 id（即路由前缀与日志标签）。
		 * @param {string} options.version 客户端半版本（用于版本错位提示）。
		 * @param {() => object} options.getConfig 读取当前配置（`raiseWindow` 控制是否请求窗口前置）。
		 * @param {() => boolean} options.isDesktopShell 当前页面是否是桌面端外壳（只有它有任务栏按钮）。
		 * @param {() => boolean} options.isDisposed 插件是否已卸载。
		 * @param {typeof fetch} [options.fetchImpl] 请求实现（测试注入）。
		 * @param {() => number} [options.now] 当前时间（测试注入）。
		 * @returns {{
		 *   callHostRoute: (action: 'raise'|'warmup') => void,
		 *   pushTaskbar: (state: 'red'|'yellow'|'green'|'none', force?: boolean) => void,
		 *   checkHostHalf: (force?: boolean) => void,
		 *   hostHalfState: () => 'unknown'|'checking'|'present'|'absent',
		 *   resetHostHalfCheck: () => void,
		 *   fetchRunningJobs: () => Promise<object|null>,
		 *   jobsRouteState: () => 'unknown'|'supported'|'unsupported',
		 * }} 桥接器。
		 */
		function createHostBridge({
		  pluginId,
		  version,
		  getConfig,
		  isDesktopShell,
		  isDisposed,
		  fetchImpl = typeof fetch === 'function' ? fetch : undefined,
		  now = () => Date.now(),
		}) {
		  /** 最近一次发给宿主半的任务栏状态，避免重复请求。 */
		  let lastTaskbarState = null
		  /** 宿主半在线状态：unknown（还没问过）/ checking / present / absent。 */
		  let hostHalfState = 'unknown'
		  let hostHalfCheckedAt = 0
		  /**
		   * `/jobs` 路由的能力标记：null = 还没确认过 / true = 宿主半支持 / false = 旧构建不支持。
		   *
		   * 与探活同理，「确认不支持」只认 `unknown-action` 应答——路由家族在应答、只是没有
		   * 这个动作。网络失败、形状不对都只算「这次没拿到」，不锁死。
		   */
		  let jobsRouteSupported = null

		  /**
		   * 拼出请求头：内部路由要求带签名头（见 hub-identity 的 {@link ROUTE_HEADER}）。
		   * @param {Record<string, string>} [extra] 额外头（会覆盖同名项）。
		   * @returns {Record<string, string>} 合并后的头。
		   */
		  const signedHeaders = (extra) => ({ [ROUTE_HEADER]: ROUTE_HEADER_VALUE, ...extra })

		  /**
		   * 发一个「不需要看响应」的 POST（文档相对路径：桌面端由 shell 同源转发，Web 端落在
		   * 部署前缀下）。
		   * @param {string} path 相对路径，例如 `dsh-session-status-hub/raise`。
		   * @param {RequestInit} [init] 额外请求参数。
		   * @returns {void}
		   */
		  const post = (path, init) => {
		    try {
		      if (typeof fetchImpl !== 'function') return
		      Promise.resolve(fetchImpl(path, {
		        method: 'POST',
		        keepalive: true,
		        ...init,
		        headers: signedHeaders(init?.headers),
		      })).catch(() => {})
		    } catch (error) {
		      console.debug(`[${pluginId}] 请求宿主半 ${path} 失败`, error)
		    }
		  }

		  return {
		    /**
		     * 请求宿主半执行一个动作。
		     *
		     * `warmup` 永远可发（它只是提前把 C# 编译时间付掉）；`raise` 受 `raiseWindow` 关掉。
		     * @param {'raise'|'warmup'} action 动作名。
		     * @returns {void}
		     */
		    callHostRoute(action) {
		      if (action === 'raise' && getConfig().raiseWindow !== true) return
		      post(`${pluginId}/${action}`)
		    },

		    /**
		     * 把聚合状态发给宿主半，由它标记任务栏图标。
		     *
		     * 只在桌面外壳里发：普通浏览器页面没有任务栏按钮，多个标签页也不会互相抢状态。
		     * @param {'red'|'yellow'|'green'|'none'} state 任务栏状态。
		     * @param {boolean} [force] 忽略去重（卸载 / 测试）。
		     * @returns {void}
		     */
		    pushTaskbar(state, force = false) {
		      if (!isDesktopShell()) return
		      if (isDisposed() && force !== true) return
		      if (!force && state === lastTaskbarState) return
		      lastTaskbarState = state
		      post(`${pluginId}/taskbar`, {
		        headers: { 'content-type': 'application/json' },
		        body: JSON.stringify({ state }),
		      })
		    },

		    /**
		     * 问一次宿主半「你在不在」。
		     *
		     * 只有拿到 `host === pluginId` 才算在线——**不能用「有没有投影值」来判断**：
		     * 新装的插件在任何会话产生回合结局之前本来就没有值，那会误报成「宿主半没加载」。
		     *
		     * 还要容忍版本错位：宿主半是插件包的一部分，但它只在 DSH 启动/重载插件时加载，
		     * 而客户端半每次刷新页面都会重新取。当前者比后者旧时，`/ping` 会返回路由家族的
		     * 404（`{"error":"unknown-action"}`）——这同样证明「路由在、宿主半在」，不能报错。
		     * 判定为不在时每 {@link HOST_HALF_RECHECK_MS} 重试一次。
		     * @param {boolean} [force] 忽略退避（诊断入口用）。
		     * @returns {void}
		     */
		    checkHostHalf(force = false) {
		      if (isDisposed() || typeof fetchImpl !== 'function') return
		      const at = now()
		      if (!force) {
		        if (hostHalfState === 'checking' || hostHalfState === 'present') return
		        // 已经问过就不再刷屏：不管上次结论如何，5 分钟内只问一次。
		        if (hostHalfCheckedAt !== 0 && at - hostHalfCheckedAt < HOST_HALF_RECHECK_MS) return
		      }
		      hostHalfState = 'checking'
		      hostHalfCheckedAt = at
		      // 请求本身可能同步抛错（例如注入的 fetch 在离线环境下直接炸），
		      // 那种情况既不是「在线」也不是「确认不在」——按「无法确认」处理，措辞与网络失败一致。
		      let pending
		      try {
		        pending = Promise.resolve(fetchImpl(`${pluginId}/ping`, {
		          method: 'POST',
		          keepalive: true,
		          headers: signedHeaders(),
		        }))
		      } catch (error) {
		        hostHalfState = 'unknown'
		        console.warn(`[${pluginId}] 宿主半探活请求失败，无法确认其状态：${String(error)}`)
		        return
		      }
		      pending
		        .then(async (response) => {
		          let body = null
		          try {
		            body = await response?.json?.()
		          } catch {
		            body = null
		          }
		          if (isDisposed()) return
		          if (body?.host === pluginId) {
		            hostHalfState = 'present'
		            const hostVersion = typeof body.version === 'string' ? body.version : '未知'
		            const skew = hostVersion !== version
		              ? `（版本不一致：宿主半 v${hostVersion} / 客户端半 v${version}，重启 DSH 可对齐）`
		              : ''
		            console.info(
		              `[${pluginId}] 客户端半 v${version} ↔ 宿主半 v${hostVersion} 在线`
		              + `（投影键 ${body.projectionKey}）${skew}。`,
		            )
		            return
		          }
		          if (body !== null && typeof body === 'object' && body.error === 'forbidden') {
		            // 宿主半在，只是拒了这次请求（缺签名头）。旧客户端半会遇到这种情况。
		            hostHalfState = 'present'
		            console.warn(
		              `[${pluginId}] 宿主半拒绝了本次请求（缺签名头）：客户端半像是旧构建；`
		              + '刷新页面即可对齐，功能不受影响',
		            )
		            return
		          }
		          if (body !== null && typeof body === 'object' && 'error' in body) {
		            // 路由家族在应答，只是不认识 ping：宿主半是旧构建。投影与点击跳转都不受影响。
		            hostHalfState = 'present'
		            console.info(
		              `[${pluginId}] 客户端半 v${version}：宿主半在线但为旧构建（无 ping 动作）；`
		              + '功能不受影响，重启 DSH 可对齐版本',
		            )
		            return
		          }
		          hostHalfState = 'absent'
		          console.warn(
		            `[${pluginId}] 宿主半的路由不存在，本插件可能只挂上了客户端半：`
		            + '失败/完成将退化为「一轮结束即完成」',
		          )
		        })
		        .catch((error) => {
		          if (isDisposed()) return
		          // 网络层失败：说明无法确认，而不是确认不在。措辞必须如实。
		          hostHalfState = 'unknown'
		          console.warn(`[${pluginId}] 宿主半探活请求失败，无法确认其状态：${String(error)}`)
		        })
		    },

		    /** @returns {'unknown'|'checking'|'present'|'absent'} 宿主半在线状态。 */
		    hostHalfState: () => hostHalfState,

		    /** 清掉探活退避（诊断入口的「主动问一次」用）。 */
		    resetHostHalfCheck() {
		      hostHalfCheckedAt = 0
		    },

		    /**
		     * 拉一次「哪些会话还有运行中的后台任务」（宿主半 `/jobs` 路由的聚合快照）。
		     *
		     * ## 为什么走路由而不走 `ctx.jobs`（客户端服务）
		     *
		     * 客户端的 `ctx.jobs.watchRows(sessionId)` 每个会话开一条 roster 流，宿主侧每条流
		     * 都订一份全局任务事件、每次提交后重读一次列表——为「状态栏的一枚青点」给每个
		     * 会话都开流，代价与收益不成比例。宿主半的路由单次聚合「全部在挂会话 × 运行中
		     * 任务」，客户端低频轮询即可。
		     *
		     * ## 降级语义（三层，调用方据此决定是否信任结果）
		     *
		     *   - `unknown-action` 应答 → 宿主半是旧构建，没有 `/jobs` 动作：**锁定**不再请求，
		     *     返回 null，`jobsRouteState()` 变为 `unsupported`（「后台任务」状态随后静默消失，
		     *     与 README「格式依赖上游」一类的边界同款措辞）；
		     *   - 网络失败 / 形状不对 → 只算「这次没拿到」，返回 null，下一轮照常再试；
		     *   - 正常应答 → `{ [sessionId]: { count, label } }`（count = 运行中任务数，
		     *     label = 首个任务的一行标签；没有任务的会话不占键）。
		     *
		     * @returns {Promise<object|null>} 会话 → 任务元数据；拿不到时 null。
		     */
		    fetchRunningJobs() {
		      if (jobsRouteSupported === false) return Promise.resolve(null)
		      if (typeof fetchImpl !== 'function') return Promise.resolve(null)
		      let pending
		      try {
		        pending = Promise.resolve(fetchImpl(`${pluginId}/jobs`, {
		          method: 'POST',
		          keepalive: true,
		          headers: signedHeaders(),
		        }))
		      } catch (error) {
		        console.debug(`[${pluginId}] 请求后台任务快照失败：${String(error)}`)
		        return Promise.resolve(null)
		      }
		      return pending
		        .then(async (response) => {
		          if (isDisposed()) return null
		          let body = null
		          try {
		            body = await response?.json?.()
		          } catch {
		            body = null
		          }
		          if (body !== null && typeof body === 'object' && 'error' in body) {
		            if (body.error === 'unknown-action') {
		              jobsRouteSupported = false
		              console.info(
		                `[${pluginId}] 宿主半没有 /jobs 动作（旧构建），「后台任务」状态停用；`
		                + '重启 DSH 对齐版本后自动恢复',
		              )
		            }
		            return null
		          }
		          if (body === null || typeof body !== 'object' || body.ok !== true || !Array.isArray(body.sessions)) {
		            // 不是合法的 /jobs 应答：按「这次没拿到」处理，不锁死、不清空。
		            return null
		          }
		          jobsRouteSupported = true
		          const out = {}
		          for (const entry of body.sessions) {
		            if (entry === null || typeof entry !== 'object') continue
		            const sessionId = entry.sessionId
		            if (typeof sessionId !== 'string' || sessionId === '') continue
		            const count = typeof entry.count === 'number' && Number.isInteger(entry.count) && entry.count > 0
		              ? entry.count
		              : null
		            if (count !== null) {
		              // 直接携带聚合字段（count）的精简形状：label 可选。
		              const label = typeof entry.label === 'string' && entry.label.trim() !== '' ? entry.label : null
		              out[sessionId] = { count, label }
		              continue
		            }
		            const jobs = Array.isArray(entry.jobs)
		              ? entry.jobs.filter((job) => job !== null && typeof job === 'object')
		              : []
		            if (jobs.length === 0) continue
		            const firstLabel = typeof jobs[0].label === 'string' && jobs[0].label !== ''
		              ? jobs[0].label
		              : null
		            out[sessionId] = { count: jobs.length, label: firstLabel }
		          }
		          return out
		        })
		        .catch(() => null)
		    },

		    /**
		     * `/jobs` 路由的能力状态（诊断用）。
		     * @returns {'unknown'|'supported'|'unsupported'} unknown = 还没确认 / supported = 已应答过 / unsupported = 旧构建已锁定。
		     */
		    jobsRouteState: () => (jobsRouteSupported === false ? 'unsupported' : jobsRouteSupported === true ? 'supported' : 'unknown'),
		  }
		}
		//#endregion

		//#region src/hub-chrome.js —— Windows 顶栏自适应占位（只读测量 + 区间计算）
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
		function computeTitlebarPlacement(options) {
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
		function measureTitlebarChrome(doc, rail) {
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
		//#endregion

		//#region src/hub-ui.js —— React 状态栏与行悬停提示组件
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
		//#endregion

		//#region src/hub-slots.js —— 插槽注册
		/**
		 * dsh-session-status-hub —— 客户端半的插槽注册（状态栏 / 顶栏变体 / 行悬停提示）
		 *
		 * 三处注册，位置与取舍见 README 第 2 节：
		 *
		 * | 插槽 | 变体 | 位置 | 何时可见 |
		 * |---|---|---|---|
		 * | `conversation.header.leading` | `header` | 会话标题之前、工作区内容之上 | 非 Windows 顶栏环境 |
		 * | `shell.overlay` | `chrome` | 软件顶端标题栏，原生菜单与顶栏其他插件按钮之后（运行时只读测量自动让位） | 桌面端（`data-windows-titlebar`） |
		 * | `sidebar.session.row.hover` | — | 会话行悬停卡片内容位 | 该行最后一轮失败/中断且未确认 |
		 * | `plugins.bundle.config` | — | 插件管理 → 本插件详情页的设置区块 | 打开本插件的详情页时 |
		 *
		 * 两个状态栏变体都注册，由 CSS 按 `html[data-windows-titlebar]` 二选一显示：这样不用去
		 * 猜宿主此刻是什么外壳，也不需要监听外壳类型变化。
		 *
		 * 注册全部是「尽力而为」：拿不到 React、拿不到 slots 或 locale 服务、注册抛错，都只记日志。
		 * 通知与任务栏走的是另一条通路，不依赖渲染。
		 *
		 * @module dsh-session-status-hub/hub-slots
		 */

		/**
		 * 注册全部插槽。
		 *
		 * @param {object} options 依赖注入。
		 * @param {object} options.ctx 客户端 Cordis 上下文（需要 `ctx.inject` / `ctx.logger`）。
		 * @param {string} options.pluginId 插件 id（locale 命名空间与日志标签）。
		 * @param {{
		 *   openSession: (sessionId: string, options?: { raise?: boolean }) => void,
		 *   ackError: (sessionId: string, seq: number|null) => void,
		 *   acks: object,
		 *   localUnread: object,
		 *   drafts: object,
		 *   jobs?: object,
		 *   history?: object,
		 *   goBack?: () => boolean,
		 *   goForward?: () => boolean,
		 *   settings?: object,
		 *   setShowRecentSessions?: (visible: boolean) => void,
		 *   setRecentSessionsLimit?: (limit: number) => void,
		 * }} options.deps 组件要用的动作与状态仓库。
		 * @returns {void}
		 */
		function registerHubSlots({ ctx, pluginId, deps }) {
		  try {
		    if (typeof ctx?.inject !== 'function') return
		    ctx.inject(['slots', 'locale'], (scoped) => {
		      try {
		        // 可见文案走 Client locale 服务（字典本身来自 hub-strings 的单一来源）；
		        // 没有该服务时组件内部用同一份中文回落。
		        try {
		          scoped.effect(
		            () => scoped.locale.register(pluginId, HUB_STRINGS),
		            `${pluginId}: locale`,
		          )
		        } catch (error) {
		          console.warn(`[${pluginId}] 注册状态栏文案失败`, error)
		        }

		        const React = typeof require === 'function' ? require('react') : null
		        if (React === null || typeof React.createElement !== 'function') {
		          console.warn(`[${pluginId}] 拿不到 React，状态栏不渲染（通知与任务栏不受影响）`)
		          return
		        }

		        // 状态栏组件的依赖**整份透传**，不再逐项挑字段。
		        //
		        // 曾经这里是白名单（`{ openSession, ackError, acks, unread, drafts, history, … }`），
		        // 好处是契约一眼可见，坏处是**新增一个依赖忘了登记就会静默退化**：0.5.x 给组件加了
		        // `deps.jobs`（后台任务青点），白名单没跟上，组件拿到的 `jobs` 恒为 undefined，
		        // 于是宿主半聚合、客户端轮询、解析全都正常，界面上却永远不出现青点——而且不报错。
		        // 组件的每个依赖本身都有缺省回落（见 hub-ui 的 EMPTY_*_STORE），所以漏传不会崩，
		        // 只会安静地少一块功能，正是最难查的那种。
		        // 透传之后，新增依赖只需要在 client-main 里接一次，不存在第二处登记点。
		        //
		        // 唯一的改名仍要留着：组件读的是 `deps.unread`（状态栏内部的短名），而
		        // client-main 注入的是 `localUnread`（与 hub-stores 里的仓库同名，语义更准）。
		        const railDeps = { ...deps, unread: deps.localUnread }
		        const RailHeader = createSessionHubRail(React, railDeps, 'header')
		        const RailChrome = createSessionHubRail(React, railDeps, 'chrome')
		        scoped.slots.inject('conversation.header.leading', () => scoped.slots.register({
		          name: 'conversation.header.leading',
		          locale: pluginId,
		        }, RailHeader))
		        // Windows 顶栏：菜单后、窗口控件前的 frame-wide 浮动层；Web 端由 CSS 隐藏。
		        scoped.slots.inject('shell.overlay', () => scoped.slots.register({
		          name: 'shell.overlay',
		          id: 'session-hub-chrome',
		          order: 5,
		          locale: pluginId,
		        }, RailChrome))
		        // 会话行悬停卡片：补一行「本轮失败/中断」，解释官方行首那个绿色「已完成」点
		        // 为什么会出现在失败会话上（官方行状态机没有失败态，插件改不了行首点）。
		        const RowHint = createSessionHubRowHint(React, { acks: deps.acks })
		        scoped.slots.inject('sidebar.session.row.hover', () => scoped.slots.register({
		          name: 'sidebar.session.row.hover',
		          id: 'session-hub-failure',
		          order: 10,
		          locale: pluginId,
		        }, RowHint))
		        ctx.logger?.info?.(
		          `[${pluginId}] 状态栏已注册到 conversation.header.leading + shell.overlay + sidebar.session.row.hover`,
		        )

		        // 插件详情页里的设置区块：keyed 插槽，key = 包名（与插件 id 同一个字符串）。
		        // 拿不到它时只记日志——设置入口消失是小事，绝不能让状态栏跟着挂掉。
		        const SettingsPanel = createHubSettingsPanel(React, {
		          settings: deps.settings,
		          setShowRecentSessions: deps.setShowRecentSessions,
		          setRecentSessionsLimit: deps.setRecentSessionsLimit,
		        })
		        scoped.slots.inject('plugins.bundle.config', () => {
		          try {
		            return scoped.slots.register({
		              name: 'plugins.bundle.config',
		              key: pluginId,
		              locale: pluginId,
		            }, SettingsPanel)
		          } catch (error) {
		            console.warn(`[${pluginId}] 插件详情页设置区块注册失败（已忽略）`, error)
		            return () => {}
		          }
		        })
		        ctx.logger?.info?.(`[${pluginId}] 插件详情页设置区块已注册到 plugins.bundle.config`)
		      } catch (error) {
		        console.warn(`[${pluginId}] 注册状态栏失败`, error)
		      }
		    })
		  } catch (error) {
		    console.warn(`[${pluginId}] 注入 slots 服务失败`, error)
		  }
		}
		//#endregion

		//#region src/client-main.js —— 接线：服务 → 模型 → 通知 / 状态栏 / 任务栏
		/**
		 * dsh-session-status-hub —— 客户端半的接线层（浏览器 bundle 的 factory 体）
		 *
		 * 这一层只做「编排」，不实现细节：
		 *
		 *   DSH 服务（sessions / uiSession）
		 *        │  订阅 + 30ms 合并窗口
		 *        ▼
		 *   tick()  ──▶ planNotifications（notify-core）──▶ 通知 + 回合完成边沿
		 *        │                                        └─▶ hub-stores 记「后台完成」
		 *        ├──▶ deriveHubRows（hub-model）──────▶ 状态栏行 ──▶ hub-host 上报任务栏
		 *        ├──▶ 草稿扫描（hub-drafts）──────────▶ 「未开始」灰点
		 *        └──▶ 诊断快照（__DSH_SESSION_HUB__）
		 *
		 * 具体实现分别住在：
		 *
		 * | 关注点 | 文件 |
		 * |---|---|
		 * | 插件 id / 存储键 | hub-identity.js |
		 * | 界面文案 | hub-strings.js |
		 * | localStorage 读写 | hub-json-store.js |
		 * | 配置 / 水位 / 确认表 / 待查看记账 | hub-stores.js |
		 * | 通知落地（tag、去重、落地日志） | hub-notify.js |
		 * | 宿主半路由（前置窗口 / 任务栏 / 探活） | hub-host.js |
		 * | 状态栏 / 行悬停 / 详情页设置组件 | hub-ui.js |
		 * | 插槽注册 | hub-slots.js |
		 * | 状态与优先级模型 | hub-model.js |
		 * | 会话导航（前进 / 后退）历史 | hub-history.js |
		 * | 未发送草稿的读取 | hub-drafts.js |
		 * | 通知边沿引擎 | notify-core.js |
		 * | 侧栏滚动 | hub-scroll.js |
		 *
		 * 它不 retain 任何会话——因此不会激活别人的历史，也不会在侧栏里留下痕迹。
		 * 任何异常都只记日志：状态栏与通知绝不能影响 DSH 本身。
		 *
		 * @module dsh-session-status-hub/client
		 */

		/**
		 * 硬依赖：会话列表与统一会话状态。
		 *
		 * `uiSession.sessionStatus` 必须单独声明：DSH 0.2.2-rc.2 起，`sessionStatus` 从
		 * `uiSession` 服务的普通成员拆成了独立的 `uiSession.sessionStatus` 服务，Cordis 对
		 * 未声明的嵌套服务属性读取会直接抛 `cannot get property "uiSession.sessionStatus"
		 * without inject`。只注入 `uiSession` 时，每次观察都会在读取状态快照那一行抛错并被
		 * `tick()` 的 catch 吞掉——状态栏组件仍能靠 slot 注入的 `useSessionStatus` 正常渲染，
		 * 但通知、任务栏状态点与水位推进全部静默停摆。
		 */
		const inject = ['sessions', 'uiSession', 'uiSession.sessionStatus']

		/** 状态变化的合并窗口（毫秒）：把一串推送折叠成一次观察。 */
		const TICK_COALESCE_MS = 30

		/** 水位 / 确认表落盘的合并窗口（毫秒）。 */
		const PERSIST_COALESCE_MS = 400

		/**
		 * 草稿扫描的兜底轮询间隔（毫秒）。
		 *
		 * 草稿写进 `localStorage` 不会触发同页面的 `storage` 事件；输入框打字时另有
		 * `input` / `compositionend` 监听做即时扫描，这个轮询只负责兜住「程序化写入、
		 * 会话切换、其他标签页写入」等没有输入事件的路径，所以 2 秒足够。
		 */
		const DRAFT_POLL_MS = 2000

		/**
		 * 后台任务快照的轮询间隔（毫秒）。
		 *
		 * 数据在宿主半的进程内注册表里（`POST /jobs` 单次聚合），没有事件推送到客户端；
		 * 5 秒是「状态栏提醒」粒度下的折中：任务开始一般紧跟回合结束（下一次 tick 就会
		 * 顺带展示），最多迟一个周期显示 / 消失，而任务栏不点灯、也不通知，滞后无伤大雅。
		 * 窗口焦点 / 可见性变化时会立即补拉一次，回到窗口的人不会看到旧状态。
		 */
		const JOBS_POLL_MS = 5000

		/** 输入事件触发的草稿扫描合并窗口（毫秒）：连续敲字只读一次存储。 */
		const DRAFT_INPUT_SCAN_MS = 200

		/**
		 * 窗口是否处于「用户就在看」的状态。
		 * @param {object} config 归一化配置。
		 * @returns {boolean} 是否聚焦。
		 */
		function isFocused(config) {
		  try {
		    if (typeof document === 'undefined') return false
		    if (config.requireVisibleForFocus && document.visibilityState !== 'visible') return false
		    return typeof document.hasFocus === 'function' ? document.hasFocus() : true
		  } catch {
		    return false
		  }
		}

		/**
		 * 把会话列表快照投影成引擎需要的最小事实。
		 *
		 * 投影值刻意保留三态：键在但值为 null（宿主半已注册、该会话还没有回合结局）
		 * 与键缺失（宿主半没加载）在引擎里含义不同，不能都压成 null。
		 * @param {object} listState 会话列表快照。
		 * @returns {{sessions: object, projections: object, hostHalfPresent: boolean}} 会话行、投影值、宿主半是否在。
		 */
		function projectListState(listState) {
		  const sessions = {}
		  const projections = {}
		  let hostHalfPresent = false
		  const byId = listState?.byId
		  if (byId === null || typeof byId !== 'object') return { sessions, projections, hostHalfPresent }

		  for (const [id, row] of Object.entries(byId)) {
		    if (row === null || typeof row !== 'object') continue
		    sessions[id] = {
		      id,
		      displayTitle: row.displayTitle,
		      title: row.title,
		      origin: row.origin,
		      blank: row.blank,
		      running: row.running,
		      updatedAt: row.updatedAt,
		    }
		    const values = listState.projectionsBySession?.[id]?.values
		    if (values !== undefined && values !== null && Object.hasOwn(values, PROJECTION_KEY)) {
		      projections[id] = values[PROJECTION_KEY]
		      hostHalfPresent = true
		    }
		  }
		  return { sessions, projections, hostHalfPresent }
		}

		/**
		 * 把统一会话状态快照（ReadonlyMap 或普通对象）投影成引擎需要的形状。
		 * @param {unknown} statusSnapshot 状态快照。
		 * @returns {object} 按 id 索引的状态。
		 */
		function projectStatuses(statusSnapshot) {
		  const statuses = {}
		  if (statusSnapshot instanceof Map) {
		    for (const [id, status] of statusSnapshot) statuses[id] = status
		    return statuses
		  }
		  if (statusSnapshot !== null && typeof statusSnapshot === 'object') {
		    for (const [id, status] of Object.entries(statusSnapshot)) statuses[id] = status
		  }
		  return statuses
		}

		/**
		 * 读取某个会话当前的待交互 key。
		 *
		 * 与通知引擎同口径：非对象 / 空 key 都算「没有待交互」。用来判断一条「需要你回应」
		 * 通知是不是已经过期（用户已经回答 / 批准，或者话题换成了新的问题）。
		 * @param {object} statuses 按 id 索引的统一状态。
		 * @param {string} sessionId 会话 id。
		 * @returns {string|null} 待交互 key；没有时为 null。
		 */
		function pendingInteractionKeyOf(statuses, sessionId) {
		  const pending = statuses?.[sessionId]?.pendingInteraction
		  if (pending === null || typeof pending !== 'object') return null
		  return typeof pending.key === 'string' && pending.key !== '' ? pending.key : null
		}

		/**
		 * 判断当前页面是否是 DSH 桌面端外壳（只有那里才有任务栏图标可标记）。
		 * @returns {boolean} 是否桌面端。
		 */
		function isDesktopShell() {
		  try {
		    return typeof location !== 'undefined' && location.protocol === 'dsh-app:'
		  } catch {
		    return false
		  }
		}

		/**
		 * 应用 Cordis 客户端插件。
		 * @param {object} ctx 客户端 Cordis 上下文。
		 */
		function apply(ctx) {
		  const keys = hubStorageKeys(PLUGIN_ID)
		  const store = createJsonStore({ pluginId: PLUGIN_ID })
		  // 0.1.x 的键前缀是旧插件 id：搬一次，别让升级把配置、报错确认与「后台完成」记账弄丢。
		  const migrated = migrateLegacyKeys({ store, keys, legacyKeys: hubStorageKeys(LEGACY_PLUGIN_ID) })
		  if (migrated.length > 0) {
		    ctx.logger?.info?.(`[${PLUGIN_ID}] 已把旧前缀（${LEGACY_PLUGIN_ID}）的状态迁移到新键：${migrated.join(', ')}`)
		  }
		  const stores = createHubStores({
		    store,
		    keys,
		    normalize: { config: normalizeConfig, seqMap: normalizeSeqMap },
		  })
		  /** 生效中的配置（对象被就地更新，读取请走这里）。 */
		  const config = stores.config
		  const { acks, localUnread } = stores

		  /**
		   * 读一份「状态栏显示设置」快照。
		   *
		   * 两个键（`showRecentSessions` / `recentSessionsLimit`），但必须是**不可变快照**：状态栏用
		   * `useSyncExternalStore` 订阅它，配置对象本身是就地更新的，直接传 `config` 引用不变、
		   * React 永远不会重渲染。所以每次配置变化都另造一个小对象。
		   *
		   * 条数在这里就过一遍模型层的 {@link normalizeRecentRows}：配置是 localStorage 里的裸数据
		   * （旧版本缺键、手改成 999 都发生过），快照里只放已经夹好的整数，消费方不必各夹一次。
		   * @returns {{ showRecentSessions: boolean, recentSessionsLimit: number }} 显示设置。
		   */
		  const readRailSettings = () => ({
		    showRecentSessions: config.showRecentSessions !== false,
		    recentSessionsLimit: normalizeRecentRows(config.recentSessionsLimit),
		  })

		  /** 状态栏显示设置的快照仓库（插件详情页设置区块与状态栏共用这一份）。 */
		  const railSettings = createSnapshotStore(readRailSettings())
		  /**
		   * 「未开始」草稿表：`{ [sessionId]: { chars } }`。
		   *
		   * 只放「这个会话有没有非空草稿」的元数据，不含正文（见 hub-drafts 的隐私边界）。
		   * 由 `syncDraftsFromList` 从 `dsh.conversation.<id>` 扫描得到，React 侧订阅这个快照。
		   */
		  const drafts = createSnapshotStore({})

		  /**
		   * 「后台任务」表：`{ [sessionId]: { count, label } }`。
		   *
		   * 回合已结束、但宿主半任务注册表里仍有该会话运行中任务的那批会话。数据来自
		   * `host.fetchRunningJobs()`（`POST /jobs` 的轮询快照，见 hub-host 的降级语义），
		   * 只含任务数与首个任务的一行标签。宿主半是旧构建 / 拉取失败时维持上一次的快照，
		   * 拉到空列表时清空——「没有任务」是明确答案，不该被网络失败覆盖。
		   */
		  const runningJobs = createSnapshotStore({})

		  /**
		   * 会话导航历史（状态栏左端 ‹ › 两个按钮背后的那本账）。
		   *
		   * 记录点只有一个：每次观察时把「当前主视图会话」交给它（见 `tick`）。侧栏点击、
		   * 状态栏 chip、通知点击、宿主快捷键最终都会改变 `retainedBy.mainView`，所以不需要在
		   * 每个跳转分支里各记一次。详见 hub-history 的模块注释。
		   */
		  const navHistory = createNavHistory({ limit: MAX_NAV_ENTRIES })

		  let tickTimer = null
		  let persistTimer = null
		  let draftInputTimer = null
		  let disposed = false
		  /** 最近一次推导出的状态栏行（诊断与任务栏聚合用）。 */
		  let lastRows = []

		  /** 安全读取一个（可能尚未注册的）服务。 */
		  const safeGet = (serviceName) => {
		    try {
		      return typeof ctx.get === 'function' ? ctx.get(serviceName) : undefined
		    } catch {
		      return undefined
		    }
		  }

		  /**
		   * 取工作区注册表的快照仓库（根级 hook `useWorkspaces` 背后的同一个 store）。
		   *
		   * 归档集合只存在于这里（会话列表行没有「已归档」字段）。两个受支持入口都试一遍：
		   * `uiWorkspace.workspaces.list`（ui-workspace 的对外服务面，hub-scroll 也用它）与
		   * `workspaces.list`（控制器服务本体）。都拿不到时返回 undefined，调用方按「没有归档」处理。
		   * @returns {{ getSnapshot?: () => object, subscribe?: Function }|undefined} 快照仓库。
		   */
		  const workspacesSnapshotStore = () => safeGet('uiWorkspace')?.workspaces?.list ?? safeGet('workspaces')?.list

		  /**
		   * 读取已归档会话 id 集合（拿不到时返回 null，表示「不做归档过滤」）。
		   * @returns {readonly string[]|null} 归档集合。
		   */
		  const readArchivedSessionIds = () => {
		    try {
		      const snapshot = workspacesSnapshotStore()?.getSnapshot?.()
		      return Array.isArray(snapshot?.archivedSessionIds) ? snapshot.archivedSessionIds : null
		    } catch {
		      return null
		    }
		  }

		  /** 让窗口到前台：渲染进程自己只能尽力而为（真正的保证在宿主半）。 */
		  const focusWindowBestEffort = () => {
		    try {
		      if (typeof window !== 'undefined' && typeof window.focus === 'function') window.focus()
		    } catch (error) {
		      console.warn(`[${PLUGIN_ID}] 聚焦窗口失败`, error)
		    }
		  }

		  // ---- 宿主半：前置窗口 / 任务栏状态 / 在线探活 ----
		  const host = createHostBridge({
		    pluginId: PLUGIN_ID,
		    version: BUNDLE_VERSION,
		    getConfig: () => config,
		    isDesktopShell,
		    isDisposed: () => disposed,
		  })

		  // ---- 跳转后把左侧会话列表也滚到目标行 ----
		  const revealSessionInList = createRowRevealer({
		    pluginId: PLUGIN_ID,
		    getDocument: () => (typeof document === 'undefined' ? null : document),
		    getWorkspaces: () => safeGet('uiWorkspace')?.workspaces?.list?.getSnapshot?.(),
		    isCancelled: () => disposed,
		  })

		  /**
		   * 打开一个会话（状态栏条目 / 通知点击的落点）。
		   *
		   * 五件事，按重要性排序：
		   *   1. 在应用内跳转到该会话（受支持通道，必然生效）；
		   *   2. 把左侧会话列表也滚动到该会话行（官方 openSession 不会滚）；
		   *   3. 撤掉这个会话仍然挂在系统里的通知（打开即视为已读，不能让它继续留在屏幕上）；
		   *   4. 请求宿主半把桌面窗口提到前台（渲染进程自己做不到）；
		   *   5. `window.focus()` 兜底（受 Blink 手势门控，可能无效，但零成本）。
		   *
		   * `options.raise === false` 时跳过第 4 步：**点击状态栏 chip 时窗口本来就在前台**，
		   * 再走一次窗口前置毫无收益，反而会经过 Win32 的窗口状态处理（历史实现里的
		   * SW_RESTORE 会把最大化窗口打回普通尺寸）。chip 点击只做应用内跳转。
		   * @param {string} sessionId 目标会话。
		   * @param {{ raise?: boolean }} [options] `raise:false` 表示不请求宿主半前置窗口。
		   */
		  const openSession = (sessionId, options = {}) => {
		    if (typeof sessionId !== 'string' || sessionId === '') return
		    const workspace = safeGet('uiWorkspace')
		    if (workspace !== undefined && typeof workspace.openSession === 'function') {
		      try {
		        workspace.openSession(sessionId)
		      } catch (error) {
		        console.warn(`[${PLUGIN_ID}] 打开会话失败：${sessionId}`, error)
		      }
		    } else {
		      // 退路：uiWorkspace 不可用时广播一个 DOM 事件，方便别的插件/用户脚本接管。
		      try {
		        if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
		          window.dispatchEvent(new CustomEvent(`${PLUGIN_ID}:open-session`, { detail: { sessionId } }))
		        }
		      } catch {
		        /* 事件广播失败不影响通知本身 */
		      }
		    }
		    // 让左侧会话列表也滚到该会话行：官方 openSession 只切换主视图，不滚动列表。
		    // 这一步只读 DOM、异步等待渲染，失败静默，绝不影响上面真正的跳转。
		    revealSessionInList(sessionId)
		    // 用户主动跳转（点通知 / 点 chip）= 已经去看这个会话了：清掉「后台完成」记账，
		    // 绿点与任务栏绿灯随之熄灭。这条路径不依赖窗口此刻是否已经获得焦点。
		    if (stores.clearLocalUnread(sessionId)) scheduleTick()
		    // 同理，这个会话的系统通知也已经「看过了」：立即从屏幕 / 操作中心撤掉。
		    // 通知点击自身已在 onclick 里 close 过，这里对同一会话的其他残留通知一并收尾。
		    notifySink.dismissSession(sessionId)
		    if (options.raise !== false) host.callHostRoute('raise')
		    focusWindowBestEffort()
		  }

		  /**
		   * 确认某个会话的报错（点击状态栏条目 / 正在看该会话时自动确认）。
		   * @param {string} sessionId 会话 id。
		   * @param {number|null} seq 报错回合的 seq；null 不是合法确认值。
		   */
		  const ackError = (sessionId, seq) => {
		    if (!stores.ackError(sessionId, seq)) return
		    // 让任务栏聚合状态立即跟上（红灯在当前条目被确认后应当熄灭）。
		    scheduleTick()
		  }

		  /**
		   * 沿「会话导航历史」走一步（状态栏左端 ‹ › 两个按钮的落点）。
		   *
		   * 先 `peek` 再看目标会话是否还在目录里：历史里可能有已经被删除的会话，此时直接放弃
		   * 这次跳转（游标不前移，按钮保持原样），比跳到一个空会话更合理。跳转本身走
		   * {@link openSession}，因此滚动侧栏、清掉待查看记账、撤回通知等行为与点 chip 完全一致；
		   * `raise: false` 同样适用——用户点按钮时窗口就在前台。
		   *
		   * @param {-1|1} delta 负数后退，正数前进。
		   * @returns {boolean} 是否真的发起了跳转。
		   */
		  const navigateHistory = (delta) => {
		    const target = navHistory.peek(delta)
		    if (target === null) return false
		    const byId = safeGet('sessions')?.list?.getSnapshot?.()?.byId
		    if (byId === null || byId === undefined || !Object.hasOwn(byId, target)) return false
		    const moved = delta < 0 ? navHistory.back() : navHistory.forward()
		    if (moved === null) return false
		    openSession(moved, { raise: false })
		    return true
		  }

		  // ---- 通知落地：tag 哈希 / 跨标签页去重 / 落地诊断日志 ----
		  const notifySink = createNotifySink({
		    pluginId: PLUGIN_ID,
		    keys,
		    store,
		    getConfig: () => config,
		    isFocused: () => isFocused(config),
		    openSession,
		    // 通知一弹出，用户很可能一两秒内就点它：提前把宿主半的 worker 烧热。
		    onFirstShow: () => host.callHostRoute('warmup'),
		  })

		  /**
		   * 取当前环境的 localStorage；隐私模式 / 非浏览器环境下访问本身就可能抛错。
		   * @returns {Storage|null} 存储对象或 null。
		   */
		  const draftStorage = () => {
		    try {
		      return typeof localStorage === 'undefined' ? null : localStorage
		    } catch {
		      return null
		    }
		  }

		  /**
		   * 读取**当前主视图会话**的实时输入草稿。
		   *
		   * 为什么还需要这一路：`ui-conversation` 对普通会话会把草稿持久化到
		   * `dsh.conversation.<id>`，但空白「新会话」在发出第一条消息前不一定落这个键
		   * （实测旧数据里 40 个 blank 会话没有对应的 conversation 键）。空白会话的输入框
		   * 仍然挂在 `uiSession.current` 的 `input` hook 上，所以这里直接读实时快照：
		   *
		   *   uiSession.current.getSnapshot()
		   *     .hooks.input.getSnapshot().draft
		   *
		   * 这是受支持的客户端服务面，不会创建会话、不会 retain 历史；只在当前会话有输入时
		   * 提供补充。返回值只保留字符数，正文不进入插件状态。
		   *
		   * @returns {{ id: string, chars: number }|null} 当前会话及其草稿字符数；不可用时 null。
		   */
		  const liveDraftOf = () => {
		    try {
		      const current = safeGet('uiSession')?.current
		      const binding = typeof current?.getSnapshot === 'function' ? current.getSnapshot() : current?.value
		      const sessionId = typeof binding?.key === 'string' ? binding.key : ''
		      const hook = binding?.hooks?.input
		      const input = typeof hook?.getSnapshot === 'function' ? hook.getSnapshot() : hook
		      if (sessionId === '' || typeof input?.draft !== 'string') return null
		      return { id: sessionId, chars: input.draft.trim().length }
		    } catch {
		      // 旧版本 / 测试桩没有 current 或 input hook：退回 localStorage 扫描。
		      return null
		    }
		  }

		  /**
		   * 从会话列表快照同步草稿表。
		   *
		   * 只扫描列表里真实存在的会话；空白占位行是否进入状态栏由模型层决定（有草稿才进）。
		   * 当前主视图会话再用 `uiSession.current` 的实时 input hook 补一刀：空白新会话
		   * 可能还没有 localStorage 键，但实时 hook 已经有了。
		   * 内容没变时不发布新快照，避免无谓的 React 重渲染。
		   * @param {object} listState 会话列表快照。
		   * @returns {boolean} 草稿表是否发生了变化。
		   */
		  const syncDraftsFromList = (listState) => {
		    const byId = listState?.byId
		    const sessionIds = byId !== null && typeof byId === 'object' ? Object.keys(byId) : []
		    const previous = drafts.getSnapshot()
		    const next = scanSessionDrafts(draftStorage(), sessionIds, previous)
		    // 实时 hook 优先于持久化值：用户刚清空输入框时 localStorage 可能还没写完，
		    // 也要立刻撤掉「未开始」；只有当前主视图会话有这条路。
		    const live = liveDraftOf()
		    if (live !== null && byId !== null && typeof byId === 'object' && Object.hasOwn(byId, live.id)) {
		      if (live.chars > 0) next[live.id] = { chars: live.chars }
		      else delete next[live.id]
		    }
		    if (sameDraftMap(previous, next)) return false
		    drafts.set(next)
		    return true
		  }

		  /** 重新读一遍草稿（输入事件 / 轮询 / 焦点变化时调用）。 */
		  const refreshDrafts = () => {
		    try {
		      const listState = safeGet('sessions')?.list?.getSnapshot?.()
		      if (listState === undefined || listState === null) return
		      // 状态栏直接订阅 drafts 快照会立即重渲染；这里再排一次观察是为了让诊断行
		      // （getRows）与任务栏聚合在同一帧跟上，且不会形成环（内容不变时返回 false）。
		      if (syncDraftsFromList(listState)) scheduleTick()
		    } catch (error) {
		      // 草稿是锦上添花：读失败只记日志，绝不影响其他五类状态。
		      console.warn(`[${PLUGIN_ID}] 读取会话草稿失败`, error)
		    }
		  }

		  /**
		   * 对比两份后台任务表是否等价（键集合 + 每个会话的 count / label 都相同）。
		   *
		   * 轮询每次都会拿到一个全新对象，直接 `set` 会让 React 每 5 秒白重渲染一次；
		   * 内容没变就不发布，与草稿表 `sameDraftMap` 同一套路。
		   * @param {object} previous 上一份快照。
		   * @param {object} next 新快照。
		   * @returns {boolean} 是否等价。
		   */
		  const sameJobMap = (previous, next) => {
		    const prevKeys = Object.keys(previous)
		    const nextKeys = Object.keys(next)
		    if (prevKeys.length !== nextKeys.length) return false
		    for (const key of nextKeys) {
		      if (!Object.hasOwn(previous, key)) return false
		      if (previous[key].count !== next[key].count || previous[key].label !== next[key].label) return false
		    }
		    return true
		  }

		  /**
		   * 拉一次「运行中的后台任务」快照并发布到仓库。
		   *
		   * 失败 / 宿主半不支持（`null`）时**保留上一次的快照**：一次网络抖动不该让青点闪没；
		   * 「确实没有任务」（空表）才是清空它的明确答案。
		   */
		  const refreshRunningJobs = () => {
		    host.fetchRunningJobs().then((next) => {
		      if (disposed || next === null) return
		      const previous = runningJobs.getSnapshot()
		      if (sameJobMap(previous, next)) return
		      runningJobs.set(next)
		      // 与草稿同样的理由：排一次观察让诊断行（getRows）跟上，任务栏虽不受影响
		      // （后台任务不点灯），但 getTaskbarState / inspect 都读 lastRows。
		      scheduleTick()
		    }).catch(() => { /* 桥接器内部已消化错误；这里再兜一层，绝不让轮询炸出未处理拒绝 */ })
		  }

		  /** 立即观察一次（合并窗口到期时执行）。 */
		  const tick = () => {
		    tickTimer = null
		    if (disposed) return
		    try {
		      const sessionsService = safeGet('sessions')
		      const uiSession = safeGet('uiSession')
		      if (sessionsService === undefined || uiSession === undefined) return

		      const listState = sessionsService.list?.getSnapshot?.()
		      if (listState === undefined || listState === null) return
		      // 会话列表变化（新会话 / 归档 / 标题）可能同时改变要扫描的草稿键集合；
		      // 在推导行之前同步，保证这一帧的「未开始」与列表一致。
		      syncDraftsFromList(listState)
		      const statusSnapshot = uiSession.sessionStatus?.getSnapshot?.()
		      const statuses = projectStatuses(statusSnapshot)
		      // 状态快照没拿到时不能据此判断「待交互已经消失」，否则会把还在等你的通知误撤掉。
		      const statusKnown = statusSnapshot instanceof Map
		        || (statusSnapshot !== null && typeof statusSnapshot === 'object')

		      // 一次观察里只判定一次「窗口在不在前台」：状态栏、通知、待查看记账必须同源，
		      // 否则会在同一帧里得出互相矛盾的结论。
		      const focused = isFocused(config)
		      const currentSessionId = currentSessionIdOf(listState)
		      // 会话导航历史：把「当前主视图会话」记进历史（幂等，同一会话重复观察不产生新条目）。
		      // 放在这里而不是跳转分支里，侧栏点击 / chip / 通知点击都会被记上。
		      navHistory.observe(currentSessionId)

		      // 1) 通知边沿。它同时给出「这一轮结束了」的事实（result.completions），
		      //    所以必须排在状态栏推导之前——补记的「待查看」要在同一帧里点亮绿点 / 绿灯。
		      const { sessions, projections, hostHalfPresent } = projectListState(listState)
		      if (!hostHalfPresent) host.checkHostHalf()
		      const result = planNotifications({
		        sessions,
		        projections,
		        statuses,
		        state: stores.watermarks.get(),
		        config,
		        now: Date.now(),
		        focused,
		        currentSessionId,
		        // 兜底路径只认探活结论：确证宿主半缺失才允许用 running 下降沿当「完成」。
		        allowRunningFallback: host.hostHalfState() === 'absent',
		      })

		      stores.watermarks.set(result.state)
		      schedulePersist()

		      // 2) 「后台完成」记账：官方 completionUnread 对主视图会话永不置位，这里补上。
		      //    - 窗口不在前台时完成的回合 → 记为待查看（绿点 / 任务栏绿灯 / 完成通知）；
		      //    - 窗口在前台且正在看这个会话 → 视为已查看，清掉记账。
		      if (focused) {
		        if (currentSessionId !== undefined) stores.clearLocalUnread(currentSessionId)
		      } else {
		        for (const completion of result.completions) {
		          stores.markLocalUnread(completion.sessionId, completion.seq)
		        }
		      }

		      // 3) 状态栏行。正在看当前会话且窗口聚焦时，当前会话的报错视为已读（不再亮红）。
		      //    已归档会话这里也一并过滤：任务栏与状态栏必须同一口径。
		      //    「后台任务」表一并喂给模型层：它的归类在全部既有状态之后兜底（青点）。
		      const derive = () => deriveHubRows({
		        list: listState,
		        statuses,
		        ackErrors: acks.getSnapshot(),
		        localUnread: localUnread.getSnapshot(),
		        drafts: drafts.getSnapshot(),
		        jobs: runningJobs.getSnapshot(),
		        archivedIds: readArchivedSessionIds(),
		      })
		      let rows = derive()
		      if (currentSessionId !== undefined && focused) {
		        const currentError = rows.find((row) => row.id === currentSessionId && row.state === 'error')
		        if (currentError !== undefined) {
		          if (stores.ackError(currentSessionId, currentError.errorSeq)) rows = derive()
		        }
		      }
		      lastRows = rows

		      // 4) 任务栏：红 > 黄 > 绿 > 无。
		      host.pushTaskbar(aggregateTaskbarState(rows))

		      // 5) 撤掉已经不需要再提醒的系统通知：
		      //    - 窗口在前台且正在看这个会话 → 这条会话的通知都算已经看过；
		      //    - 「需要你回应」的待交互已经消失 / 换成新 key → 旧催办过期。
		      //    必须先撤旧再弹新：同一帧里 q1 → q2 时，不能让旧催办和新问题一起留在屏幕上。
		      const dismissed = (focused && currentSessionId !== undefined ? notifySink.dismissSession(currentSessionId) : 0)
		        + (statusKnown
		          ? notifySink.dismissStaleAnswers((sessionId) => pendingInteractionKeyOf(statuses, sessionId))
		          : 0)
		      if (dismissed > 0) console.debug(`[${PLUGIN_ID}] 已撤回 ${dismissed} 条过期通知`)

		      // 6) 弹通知。
		      if (result.notes.length > 0) {
		        console.debug(`[${PLUGIN_ID}]`, result.notes)
		      }
		      for (const notification of result.notifications) notifySink.show(notification)
		    } catch (error) {
		      // 状态栏/通知功能绝不应当影响 DSH 本身：任何异常都只记日志。
		      console.error(`[${PLUGIN_ID}] 观察会话状态失败`, error)
		    }
		  }

		  /** 合并一串推送，只做一次观察。 */
		  const scheduleTick = () => {
		    if (disposed || tickTimer !== null) return
		    tickTimer = setTimeout(tick, TICK_COALESCE_MS)
		  }

		  /**
		   * 合并写入配置：落盘（`stores.patchConfig`）+ 广播显示设置 + 重新观察一次。
		   *
		   * 唯一入口是刻意收拢的：诊断入口的 `setConfig` 与插件详情页的设置区块都走这里，
		   * 否则「改了配置但状态栏不重渲染」这种漏广播很容易在下一处新入口里再犯一次。
		   *
		   * @param {object} patch 部分配置。
		   * @returns {object} 生效后的完整配置。
		   */
		  const patchConfig = (patch) => {
		    const next = stores.patchConfig(patch ?? {})
		    const before = railSettings.getSnapshot()
		    const settings = readRailSettings()
		    // 逐键比较而不是只比 `showRecentSessions`：快照多一个键时忘了加比较，
		    // 表现就是「设置改了、状态栏不动」，这种漏很难在代码评审里看出来。
		    if (Object.keys(settings).some((key) => before[key] !== settings[key])) {
		      railSettings.set(settings)
		    }
		    scheduleTick()
		    return next
		  }

		  /**
		   * 插件详情页设置：是否显示状态栏第二组「最近会话」。
		   * @param {boolean} visible 是否显示。
		   * @returns {void}
		   */
		  const setShowRecentSessions = (visible) => {
		    patchConfig({ showRecentSessions: visible === true })
		  }

		  /**
		   * 插件详情页设置：第二组「最近会话」最多留几条。
		   *
		   * 归一化在这里做一遍再落盘：越界 / 坏值不进 localStorage，免得下次升级时还得猜
		   * 「3.7 条」本来是什么意思。范围与默认值都在模型层（hub-model）。
		   * @param {number} limit 用户选中的条数。
		   * @returns {void}
		   */
		  const setRecentSessionsLimit = (limit) => {
		    patchConfig({ recentSessionsLimit: normalizeRecentRows(limit) })
		  }

		  /** 合并水位落盘。 */
		  const schedulePersist = () => {
		    if (disposed || persistTimer !== null) return
		    persistTimer = setTimeout(() => {
		      persistTimer = null
		      stores.watermarks.flush()
		    }, PERSIST_COALESCE_MS)
		  }

		  /**
		   * 权限为 default 时，等一次用户手势再请求（浏览器要求手势）。
		   * 桌面版已经把通知权限放行，这里只是兜底。
		   * @returns {() => void} 取消订阅。
		   */
		  const requestPermissionOnGesture = () => {
		    if (typeof Notification === 'undefined' || typeof window === 'undefined') return () => {}
		    if (Notification.permission !== 'default') return () => {}
		    const ask = () => {
		      quiesce()
		      try {
		        Promise.resolve(Notification.requestPermission()).catch(() => {})
		      } catch (error) {
		        console.warn(`[${PLUGIN_ID}] 请求通知权限失败`, error)
		      }
		    }
		    /** 撤掉等待手势的监听（拿到手势或插件卸载时都要撤）。 */
		    const quiesce = () => {
		      try {
		        window.removeEventListener('pointerdown', ask, true)
		        window.removeEventListener('keydown', ask, true)
		      } catch {
		        /* 忽略 */
		      }
		    }
		    try {
		      window.addEventListener('pointerdown', ask, true)
		      window.addEventListener('keydown', ask, true)
		    } catch {
		      return () => {}
		    }
		    return quiesce
		  }

		  // ---- 接线：两个受支持的状态源，任何变化都合并成一次观察 ----
		  const disposers = []
		  try {
		    const sessionsService = safeGet('sessions')
		    if (sessionsService?.list?.subscribe !== undefined) {
		      disposers.push(sessionsService.list.subscribe(scheduleTick))
		    }
		    const uiSession = safeGet('uiSession')
		    if (uiSession?.sessionStatus?.subscribe !== undefined) {
		      disposers.push(uiSession.sessionStatus.subscribe(scheduleTick))
		    }
		    // 归档集合变化也要重算：归档一个正在报错的会话之后，任务栏红灯必须随之熄灭
		    // （状态栏那边由 React 的 useWorkspaces 自己重渲染，不依赖这次观察）。
		    const archivedStore = workspacesSnapshotStore()
		    if (archivedStore?.subscribe !== undefined) {
		      disposers.push(archivedStore.subscribe(scheduleTick))
		    }
		  } catch (error) {
		    console.error(`[${PLUGIN_ID}] 订阅会话状态失败`, error)
		  }

		  // ---- 窗口焦点：焦点/可见性变化也要触发一次观察 ----
		  //
		  // 「后台完成」的记账靠焦点状态判定，而焦点变化**不会**带来会话状态推送：用户切回窗口
		  // 那一刻必须自己重新观察一次，否则绿点 / 绿灯会一直亮到下一次会话状态变化为止。
		  const focusListeners = []
		  const onWindowFocusChange = () => {
		    scheduleTick()
		    // 回到窗口 / 页面重新可见时补一次草稿扫描与后台任务快照：隐藏期间轮询是停的。
		    refreshDrafts()
		    refreshRunningJobs()
		  }
		  try {
		    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
		      window.addEventListener('focus', onWindowFocusChange)
		      window.addEventListener('blur', onWindowFocusChange)
		      focusListeners.push({ target: window, type: 'focus' }, { target: window, type: 'blur' })
		    }
		    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
		      document.addEventListener('visibilitychange', onWindowFocusChange)
		      focusListeners.push({ target: document, type: 'visibilitychange' })
		    }
		  } catch (error) {
		    console.warn(`[${PLUGIN_ID}] 订阅窗口焦点失败`, error)
		  }

		  // ---- 草稿：输入事件即时扫、storage 事件跨标签页扫、2 秒轮询兜底 ----
		  //
		  // `ui-conversation` 把草稿写进 localStorage，但同页面写入不会触发 `storage` 事件；
		  // 所以打字走 `input` / `compositionend`，另外两条路径负责「程序化写入」与其他窗口。
		  // 轮询命中隐藏页面时直接跳过，避免后台空转。
		  const draftListeners = []
		  const onDraftInput = () => {
		    if (disposed || draftInputTimer !== null) return
		    draftInputTimer = setTimeout(() => {
		      draftInputTimer = null
		      refreshDrafts()
		    }, DRAFT_INPUT_SCAN_MS)
		  }
		  const onDraftStorage = (event) => {
		    const key = event?.key
		    if (typeof key === 'string' && !key.startsWith(`${CONVERSATION_STORE_KEY}.`)) return
		    refreshDrafts()
		  }
		  try {
		    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
		      document.addEventListener('input', onDraftInput, true)
		      document.addEventListener('compositionend', onDraftInput, true)
		      draftListeners.push(
		        { target: document, type: 'input', handler: onDraftInput, capture: true },
		        { target: document, type: 'compositionend', handler: onDraftInput, capture: true },
		      )
		    }
		    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
		      window.addEventListener('storage', onDraftStorage)
		      draftListeners.push({ target: window, type: 'storage', handler: onDraftStorage })
		    }
		  } catch (error) {
		    console.warn(`[${PLUGIN_ID}] 订阅草稿变化失败`, error)
		  }

		  let draftPollTimer = null
		  try {
		    if (typeof setInterval === 'function') {
		      draftPollTimer = setInterval(() => {
		        if (disposed) return
		        try {
		          if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
		        } catch {
		          /* 忽略：读不到可见性就照常扫描 */
		        }
		        refreshDrafts()
		      }, DRAFT_POLL_MS)
		    }
		  } catch (error) {
		    console.warn(`[${PLUGIN_ID}] 启动草稿轮询失败`, error)
		  }

		  // ---- 后台任务：宿主半 /jobs 路由的低频轮询（状态栏「后台任务」青点）----
		  //
		  // 与草稿轮询同一姿态：隐藏页面跳过（回来时焦点变化会补拉），拉取失败保留上一份快照。
		  let jobsPollTimer = null
		  try {
		    if (typeof setInterval === 'function') {
		      jobsPollTimer = setInterval(() => {
		        if (disposed) return
		        try {
		          if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
		        } catch {
		          /* 忽略：读不到可见性就照常拉取 */
		        }
		        refreshRunningJobs()
		      }, JOBS_POLL_MS)
		    }
		  } catch (error) {
		    console.warn(`[${PLUGIN_ID}] 启动后台任务轮询失败`, error)
		  }

		  // ---- 工作区顶部状态栏 / 顶栏变体 / 行悬停提示 ----
		  registerHubSlots({
		    ctx,
		    pluginId: PLUGIN_ID,
		    deps: {
		      openSession,
		      ackError,
		      acks,
		      localUnread,
		      drafts,
		      // 「后台任务」表（/jobs 轮询快照）：状态栏青点的数据源。
		      jobs: runningJobs,
		      // 「状态会话」前面的前进 / 后退按钮：快照仓库 + 两个动作。
		      history: navHistory,
		      goBack: () => navigateHistory(-1),
		      goForward: () => navigateHistory(1),
		      // 插件详情页设置区块：显示设置快照 + 两个写入动作（状态栏读同一份快照）。
		      settings: railSettings,
		      setShowRecentSessions,
		      setRecentSessionsLimit,
		    },
		  })

		  /** 页面卸载时清掉任务栏状态点，避免红灯留在任务栏上。 */
		  const onPageHide = () => {
		    host.pushTaskbar('none', true)
		  }
		  try {
		    if (typeof window !== 'undefined') window.addEventListener('pagehide', onPageHide)
		  } catch {
		    /* 页面环境异常时忽略 */
		  }

		  const cancelPermissionWait = requestPermissionOnGesture()

		  ctx.effect(() => () => {
		    disposed = true
		    for (const dispose of disposers.splice(0)) {
		      try {
		        dispose()
		      } catch {
		        /* 清理失败不应阻塞其他清理 */
		      }
		    }
		    if (tickTimer !== null) clearTimeout(tickTimer)
		    if (persistTimer !== null) clearTimeout(persistTimer)
		    if (draftInputTimer !== null) clearTimeout(draftInputTimer)
		    if (draftPollTimer !== null) clearInterval(draftPollTimer)
		    if (jobsPollTimer !== null) clearInterval(jobsPollTimer)
		    tickTimer = null
		    persistTimer = null
		    draftInputTimer = null
		    draftPollTimer = null
		    jobsPollTimer = null
		    stores.watermarks.flush()
		    try {
		      cancelPermissionWait()
		    } catch {
		      /* 忽略 */
		    }
		    for (const { target, type } of focusListeners.splice(0)) {
		      try {
		        target.removeEventListener?.(type, onWindowFocusChange)
		      } catch {
		        /* 忽略 */
		      }
		    }
		    for (const { target, type, handler, capture } of draftListeners.splice(0)) {
		      try {
		        target.removeEventListener?.(type, handler, capture)
		      } catch {
		        /* 忽略 */
		      }
		    }
		    try {
		      if (typeof window !== 'undefined') window.removeEventListener('pagehide', onPageHide)
		    } catch {
		      /* 忽略 */
		    }
		    // 卸载时清掉任务栏状态点（此时 disposed 已置位，必须 force）。
		    host.pushTaskbar('none', true)
		    if (typeof globalThis !== 'undefined' && globalThis.__DSH_SESSION_HUB__ === diagnostics) {
		      delete globalThis.__DSH_SESSION_HUB__
		    }
		  }, `${PLUGIN_ID}: observers`)

		  // 首帧先做一次基线观察：已有的历史结局不会变成一串迟到的通知；
		  // 同时把页面重开后仍然存在的草稿与后台任务读进来，让「未开始」「后台任务」立即出现。
		  refreshDrafts()
		  refreshRunningJobs()
		  scheduleTick()

		  // ---- 诊断/测试入口 ----
		  const diagnostics = {
		    /** @returns {object} 当前生效配置。 */
		    getConfig: () => ({ ...config }),
		    /**
		     * 合并写入配置（立即生效并落盘）。
		     * @param {object} patch 部分配置。
		     * @returns {object} 生效后的完整配置。
		     */
		    setConfig: (patch) => ({ ...patchConfig(patch) }),
		    /**
		     * 状态栏显示设置（与插件详情页设置区块同一份快照）。
		     *
		     * 形状 `{ showRecentSessions, recentSessionsLimit }`：前者 `false` 表示状态栏不渲染
		     * 第二组「最近会话」，后者是这一组最多留几条（默认 10，已归一化到可调范围）。
		     * 想验证设置区块的写入是否生效，先 `setConfig({ showRecentSessions: false })` 或
		     * `setConfig({ recentSessionsLimit: 15 })`，再看这里的值与状态栏是否跟着变。
		     * @returns {object} 显示设置快照。
		     */
		    getSettings: () => ({ ...railSettings.getSnapshot() }),
		    /** @returns {object} 当前水位表（只读快照）。 */
		    getWatermarks: () => JSON.parse(JSON.stringify(stores.watermarks.get())),
		    /**
		     * 有未发送草稿的会话（排障用）。
		     *
		     * 形状 `{ [sessionId]: { chars } }`：只有字符数，没有正文。想手动刷新可先改
		     * `localStorage["dsh.conversation.<id>"]`，再调用 `__DSH_SESSION_HUB__.tick()`。
		     * @returns {object} 草稿表快照。
		     */
		    getDrafts: () => ({ ...drafts.getSnapshot() }),
		    /** @returns {object} 当前状态栏行。 */
		    getRows: () => JSON.parse(JSON.stringify(lastRows)),
		    /**
		     * 有运行中后台任务的会话（排障用）。
		     *
		     * 形状 `{ [sessionId]: { count, label } }`：只有任务数与首个任务的一行标签，
		     * 没有任务输出。想手动刷新可调用 `__DSH_SESSION_HUB__.refreshJobs()`。
		     * @returns {object} 后台任务表快照。
		     */
		    getRunningJobs: () => JSON.parse(JSON.stringify(runningJobs.getSnapshot())),
		    /**
		     * 立刻拉一次后台任务快照（排障用；返回 Promise，解析为新的任务表）。
		     * @returns {Promise<object|null>} 与 fetchRunningJobs 同语义。
		     */
		    refreshJobs: async () => {
		      const next = await host.fetchRunningJobs()
		      if (next !== null && !sameJobMap(runningJobs.getSnapshot(), next)) {
		        runningJobs.set(next)
		        scheduleTick()
		      }
		      return JSON.parse(JSON.stringify(runningJobs.getSnapshot()))
		    },
		    /**
		     * 会话导航历史快照（「状态会话」前面 ‹ › 两个按钮背后的账本）。
		     *
		     * 形状 `{ entries, index, canBack, canForward }`：`entries` 是访问过的会话 id，
		     * `index` 是游标位置。用它可以直接验证「切了几个会话之后，后退能不能回到上一个」。
		     * @returns {object} 历史快照。
		     */
		    getNavHistory: () => JSON.parse(JSON.stringify(navHistory.getSnapshot())),
		    /**
		     * 后退一个会话（与状态栏左端 ‹ 按钮同一条路径）。
		     * @returns {boolean} 是否真的发起了跳转。
		     */
		    goBack: () => navigateHistory(-1),
		    /**
		     * 前进一个会话（与状态栏左端 › 按钮同一条路径）。
		     * @returns {boolean} 是否真的发起了跳转。
		     */
		    goForward: () => navigateHistory(1),
		    /** @returns {string} 当前聚合任务栏状态。 */
		    getTaskbarState: () => aggregateTaskbarState(lastRows),
		    /**
		     * 「后台完成、尚未查看」的记账（排障用）。
		     *
		     * 形如 `{ [sessionId]: seq }`。窗口不在前台时完成的回合会记在这里，用来补官方
		     * `completionUnread` 对主视图会话的空白；窗口回到前台并正在看该会话时自动清掉。
		     * @returns {object} 记账快照。
		     */
		    getLocalUnread: () => ({ ...localUnread.getSnapshot() }),
		    /**
		     * 手动清掉「后台完成」记账（排障用）。
		     * @param {string} [sessionId] 会话 id；不传表示全部清掉。
		     * @returns {boolean} 是否真的发生了变化。
		     */
		    clearLocalUnread: (sessionId) => {
		      const changed = stores.clearLocalUnread(sessionId)
		      if (changed) scheduleTick()
		      return changed
		    },
		    /** 立刻观察一次（不等合并窗口）。 */
		    tick,
		    /**
		     * 手动设置任务栏状态（排障用；绕过去重）。
		     * @param {string} state red | yellow | green | none。
		     * @returns {string} 传入的状态。
		     */
		    setTaskbarState: (state) => {
		      host.pushTaskbar(state, true)
		      return state
		    },
		    /**
		     * 弹一条测试通知，用来确认系统通知通路与点击跳转。
		     * @param {string|undefined} sessionId 目标会话；缺省用当前打开的会话。
		     * @returns {boolean} 是否真的弹了。
		     */
		    testNotification: (sessionId) => {
		      const target = sessionId ?? currentSessionIdOf(safeGet('sessions')?.list?.getSnapshot?.() ?? {})
		      if (target === undefined) {
		        console.warn(`[${PLUGIN_ID}] 没有可用于测试的会话`)
		        return false
		      }
		      notifySink.show({
		        sessionId: target,
		        dedupeKey: `test:${Date.now()}`,
		        // 类别只是身份标签：这条通知的标题 / 正文 / 圆点都在下面显式给出，不走
		        // `describeNotification`。用 `test` 而不是借用 `answer`——后者过去只是为了拿
		        // `requireInteraction` 常驻，而那个选项已经不再使用（它会让 Windows 自动加一个
		        // 「关闭」按钮，点它会被当成点了通知），借类别也就没有意义了。
		        category: 'test',
		        // 测试通知不登记为「可自动撤回」：它没有对应的待交互，也不该在窗口正看着
		        // 当前会话时被下一次观察当成已读立刻撤掉。
		        dismissible: false,
		        marker: NOTIFY_MARKERS.test,
		        title: 'DSH · 通知测试',
		        body: '点击这条通知应当跳回对应会话',
		      })
		      return true
		    },
		    /** 受支持服务的存在性（排障用）。 */
		    inspect: () => ({
		      version: BUNDLE_VERSION,
		      sessions: safeGet('sessions') !== undefined,
		      uiSession: safeGet('uiSession') !== undefined,
		      uiWorkspace: safeGet('uiWorkspace') !== undefined,
		      permission: typeof Notification === 'undefined' ? 'unsupported' : Notification.permission,
		      sessionsTracked: Object.keys(stores.watermarks.get()).length,
		      statusRows: lastRows.length,
		      taskbarState: aggregateTaskbarState(lastRows),
		      /** 「后台完成、尚未查看」的会话数（补官方 completionUnread 的那部分）。 */
		      localUnread: Object.keys(localUnread.getSnapshot()).length,
		      /** 状态栏里正在以「未开始」显示的会话数（空白 / 子代理已由模型层过滤）。 */
		      draftSessions: lastRows.filter((row) => row.state === 'draft').length,
		      /**
		       * 状态栏里正在以「后台任务」显示的会话数；`jobsRoute` 是宿主半 `/jobs` 路由的
		       * 能力状态（unknown / supported / unsupported），不支持时该状态静默停用。
		       */
		      jobSessions: lastRows.filter((row) => row.state === 'jobs').length,
		      jobsRoute: host.jobsRouteState(),
		      /**
		       * 状态栏里「有子智能体正在跑」的会话数。
		       *
		       * 这类会话的父回合通常已经结束（`turn/end` 完成），靠自己那份 `status.running`
		       * 看不出来——多亏父会话上的 `subagentCatalog` 投影才没从状态栏消失（见 hub-model
		       * 的 runningSubagentCountOf）。数字一直是 0 而侧栏明明写着「子智能体运行中」时，
		       * 说明上游的 catalog 投影换了形状。
		       */
		      subagentSessions: lastRows.filter((row) => Number.isInteger(row.subagentCount) && row.subagentCount > 0).length,
		      /** 已归档会话数（读不到归档集合时为 null：此时状态栏不做归档过滤）。 */
		      archivedSessions: readArchivedSessionIds()?.length ?? null,
		      /** 窗口此刻是否在前台（与通知静默、待查看记账同源）。 */
		      focused: isFocused(config),
		      desktopShell: isDesktopShell(),
		      /** 宿主半在线状态（由 /ping 判定，与「有没有投影值」无关）。 */
		      hostHalf: host.hostHalfState(),
		    }),
		    /**
		     * 仍然挂在系统里、之后可以被自动撤回的通知（排障用）。
		     * @returns {Array<object>} 见 hub-notify 的 `getLive`。
		     */
		    getLiveNotifications: () => notifySink.getLive(),
		    /** @returns {Array<object>} 最近的通知落地结果（见 hub-notify 的 getLog）。 */
		    getNotifyLog: () => notifySink.getLog(),
		    /** 清空通知诊断日志（排障用）。 */
		    clearNotifyLog: () => notifySink.clearLog(),
		    /** 主动问一次宿主半在不在（返回 Promise，解析为最终状态）。 */
		    pingHost: async () => {
		      host.resetHostHalfCheck()
		      host.checkHostHalf(true)
		      const deadline = Date.now() + 3000
		      while (host.hostHalfState() === 'checking') {
		        if (Date.now() > deadline) break
		        await new Promise((resolve) => setTimeout(resolve, 50))
		      }
		      return host.hostHalfState()
		    },
		    /**
		     * 手动请求宿主半前置窗口（排障用；与点击通知走完全相同的通路）。
		     * @returns {boolean} 是否发起了请求。
		     */
		    raiseWindow: () => {
		      host.callHostRoute('raise')
		      return config.raiseWindow === true
		    },
		    /**
		     * 手动跳转到某个会话（排障用）。
		     * @param {string} sessionId 目标会话。
		     * @returns {boolean} 会话是否在目录里。
		     */
		    openSession: (sessionId) => {
		      const byId = safeGet('sessions')?.list?.getSnapshot?.()?.byId
		      if (byId === undefined || !Object.hasOwn(byId, sessionId)) return false
		      openSession(sessionId)
		      return true
		    },
		    /**
		     * 手动把左侧会话列表滚动到某个会话行（排障用，不跳转）。
		     *
		     * 返回值同时是一次「DOM 约定体检」：`session` 表示会话行命中；
		     * `workspace` 表示会话行没渲染（分组折叠 / 被过滤），退化到了它所属的分组行；
		     * `null` 表示两者都没找到。
		     * @param {string} sessionId 目标会话。
		     * @returns {'session'|'workspace'|null} 实际滚动到的行类型；没找到时为 null。
		     */
		    revealSessionRow: (sessionId) => {
		      const workspaceService = safeGet('uiWorkspace')
		      const workspaces = workspaceService?.workspaces?.list?.getSnapshot?.()
		      const doc = typeof document === 'undefined' ? null : document
		      return scrollSessionRowIntoView(doc, sessionId, { workspaces })
		    },
		    /**
		     * 手动确认某个会话的全部报错（排障用）。
		     * @param {string} sessionId 目标会话。
		     * @returns {boolean} 是否确认了。
		     */
		    ackError: (sessionId) => {
		      const row = lastRows.find((item) => item.id === sessionId && item.state === 'error')
		      if (row === undefined) return false
		      ackError(sessionId, row.errorSeq)
		      return true
		    },
		  }
		  try {
		    globalThis.__DSH_SESSION_HUB__ = diagnostics
		  } catch {
		    /* 只读全局对象等极端环境下放弃暴露诊断入口 */
		  }

		  ctx.logger?.info?.(
		    `[${PLUGIN_ID}] 客户端半 v${BUNDLE_VERSION} 已启动：`
		    + `完成=${config.onComplete} 失败=${config.onFailure} 需回应=${config.onAnswer}`,
		  )
		}
		//#endregion

		exports.apply = apply;
		exports.inject = inject;
		return module.exports;
	}
});
