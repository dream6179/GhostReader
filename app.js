/* ==========================================================================
   GhostReader — Core Engine (Zero-Dependency ES6+)
   - Human-like Scroll FSM (READING / PAUSED_THINKING / RE_READING / MANUAL_OVERRIDE / FROZEN)
   - DOM Pruning with Exact Scroll Compensation (<= 25 sections)
   - Multi-Theme Procedural Content Generator (Architecture / BI / Server Logs)
   - Zero-Dependency Markdown Parser + Custom Text Infinite Loop
   - Dynamic Fake TOC (5 before + current + 5 after) & Auto-Highlight
   - Screen Wake Lock API + Boss Key + Stealth HUD + PWA SW Registration
   ========================================================================== */

(() => {
  'use strict';

  // --------------------------------------------------------------------------
  // Developer Info (Easy-to-edit metadata rendered in Settings Panel footer)
  // --------------------------------------------------------------------------
  const DEVELOPER_INFO = {
    projectName: 'GhostReader',
    subtitle: '擬真自動研讀終端',
    version: 'v1.0.0',
    author: 'dream6179',
    websiteLabel: 'GitHub',
    websiteUrl: 'https://github.com/dream6179/GhostReader'
  };

  // --------------------------------------------------------------------------
  // Configuration & Constants
  // --------------------------------------------------------------------------
  const CONFIG = {
    MAX_SECTIONS: 25,
    INITIAL_SECTIONS: 6,
    PREFETCH_MARGIN_PX: 1600,
    MANUAL_RESUME_MS: 3500,
    TICK_MIN_MS: 25,
    TICK_MAX_MS: 40,
    STEP_MIN_PX: 1.0,
    STEP_MAX_PX: 2.5,
    DECISION_INTERVAL_MS: 650,
    PROB_PAUSE: 0.04,
    PROB_REREAD: 0.02,
    PROB_HIGHLIGHT_ON_PAUSE: 0.5,
    PAUSE_MIN_MS: 1500,
    PAUSE_MAX_MS: 4000,
    REREAD_MIN_MS: 800,
    REREAD_MAX_MS: 1500,
    REREAD_MIN_PX: 40,
    REREAD_MAX_PX: 120,
    CHUNK_BLOCK_LIMIT: 5,
    STORAGE_KEY_CUSTOM_TEXT: 'ghostreader_custom_text_v1',
    STORAGE_KEY_CUSTOM_NAME: 'ghostreader_custom_name_v1',
    STORAGE_KEY_PERSIST: 'ghostreader_persist_custom_v1'
  };

  const STATES = {
    READING: 'READING',
    PAUSED_THINKING: 'PAUSED_THINKING',
    RE_READING: 'RE_READING',
    MANUAL_OVERRIDE: 'MANUAL_OVERRIDE',
    FROZEN: 'FROZEN'
  };

  const THEME_META = {
    architecture: {
      htmlTheme: 'architecture',
      pageTitle: 'Q4 系統架構與效能評估報告 - 內部文件',
      breadcrumbs: ['Engineering', 'Architecture', 'Q4 系統架構與效能評估報告'],
      badge: 'INTERNAL ONLY',
      updated: 'v4.12 · Last synced just now',
      tocLabel: 'ON THIS PAGE',
      eyebrow: 'RFC-2026-Q4 · INFRASTRUCTURE REVIEW',
      heroTitle: 'Q4 系統架構與核心服務效能評估報告',
      heroMeta: ['維護團隊：Platform Core SRE', '文件編號：DOC-INF-4092', '機密等級：內部限閱']
    },
    bi: {
      htmlTheme: 'bi',
      pageTitle: 'W50 營運指標與轉換漏斗週報 - 內部報表',
      breadcrumbs: ['Business Intelligence', 'Weekly Reports', 'W50 營運指標與轉換漏斗週報'],
      badge: 'CONFIDENTIAL',
      updated: 'Refreshed 12m ago · FY26 Q4',
      tocLabel: 'REPORT OUTLINE',
      eyebrow: 'WEEKLY GROWTH & REVENUE TELEMETRY',
      heroTitle: '營運核心指標與全通路轉換漏斗週報',
      heroMeta: ['分析團隊：Growth Analytics & BI', '報告週期：2026 W49–W50', '審閱狀態：已簽核']
    },
    logs: {
      htmlTheme: 'logs',
      pageTitle: 'prod-ap-east-1 叢集即時日誌監控流 - Observability',
      breadcrumbs: ['Observability', 'prod-ap-east-1', 'live-stream-tail'],
      badge: 'LIVE STREAM',
      updated: 'ingestion: 14.2k events/s · 0 dropped',
      tocLabel: 'LOG WINDOWS',
      eyebrow: 'CLUSTER TELEMETRY // K8S-PROD-AP-EAST-1',
      heroTitle: '核心微服務即時日誌與封包延遲串流監控',
      heroMeta: ['Cluster: prod-ap-east-1', 'Namespace: core-gateway, billing, order', 'Retention: 30d Hot / 180d Cold']
    },
    custom: {
      htmlTheme: 'architecture',
      pageTitle: '內部文件檢視器 - 專案研讀模式',
      breadcrumbs: ['Workspace', 'Documents', '已載入本機文件'],
      badge: 'LOCAL DOCUMENT',
      updated: 'Read-only · Local Buffer',
      tocLabel: 'DOCUMENT OUTLINE',
      eyebrow: 'LOCAL ARCHIVE · CONTINUOUS READING VIEW',
      heroTitle: '本機研讀文件',
      heroMeta: ['來源：本機瀏覽器載入', '模式：無縫循環閱讀', '隱私：零雲端傳輸']
    }
  };

  // --------------------------------------------------------------------------
  // Runtime State (Defaults to FROZEN on initial page load)
  // --------------------------------------------------------------------------
  const state = {
    engineState: STATES.FROZEN,
    mode: 'architecture',
    speed: 1.0,
    autoHighlight: true,
    persistCustom: false,
    bossActive: false,
    bossStyle: 'maintenance',
    drawerOpen: false,

    // Scroll timers & accumulator
    tickTimer: null,
    stateTimer: null,
    manualResumeTimer: null,
    scrollAccumulator: 0,
    decisionElapsedMs: 0,

    // Content generation tracking
    sectionCounter: 0,
    chapterMajor: 1,
    chapterMinor: 0,
    logTimeCursor: Date.now() - 1000 * 60 * 12,

    // Custom text chunks
    customRawText: '',
    customFileName: '',
    customChunks: [],
    customCursor: 0,

    // TOC tracking
    lastTocSignature: '',
    tocRafScheduled: false,

    // Wake Lock
    wakeLockSentinel: null,
    wakeLockStatus: '已關閉'
  };

  // --------------------------------------------------------------------------
  // DOM References
  // --------------------------------------------------------------------------
  const dom = {
    html: document.documentElement,
    settingsTriggerBtn: document.getElementById('settings-trigger-btn'),
    topbarBreadcrumb: document.getElementById('topbar-breadcrumb'),
    topbarBadge: document.getElementById('topbar-badge'),
    topbarUpdated: document.getElementById('topbar-updated'),
    tocLabel: document.getElementById('toc-label'),
    tocList: document.getElementById('toc-list'),
    docHeroEyebrow: document.getElementById('doc-hero-eyebrow'),
    docHeroTitle: document.getElementById('doc-hero-title'),
    docHeroMeta: document.getElementById('doc-hero-meta'),
    docContent: document.getElementById('doc-content'),

    stealthDotIndicator: document.getElementById('stealth-dot-indicator'),
    stealthDot: document.getElementById('stealth-dot'),

    drawerBackdrop: document.getElementById('drawer-backdrop'),
    settingsDrawer: document.getElementById('settings-drawer'),
    drawerCloseBtn: document.getElementById('drawer-close-btn'),
    drawerStatePill: document.getElementById('drawer-state-pill'),
    drawerWakeLockStatus: document.getElementById('drawer-wakelock-status'),
    drawerDomCount: document.getElementById('drawer-dom-count'),

    autoScrollToggle: document.getElementById('auto-scroll-toggle'),
    autoScrollDesc: document.getElementById('autoscroll-desc'),
    speedSlider: document.getElementById('speed-slider'),
    speedReadout: document.getElementById('speed-readout'),
    triggerBossBtn: document.getElementById('trigger-boss-btn'),

    themeGrid: document.getElementById('theme-grid'),
    customModeSub: document.getElementById('custom-mode-sub'),
    customTextInput: document.getElementById('custom-text-input'),
    customFileInput: document.getElementById('custom-file-input'),
    applyCustomBtn: document.getElementById('apply-custom-btn'),
    clearCustomBtn: document.getElementById('clear-custom-btn'),
    persistCustomToggle: document.getElementById('persist-custom-toggle'),
    customFeedback: document.getElementById('custom-feedback'),

    highlightToggle: document.getElementById('highlight-toggle'),
    bossStyle503: document.getElementById('boss-style-503'),
    bossStyleMemo: document.getElementById('boss-style-memo'),

    devProjectName: document.getElementById('dev-project-name'),
    devVersion: document.getElementById('dev-version'),
    devSubtitle: document.getElementById('dev-subtitle'),
    devAuthor: document.getElementById('dev-author'),
    devLink: document.getElementById('dev-link'),

    dropOverlay: document.getElementById('drop-overlay'),
    bossOverlay: document.getElementById('boss-overlay'),
    bossScreenMaint: document.getElementById('boss-screen-maintenance'),
    bossScreenMemo: document.getElementById('boss-screen-memo'),
    bossReqId: document.getElementById('boss-req-id'),
    bossTimestamp: document.getElementById('boss-timestamp'),
    bossFakeRetry: document.getElementById('boss-fake-retry'),
    bossRetryMsg: document.getElementById('boss-retry-msg'),
    bossMemoDate: document.getElementById('boss-memo-date')
  };

  // --------------------------------------------------------------------------
  // Utility Helpers
  // --------------------------------------------------------------------------
  function randInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  function randFloat(min, max, digits = 1) {
    return (Math.random() * (max - min) + min).toFixed(digits);
  }

  function pick(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function randHex(len) {
    let out = '';
    const chars = '0123456789abcdef';
    for (let i = 0; i < len; i++) {
      out += chars[Math.floor(Math.random() * 16)];
    }
    return out;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function nextChapterNum() {
    state.chapterMinor += 1;
    if (state.chapterMinor > 4) {
      state.chapterMajor += 1;
      state.chapterMinor = 1;
    }
    return `${state.chapterMajor}.${state.chapterMinor}`;
  }

  function formatIsoShort(ms) {
    return new Date(ms).toISOString().replace('T', ' ').slice(0, 23);
  }

  function isEditableTarget(el) {
    if (!el) return false;
    const tag = el.tagName;
    return (
      tag === 'INPUT' ||
      tag === 'TEXTAREA' ||
      tag === 'SELECT' ||
      el.isContentEditable === true
    );
  }

  // --------------------------------------------------------------------------
  // Procedural Content Generator — Parameter Pools
  // --------------------------------------------------------------------------
  const ARCH_POOLS = {
    services: [
      'API Gateway 邊緣閘道層',
      '分散式快取叢集 Redis Cluster',
      '核心訂單寫入服務 Order-Engine',
      'PostgreSQL 主從讀寫分離節點',
      'Kafka 非同步事件消費管線',
      'gRPC 跨區域內部通訊網格',
      '身分驗證與權杖簽發服務 Auth-Core',
      'Kubernetes HPA 自動彈性伸縮池',
      '邊緣節點 CDN 靜態快取層',
      '分散式追蹤與遙測聚合管線'
    ],
    regions: ['ap-east-1', 'ap-northeast-1', 'us-west-2', 'eu-central-1', 'ap-southeast-1'],
    codenames: ['Helios', 'Kestrel', 'Vanguard', 'Meridian', 'Stratos', 'Aegis', 'Pulse', 'Cobalt'],
    bottlenecks: [
      '高併發尖峰時段 TCP TIME_WAIT 連線殘留導致短暫連線池排隊',
      '熱點鍵值（Hot Key）過度集中於單一分片引發局部 CPU 飽和',
      '跨可用區同步複製延遲在批次寫入期間出現尾端抖動',
      '反序列化大型 JSON Payload 造成年輕代 GC 暫停時間偏長',
      '上游重試風暴（Retry Storm）未搭配指數退避與熔斷隔離',
      '連線池最大閒置數配置偏低，冷啟動擴容階段頻繁觸發 TLS 交握'
    ],
    mitigations: [
      '導入一致雜湊分片（Consistent Hashing）並啟用本機 L1 TinyLFU 快取緩衝',
      '將核心路徑序列化格式由 JSON 全面遷移至 Protobuf v3 並啟用連線多工',
      '啟用自適應熔斷閥值與 Token Bucket 限流器，將尾端延遲收斂至目標區間',
      '調整 HikariCP 連線生命週期與預熱策略，消除擴容初期的連線抖動',
      '重構批次寫入為非同步 Ring Buffer 管線，降低主執行緒阻塞比例'
    ],
    codeTemplates: [
      (ctx) => ({
        file: `deploy/${ctx.codename.toLowerCase()}-gateway.yaml`,
        lang: 'YAML',
        code: `apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: ${ctx.codename.toLowerCase()}-edge-proxy
  namespace: core-production
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: ${ctx.codename.toLowerCase()}-edge-proxy
  minReplicas: ${randInt(8, 16)}
  maxReplicas: ${randInt(48, 96)}
  metrics:
    - type: Resource
      resource:
        name: cpu
        target:
          type: Utilization
          averageUtilization: ${randInt(58, 72)}
    - type: Pods
      pods:
        metric:
          name: http_request_p99_latency_ms
        target:
          type: AverageValue
          averageValue: "${ctx.p99}m"`
      }),
      (ctx) => ({
        file: `internal/pool/${ctx.codename.toLowerCase()}_balancer.go`,
        lang: 'Go',
        code: `func (p *AdaptivePool) Dispatch(ctx context.Context, req *Envelope) (*Response, error) {
    deadline := time.Now().Add(${randInt(120, 380)} * time.Millisecond)
    ctx, cancel := context.WithDeadline(ctx, deadline)
    defer cancel()

    node := p.ring.PickHealthy(req.PartitionKey, "${ctx.region}")
    if node.Inflight() > ${randInt(320, 780)} {
        p.metrics.IncCircuitShed(node.ID)
        return p.fallback.ServeStale(ctx, req)
    }
    return node.InvokeUnary(ctx, req)
}`
      }),
      (ctx) => ({
        file: `queries/latency_audit_${ctx.region.replace(/-/g, '_')}.sql`,
        lang: 'SQL',
        code: `SELECT
    service_tier,
    COUNT(*) AS total_samples,
    ROUND(PERCENTILE_CONT(0.50) WITHIN GROUP (ORDER BY duration_ms)::numeric, 2) AS p50_ms,
    ROUND(PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY duration_ms)::numeric, 2) AS p95_ms,
    ROUND(PERCENTILE_CONT(0.99) WITHIN GROUP (ORDER BY duration_ms)::numeric, 2) AS p99_ms
FROM telemetry.request_spans
WHERE cluster_region = '${ctx.region}'
  AND recorded_at >= NOW() - INTERVAL '6 hours'
  AND status_code < 500
GROUP BY service_tier
HAVING PERCENTILE_CONT(0.99) WITHIN GROUP (ORDER BY duration_ms) > ${ctx.p99};`
      }),
      (ctx) => ({
        file: `monitoring/prometheus_rules_${ctx.codename.toLowerCase()}.promql`,
        lang: 'PromQL',
        code: `# ${ctx.codename} Error Budget Burn Rate (${ctx.region})
sum(rate(http_requests_total{cluster="${ctx.region}",code=~"5.."}[5m]))
/
sum(rate(http_requests_total{cluster="${ctx.region}"}[5m]))
  > (14.4 * (1 - 0.${randInt(9990, 9998)}))`
      })
    ]
  };

  const BI_POOLS = {
    topics: [
      '全通路轉換漏斗與結帳流失診斷',
      '亞太核心市場次月留存與 LTV 追蹤',
      '付費獲客渠道 CAC 與 ROAS 效能對照',
      '會員分層復購頻率與客單價結構剖析',
      '行動端 App 啟動至首次下單路徑稽核',
      '促銷檔期優惠券核銷率與毛利影響評估',
      'CRM 自動化召回旅程點擊與轉化報告',
      '高價值客群流失預警與留存干預結果'
    ],
    channels: [
      '有機搜尋 (Organic SEO)',
      '品牌關鍵字廣告 (SEM)',
      '行動端推播喚醒 (App Push)',
      '社群再行銷受眾 (Retargeting)',
      '合作夥伴導流 (Affiliate)',
      '電子報會員專刊 (EDM)'
    ],
    insights: [
      '本週行動端結帳頁載入耗時縮短 310ms 後，由「購物車至付款完成」的關鍵轉化率顯著回升 2.4 個百分點，顯示前端效能優化對高意圖流量的邊際收益最高。',
      '新客首購後 14 天內完成第二次互動的族群，其 90 天留存率為一般新客的 2.8 倍；建議下週將自動化權益提醒提前至第 5 天觸發。',
      '儘管社群再行銷渠道單次點擊成本微幅上升 4.1%，但因受眾分群排除已購名單，整體 ROAS 仍維持在目標線 3.6x 之上。',
      '稽核發現部分舊版 iOS 客戶端在套用滿額折抵時發生重複驗證延遲，已同步立案由產品工程團隊於下個 Hotfix 窗口修復。'
    ],
    audits: [
      'GA4 與內部資料倉儲訂單金額對帳差異率為 0.14%，低於 0.5% 稽核紅線。',
      '跨裝置歸因模型已切換至 Data-Driven 權重，歷史基線重算完成。',
      '排除異常爬蟲與內部測試帳號流量共 18,420 筆，確保漏斗分母純淨度。',
      '偵測到週末晚間 21:00–22:30 支付閘道超時比率略升至 0.62%，已通知金流窗口追蹤。',
      '各區域稅後毛利率計算口徑與財務月結報表保持完全一致。'
    ]
  };

  const LOG_POOLS = {
    services: [
      'ingress-envoy-07',
      'auth-edge-03',
      'order-worker-12',
      'billing-sync-04',
      'cache-shard-02',
      'ledger-writer-09',
      'search-indexer-05',
      'notify-dispatch-11'
    ],
    infoMsgs: [
      () => `grpc.Unary handled method=/v2.OrderService/Commit status=OK rtt=${randFloat(4.1, 38.6)}ms pool_active=${randInt(14, 62)}/128`,
      () => `cache.Lookup hit_ratio=${randFloat(96.2, 99.7, 2)}% keyspace=session_v4 evictions=0 shard=${randInt(0, 15)}`,
      () => `db.ReplicaSync lag_bytes=${randInt(0, 4096)} apply_ms=${randFloat(0.6, 5.4)}ms wal_lsn=0/${randHex(8).toUpperCase()}`,
      () => `http.Ingress 200 OK path=/api/v3/catalog/query bytes=${randInt(1240, 48200)} upstream_ms=${randFloat(6.2, 44.0)}ms`,
      () => `kafka.Consumer committed partition=${randInt(0, 23)} offset=${randInt(4800000, 9920000)} lag=${randInt(0, 18)} batch=${randInt(64, 512)}`,
      () => `tls.SessionTicket rotated key_id=kid_${randHex(6)} cipher=TLS_AES_256_GCM_SHA384 handshake_ms=${randFloat(1.8, 7.5)}ms`,
      () => `runtime.GC pause_ns=${randInt(140000, 890000)} heap_live_mb=${randInt(412, 1280)} goroutines=${randInt(180, 740)}`
    ],
    warnMsgs: [
      () => `upstream.Retry attempt=2/3 target=billing-core-02 err="deadline_exceeded" backoff_ms=${randInt(80, 240)} trace_id=${randHex(12)}`,
      () => `pool.Saturation active_conns=${randInt(108, 124)}/128 wait_queue=${randInt(4, 19)} region=ap-east-1`,
      () => `ratelimit.SoftThrottle tenant=ent_${randInt(102, 899)} burst=${randInt(420, 980)}/s action=defer_50ms`,
      () => `cache.SlowCommand cmd=HGETALL key=org_acl_${randInt(10, 99)} duration_ms=${randFloat(42.0, 118.5)}ms`
    ],
    traceMsgs: [
      () => `span.Export flushed=${randInt(128, 512)} collector=otel-gw-01:4317 compression=zstd ratio=${randFloat(3.1, 5.8)}x`,
      () => `mesh.HealthCheck probe=liveness endpoint=10.24.${randInt(1, 30)}.${randInt(10, 240)}:8080 rtt=${randFloat(0.4, 2.9)}ms`
    ]
  };

  // --------------------------------------------------------------------------
  // Procedural Section Builders
  // --------------------------------------------------------------------------
  function buildArchitectureSection() {
    const num = nextChapterNum();
    const service = pick(ARCH_POOLS.services);
    const region = pick(ARCH_POOLS.regions);
    const codename = pick(ARCH_POOLS.codenames);
    const ticket = `INFRA-${randInt(4100, 6899)}`;
    const p50 = randFloat(6.4, 18.9);
    const p95 = randFloat(22.0, 58.4);
    const p99 = randFloat(38.0, 96.5);
    const qps = randInt(12400, 68500).toLocaleString();
    const sla = randFloat(99.96, 99.998, 3);
    const errRate = randFloat(0.002, 0.038, 3);
    const bottleneck = pick(ARCH_POOLS.bottlenecks);
    const mitigation = pick(ARCH_POOLS.mitigations);
    const codeSpec = pick(ARCH_POOLS.codeTemplates)({ codename, region, p99 });

    const sep = /[A-Za-z0-9]$/.test(service) ? ' ' : '';
    const title = `${num} ${service}${sep}效能分析與調優`;
    const html = `
      <div class="section-kicker">
        <span class="section-tag">${ticket}</span>
        <span>Cluster: ${region}</span>
        <span>Project ${codename}</span>
      </div>
      <h2>${escapeHtml(title)}</h2>
      <p>
        針對 <strong>${escapeHtml(service)}</strong> 在 <code>${region}</code> 區域於 Q4 壓力基準測試期間的遙測樣本進行剖析，
        系統在平均吞吐量 <strong>${qps} QPS</strong> 下維持穩定運行，但觀測到 ${escapeHtml(bottleneck)}。
        透過全鏈路分散式追蹤採樣比對，該現象在尖峰 15 分鐘窗口內佔整體尾端延遲成因的 <strong>${randInt(34, 68)}%</strong>。
      </p>
      <div class="metric-strip">
        <div class="metric-cell">
          <div class="metric-label">P50 Latency</div>
          <div class="metric-value">${p50} ms</div>
          <div class="metric-delta delta-up">-${randFloat(4.2, 14.8)}% vs Q3</div>
        </div>
        <div class="metric-cell">
          <div class="metric-label">P95 Latency</div>
          <div class="metric-value">${p95} ms</div>
          <div class="metric-delta delta-up">-${randFloat(2.1, 11.4)}% vs Q3</div>
        </div>
        <div class="metric-cell">
          <div class="metric-label">P99 Tail Latency</div>
          <div class="metric-value">${p99} ms</div>
          <div class="metric-delta ${Number(p99) > 78 ? 'delta-warn' : 'delta-up'}">${Number(p99) > 78 ? '需持續追蹤' : '符合 SLO 目標'}</div>
        </div>
        <div class="metric-cell">
          <div class="metric-label">Peak Throughput</div>
          <div class="metric-value">${qps}</div>
          <div class="metric-delta">req / sec</div>
        </div>
      </div>
      <h3>架構改善方案與配置基準</h3>
      <p>
        評估三組壓測對照組後，最終決議${escapeHtml(mitigation)}。
        新版本於灰度叢集驗證 72 小時期間，CPU 尖峰使用率由 <strong>${randInt(74, 88)}%</strong> 降至 <strong>${randInt(46, 61)}%</strong>，
        且未觀察到任何下游連線池耗盡事件。以下為核定上線的核心組態與查詢基準：
      </p>
      <div class="code-block-wrap">
        <div class="code-block-head">
          <span>${escapeHtml(codeSpec.file)}</span>
          <span>${escapeHtml(codeSpec.lang)}</span>
        </div>
        <pre><code>${escapeHtml(codeSpec.code)}</code></pre>
      </div>
      <h3>SLA 可用性與合規檢核項目</h3>
      <ul class="sla-list">
        <li>
          <span>核心服務月度可用性（目標 ≥ 99.95%）</span>
          <span><strong>${sla}%</strong> <span class="pill pill-pass">PASS</span></span>
        </li>
        <li>
          <span>5xx 系統異常錯誤率（目標 &lt; 0.05%）</span>
          <span><strong>${errRate}%</strong> <span class="pill pill-pass">PASS</span></span>
        </li>
        <li>
          <span>跨可用區故障自動切換 RTO（目標 ≤ 30s）</span>
          <span><strong>${randFloat(8.2, 22.6)}s</strong> <span class="pill pill-info">VERIFIED</span></span>
        </li>
      </ul>
    `;

    return { title, html };
  }

  function buildBiSection() {
    const num = nextChapterNum();
    const topic = pick(BI_POOLS.topics);
    const weekNum = randInt(44, 51);
    const title = `${num} W${weekNum} ${topic}`;

    const rows = [];
    const usedChannels = BI_POOLS.channels.slice(0, 4);
    for (let i = 0; i < usedChannels.length; i++) {
      const ch = usedChannels[(i + state.sectionCounter) % BI_POOLS.channels.length];
      const sessions = randInt(42000, 285000);
      const conv = Number(randFloat(2.1, 8.9, 2));
      const target = Number((conv + Number(randFloat(-0.6, 0.5, 2))).toFixed(2));
      const wow = Number(randFloat(-2.4, 6.8, 1));
      const pass = conv >= target;
      rows.push(`
        <tr>
          <td>${escapeHtml(ch)}</td>
          <td class="num-col">${sessions.toLocaleString()}</td>
          <td class="num-col">${conv.toFixed(2)}%</td>
          <td class="num-col">${target.toFixed(2)}%</td>
          <td class="num-col ${wow >= 0 ? 'delta-up' : 'delta-warn'}">${wow >= 0 ? '+' : ''}${wow.toFixed(1)}%</td>
          <td><span class="pill ${pass ? 'pill-pass' : 'pill-warn'}">${pass ? '達標' : '觀察中'}</span></td>
        </tr>
      `);
    }

    const totalGmv = randInt(1840, 4620);
    const arpu = randInt(1280, 3490);
    const retention = randFloat(61.5, 78.4);
    const insight = pick(BI_POOLS.insights);
    const audit1 = BI_POOLS.audits[state.sectionCounter % BI_POOLS.audits.length];
    const audit2 = BI_POOLS.audits[(state.sectionCounter + 2) % BI_POOLS.audits.length];
    const auditWarn = BI_POOLS.audits[3];

    const html = `
      <div class="section-kicker">
        <span class="section-tag">BI-W${weekNum}</span>
        <span>Region: APAC Consolidated</span>
        <span>Currency: NTD</span>
      </div>
      <h2>${escapeHtml(title)}</h2>
      <p>
        本週整體交易總額（GMV）達 <strong>NT$ ${totalGmv.toLocaleString()} 萬</strong>，較前一週成長 <strong>+${randFloat(1.4, 7.9)}%</strong>；
        活躍付費會員平均貢獻值（ARPU）維持於 <strong>NT$ ${arpu.toLocaleString()}</strong>，30 天留存率為 <strong>${retention}%</strong>。
        各主要流量入口於漏斗中段（商品瀏覽 → 加入購物車 → 完成結帳）之轉化效率彙整如下表：
      </p>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>流量渠道 / 分群</th>
              <th class="num-col">有效工作階段</th>
              <th class="num-col">實際轉換率</th>
              <th class="num-col">KPI 目標</th>
              <th class="num-col">週環比 (WoW)</th>
              <th>達成狀態</th>
            </tr>
          </thead>
          <tbody>
            ${rows.join('')}
          </tbody>
        </table>
      </div>
      <h3>重點洞察與決策建議</h3>
      <blockquote>
        <p>${escapeHtml(insight)}</p>
      </blockquote>
      <h3>資料品質與異常稽核清單</h3>
      <ul class="audit-list">
        <li>${escapeHtml(audit1)}</li>
        <li>${escapeHtml(audit2)}</li>
        <li class="audit-warn">${escapeHtml(auditWarn)}</li>
      </ul>
    `;

    return { title, html };
  }

  function buildLogsSection() {
    const batchId = String(state.sectionCounter + 1).padStart(4, '0');
    const shard = `shard-${String(randInt(1, 12)).padStart(2, '0')}`;
    const startMs = state.logTimeCursor;
    const lineCount = randInt(12, 16);
    const lines = [];

    for (let i = 0; i < lineCount; i++) {
      state.logTimeCursor += randInt(180, 1450);
      const ts = formatIsoShort(state.logTimeCursor);
      const svc = pick(LOG_POOLS.services);
      const r = Math.random();
      let lvl = 'INFO';
      let lvlClass = 'log-lvl-info';
      let msg = '';

      if (r < 0.76) {
        lvl = 'INFO';
        lvlClass = 'log-lvl-info';
        msg = pick(LOG_POOLS.infoMsgs)();
      } else if (r < 0.91) {
        lvl = 'WARN';
        lvlClass = 'log-lvl-warn';
        msg = pick(LOG_POOLS.warnMsgs)();
      } else {
        lvl = 'TRACE';
        lvlClass = 'log-lvl-trace';
        msg = pick(LOG_POOLS.traceMsgs)();
      }

      lines.push(
        `<div class="log-line">` +
          `<span class="log-ts">${ts}</span>` +
          `<span class="log-lvl ${lvlClass}">[${lvl}]</span>` +
          `<span class="log-svc">${svc}</span>` +
          `<span class="log-msg">${escapeHtml(msg)}</span>` +
        `</div>`
      );
    }

    const windowLabel = formatIsoShort(startMs).slice(11, 19);
    const title = `#${batchId} ${windowLabel} [${shard}]`;
    const html = `
      <h2>STREAM WINDOW ${escapeHtml(title)} · prod-ap-east-1</h2>
      <div class="log-stream">
        ${lines.join('')}
      </div>
    `;

    return { title, html };
  }

  // --------------------------------------------------------------------------
  // Zero-Dependency Markdown & Plain-Text Parser (Custom Loop Mode)
  // --------------------------------------------------------------------------
  function formatInlineMarkdown(rawText) {
    let text = escapeHtml(rawText);
    // Inline code first using placeholder tokens so bold/italic won't touch code
    const codeTokens = [];
    text = text.replace(/`([^`]+)`/g, (_, code) => {
      const idx = codeTokens.length;
      codeTokens.push(`<code>${code}</code>`);
      return `\u0000CODE${idx}\u0000`;
    });
    // Bold **text**
    text = text.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    // Italic *text*
    text = text.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');
    // Restore inline code
    text = text.replace(/\u0000CODE(\d+)\u0000/g, (_, idx) => codeTokens[Number(idx)]);
    return text;
  }

  function looksLikeMarkdown(text, fileName = '') {
    if (/\.md$/i.test(fileName)) return true;
    if (/\.txt$/i.test(fileName)) return false;
    return /(^#{1,4}\s|^```|^>\s|^[-*+]\s|^\d+\.\s|\*\*[^*]+\*\*)/m.test(text);
  }

  function parseCustomTextToChunks(rawText, fileName = '') {
    const normalized = rawText.replace(/\r\n?/g, '\n').trim();
    if (!normalized) return [];

    const isMd = looksLikeMarkdown(normalized, fileName);
    const blocks = [];

    if (!isMd) {
      // Plain text mode: split by blank lines or single newlines into clean <p> blocks
      const lines = normalized.split('\n');
      let buffer = [];
      const flushPara = () => {
        const joined = buffer.join('\n').trim();
        if (joined) {
          // If the user pasted a novel with single newlines per paragraph, render each line as <p>
          const parts = joined.split('\n').map((l) => l.trim()).filter(Boolean);
          for (const part of parts) {
            blocks.push({
              type: 'p',
              text: part,
              html: `<p>${escapeHtml(part)}</p>`
            });
          }
        }
        buffer = [];
      };

      for (const line of lines) {
        if (!line.trim()) {
          flushPara();
        } else {
          buffer.push(line);
        }
      }
      flushPara();
    } else {
      // Lightweight zero-dependency Markdown parser
      const lines = normalized.split('\n');
      let i = 0;

      while (i < lines.length) {
        const line = lines[i];

        // Blank line
        if (!line.trim()) {
          i += 1;
          continue;
        }

        // Fenced code block ```
        const fenceMatch = line.match(/^```(\w*)\s*$/);
        if (fenceMatch) {
          const lang = fenceMatch[1] || 'text';
          const codeLines = [];
          i += 1;
          while (i < lines.length && !/^```\s*$/.test(lines[i])) {
            codeLines.push(lines[i]);
            i += 1;
          }
          i += 1; // consume closing ```
          blocks.push({
            type: 'code',
            html: `<div class="code-block-wrap"><div class="code-block-head"><span>snippet</span><span>${escapeHtml(lang)}</span></div><pre><code>${escapeHtml(codeLines.join('\n'))}</code></pre></div>`
          });
          continue;
        }

        // Heading # ~ ####
        const headMatch = line.match(/^(#{1,4})\s+(.+)$/);
        if (headMatch) {
          const level = Math.min(4, Math.max(2, headMatch[1].length + 1)); // render as h2-h4 inside section
          const rawHeading = headMatch[2].trim();
          blocks.push({
            type: 'heading',
            level: headMatch[1].length,
            title: rawHeading,
            html: `<h${level}>${formatInlineMarkdown(rawHeading)}</h${level}>`
          });
          i += 1;
          continue;
        }

        // Horizontal rule
        if (/^(-{3,}|\*{3,}|_{3,})\s*$/.test(line.trim())) {
          blocks.push({ type: 'hr', html: '<hr>' });
          i += 1;
          continue;
        }

        // Blockquote
        if (/^>\s?/.test(line)) {
          const quoteLines = [];
          while (i < lines.length && /^>\s?/.test(lines[i])) {
            quoteLines.push(lines[i].replace(/^>\s?/, ''));
            i += 1;
          }
          blocks.push({
            type: 'quote',
            html: `<blockquote><p>${formatInlineMarkdown(quoteLines.join(' '))}</p></blockquote>`
          });
          continue;
        }

        // Unordered list
        if (/^\s*[-*+]\s+/.test(line)) {
          const items = [];
          while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
            items.push(`<li>${formatInlineMarkdown(lines[i].replace(/^\s*[-*+]\s+/, ''))}</li>`);
            i += 1;
          }
          blocks.push({ type: 'ul', html: `<ul>${items.join('')}</ul>` });
          continue;
        }

        // Ordered list
        if (/^\s*\d+\.\s+/.test(line)) {
          const items = [];
          while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
            items.push(`<li>${formatInlineMarkdown(lines[i].replace(/^\s*\d+\.\s+/, ''))}</li>`);
            i += 1;
          }
          blocks.push({ type: 'ol', html: `<ol>${items.join('')}</ol>` });
          continue;
        }

        // Markdown Table (header | sep | rows)
        if (
          line.includes('|') &&
          i + 1 < lines.length &&
          /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])
        ) {
          const parseRow = (r) =>
            r
              .trim()
              .replace(/^\|/, '')
              .replace(/\|$/, '')
              .split('|')
              .map((cell) => cell.trim());

          const headers = parseRow(line);
          i += 2; // skip header & separator
          const bodyRows = [];
          while (i < lines.length && lines[i].includes('|') && lines[i].trim()) {
            bodyRows.push(parseRow(lines[i]));
            i += 1;
          }
          const thHtml = headers.map((h) => `<th>${formatInlineMarkdown(h)}</th>`).join('');
          const trHtml = bodyRows
            .map(
              (row) =>
                `<tr>${row.map((cell) => `<td>${formatInlineMarkdown(cell)}</td>`).join('')}</tr>`
            )
            .join('');
          blocks.push({
            type: 'table',
            html: `<div class="table-wrap"><table><thead><tr>${thHtml}</tr></thead><tbody>${trHtml}</tbody></table></div>`
          });
          continue;
        }

        // Normal paragraph
        const paraLines = [];
        while (
          i < lines.length &&
          lines[i].trim() &&
          !/^(#{1,4}\s|```|>\s?|\s*[-*+]\s+|\s*\d+\.\s+|(-{3,}|\*{3,})\s*$)/.test(lines[i])
        ) {
          paraLines.push(lines[i].trim());
          i += 1;
        }
        if (paraLines.length) {
          const joined = paraLines.join(' ');
          blocks.push({
            type: 'p',
            text: joined,
            html: `<p>${formatInlineMarkdown(joined)}</p>`
          });
        }
      }
    }

    // Group parsed blocks into chunks for seamless infinite looping & DOM pruning
    const chunks = [];
    let currentBlocks = [];
    let currentTitle = '';

    const flushChunk = () => {
      if (!currentBlocks.length) return;
      const idx = chunks.length + 1;
      const fallbackTitle = `段落 ${String(idx).padStart(2, '0')}`;
      chunks.push({
        title: currentTitle || fallbackTitle,
        html: currentBlocks.map((b) => b.html).join('\n')
      });
      currentBlocks = [];
      currentTitle = '';
    };

    for (const block of blocks) {
      if (block.type === 'heading' && block.level <= 2 && currentBlocks.length > 0) {
        flushChunk();
      }
      if (block.type === 'heading' && !currentTitle) {
        currentTitle = block.title;
      }
      currentBlocks.push(block);

      if (currentBlocks.length >= CONFIG.CHUNK_BLOCK_LIMIT) {
        flushChunk();
      }
    }
    flushChunk();

    return chunks;
  }

  function buildNextCustomSection() {
    if (!state.customChunks.length) {
      return buildArchitectureSection();
    }
    const chunk = state.customChunks[state.customCursor];
    state.customCursor = (state.customCursor + 1) % state.customChunks.length;
    return {
      title: chunk.title,
      html: chunk.html
    };
  }

  // --------------------------------------------------------------------------
  // Content Appending & DOM Pruning (<= 25 Sections, Zero Scroll Jump)
  // --------------------------------------------------------------------------
  function createSectionElement() {
    let data;
    if (state.mode === 'bi') {
      data = buildBiSection();
    } else if (state.mode === 'logs') {
      data = buildLogsSection();
    } else if (state.mode === 'custom' && state.customChunks.length > 0) {
      data = buildNextCustomSection();
    } else {
      data = buildArchitectureSection();
    }

    state.sectionCounter += 1;
    const section = document.createElement('section');
    section.className = 'doc-section';
    section.dataset.sectionId = `sec-${state.sectionCounter}`;
    section.dataset.title = data.title;
    section.innerHTML = data.html;
    return section;
  }

  function appendSection() {
    const section = createSectionElement();
    dom.docContent.appendChild(section);
  }

  function ensureEnoughContent() {
    // Always maintain enough runway below current viewport
    let safety = 0;
    while (
      safety < 8 &&
      window.scrollY + window.innerHeight + CONFIG.PREFETCH_MARGIN_PX >=
        document.documentElement.scrollHeight
    ) {
      appendSection();
      safety += 1;
    }
    pruneOldSections();
    updateTelemetry();
  }

  function pruneOldSections() {
    let pruned = false;
    while (dom.docContent.children.length > CONFIG.MAX_SECTIONS) {
      const first = dom.docContent.firstElementChild;
      const second = first ? first.nextElementSibling : null;
      if (!first || !second) break;

      // Only prune once fully scrolled above the viewport
      const firstRect = first.getBoundingClientRect();
      if (firstRect.bottom > -80) break;

      const beforeTop = second.getBoundingClientRect().top;
      first.remove();
      const afterTop = second.getBoundingClientRect().top;
      const shift = afterTop - beforeTop;

      if (Math.abs(shift) > 0.5) {
        window.scrollBy(0, shift);
      }
      pruned = true;
    }

    if (pruned) {
      scheduleTocUpdate();
    }
  }

  function resetDocumentStream() {
    state.sectionCounter = 0;
    state.chapterMajor = 1;
    state.chapterMinor = 0;
    state.customCursor = 0;
    state.lastTocSignature = '';
    dom.docContent.innerHTML = '';

    for (let i = 0; i < CONFIG.INITIAL_SECTIONS; i++) {
      appendSection();
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
    updateTOC();
    updateTelemetry();
  }

  // --------------------------------------------------------------------------
  // Dynamic Fake TOC (5 preceding + current + 5 following)
  // --------------------------------------------------------------------------
  function updateTOC() {
    const sections = Array.from(dom.docContent.children);
    if (!sections.length) {
      dom.tocList.innerHTML = '';
      return;
    }

    const focalY = window.innerHeight * 0.28;
    let activeIdx = 0;
    for (let i = 0; i < sections.length; i++) {
      const rect = sections[i].getBoundingClientRect();
      if (rect.top <= focalY) {
        activeIdx = i;
      } else {
        break;
      }
    }

    const start = Math.max(0, activeIdx - 5);
    const end = Math.min(sections.length, activeIdx + 6);
    const windowSections = sections.slice(start, end);
    const activeId = sections[activeIdx].dataset.sectionId;

    const signature = `${activeId}|${windowSections.map((s) => s.dataset.sectionId).join(',')}`;
    if (signature === state.lastTocSignature) return;
    state.lastTocSignature = signature;

    const frag = document.createDocumentFragment();
    for (const sec of windowSections) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'toc-item' + (sec.dataset.sectionId === activeId ? ' active' : '');
      btn.textContent = sec.dataset.title || '章節';
      btn.title = sec.dataset.title || '';
      btn.addEventListener('click', () => {
        triggerManualOverride();
        const top = sec.getBoundingClientRect().top + window.scrollY - 64;
        window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
      });
      frag.appendChild(btn);
    }

    dom.tocList.innerHTML = '';
    dom.tocList.appendChild(frag);
  }

  function scheduleTocUpdate() {
    if (state.tocRafScheduled) return;
    state.tocRafScheduled = true;
    requestAnimationFrame(() => {
      state.tocRafScheduled = false;
      updateTOC();
    });
  }

  // --------------------------------------------------------------------------
  // Auto-Highlight Micro-Interaction (PAUSED_THINKING)
  // --------------------------------------------------------------------------
  function applyAutoHighlight() {
    if (!state.autoHighlight) return;

    // Limit active highlights so page remains natural
    const existing = dom.docContent.querySelectorAll('.fake-highlight');
    if (existing.length > 6) {
      const oldest = existing[0];
      const parent = oldest.parentNode;
      if (parent) {
        parent.replaceChild(document.createTextNode(oldest.textContent || ''), oldest);
        parent.normalize();
      }
    }

    const viewTop = window.innerHeight * 0.18;
    const viewBottom = window.innerHeight * 0.78;
    const selector = state.mode === 'logs' ? '.log-msg' : 'p, li, td';
    const candidates = Array.from(dom.docContent.querySelectorAll(selector)).filter((el) => {
      if (el.querySelector('.fake-highlight')) return false;
      const text = (el.textContent || '').trim();
      if (text.length < 14) return false;
      const rect = el.getBoundingClientRect();
      return rect.top >= viewTop && rect.bottom <= viewBottom && rect.height > 0;
    });

    if (!candidates.length) return;

    // Prefer lines containing digits/metrics
    const metricCandidates = candidates.filter((el) => /\d/.test(el.textContent || ''));
    const target = metricCandidates.length ? pick(metricCandidates) : pick(candidates);

    // Find a suitable direct text node to wrap cleanly
    const walker = document.createTreeWalker(target, NodeFilter.SHOW_TEXT);
    const textNodes = [];
    let node;
    while ((node = walker.nextNode())) {
      if ((node.nodeValue || '').trim().length >= 10) {
        textNodes.push(node);
      }
    }
    if (!textNodes.length) return;

    const chosenNode =
      textNodes.find((n) => /\d/.test(n.nodeValue || '')) || pick(textNodes);
    const raw = chosenNode.nodeValue || '';

    // Highlight a natural clause (10 to 46 chars)
    const sentences = raw.split(/([，。；、,.])/);
    let bestStart = 0;
    let bestLen = Math.min(raw.length, randInt(16, 38));

    // Try matching a sentence segment containing numbers or key terms
    let offset = 0;
    for (let i = 0; i < sentences.length; i += 2) {
      const seg = sentences[i] || '';
      const trimmed = seg.trim();
      if (trimmed.length >= 10 && trimmed.length <= 54) {
        const leadingSpace = seg.indexOf(trimmed);
        bestStart = offset + Math.max(0, leadingSpace);
        bestLen = trimmed.length;
        if (/\d/.test(trimmed)) break;
      }
      offset += seg.length + (sentences[i + 1] ? sentences[i + 1].length : 0);
    }

    const before = raw.slice(0, bestStart);
    const middle = raw.slice(bestStart, bestStart + bestLen);
    const after = raw.slice(bestStart + bestLen);
    if (!middle.trim()) return;

    const span = document.createElement('span');
    span.className = 'fake-highlight';
    span.textContent = middle;

    const frag = document.createDocumentFragment();
    if (before) frag.appendChild(document.createTextNode(before));
    frag.appendChild(span);
    if (after) frag.appendChild(document.createTextNode(after));

    chosenNode.parentNode.replaceChild(frag, chosenNode);
  }

  // --------------------------------------------------------------------------
  // Human-like Scroll Engine (Finite State Machine)
  // --------------------------------------------------------------------------
  function clearScrollTimers() {
    if (state.tickTimer !== null) {
      clearTimeout(state.tickTimer);
      state.tickTimer = null;
    }
    if (state.stateTimer !== null) {
      clearTimeout(state.stateTimer);
      state.stateTimer = null;
    }
  }

  function setEngineState(nextState) {
    state.engineState = nextState;
    updateStatusIndicators();

    if (
      nextState === STATES.READING ||
      nextState === STATES.PAUSED_THINKING ||
      nextState === STATES.RE_READING
    ) {
      requestWakeLock();
    } else if (nextState === STATES.FROZEN) {
      releaseWakeLock();
    }
  }

  function scheduleReadingTick() {
    clearScrollTimers();
    if (state.engineState !== STATES.READING || state.bossActive) return;

    const interval = randInt(CONFIG.TICK_MIN_MS, CONFIG.TICK_MAX_MS);
    state.tickTimer = setTimeout(() => {
      if (state.engineState !== STATES.READING || state.bossActive) return;

      // Subpixel-accurate organic scroll step
      const rawStep =
        (CONFIG.STEP_MIN_PX + Math.random() * (CONFIG.STEP_MAX_PX - CONFIG.STEP_MIN_PX)) *
        state.speed;
      state.scrollAccumulator += rawStep;
      const wholePx = Math.floor(state.scrollAccumulator);

      if (wholePx >= 1) {
        state.scrollAccumulator -= wholePx;
        window.scrollBy(0, wholePx);
      }

      ensureEnoughContent();
      scheduleTocUpdate();

      // State transition check on natural reading decision cadence
      state.decisionElapsedMs += interval;
      if (state.decisionElapsedMs >= CONFIG.DECISION_INTERVAL_MS) {
        state.decisionElapsedMs = 0;
        const roll = Math.random();
        if (roll < CONFIG.PROB_PAUSE) {
          enterPausedThinking();
          return;
        }
        if (roll < CONFIG.PROB_PAUSE + CONFIG.PROB_REREAD && window.scrollY > 160) {
          enterReReading();
          return;
        }
      }

      scheduleReadingTick();
    }, interval);
  }

  function enterReading() {
    clearScrollTimers();
    if (state.manualResumeTimer !== null) {
      clearTimeout(state.manualResumeTimer);
      state.manualResumeTimer = null;
    }
    state.decisionElapsedMs = 0;
    setEngineState(STATES.READING);
    scheduleReadingTick();
  }

  function enterPausedThinking() {
    clearScrollTimers();
    setEngineState(STATES.PAUSED_THINKING);

    if (Math.random() < CONFIG.PROB_HIGHLIGHT_ON_PAUSE) {
      applyAutoHighlight();
    }

    const duration = randInt(CONFIG.PAUSE_MIN_MS, CONFIG.PAUSE_MAX_MS);
    state.stateTimer = setTimeout(() => {
      if (state.engineState === STATES.PAUSED_THINKING && !state.bossActive) {
        enterReading();
      }
    }, duration);
  }

  function enterReReading() {
    clearScrollTimers();
    setEngineState(STATES.RE_READING);

    const scrollBackPx = randInt(CONFIG.REREAD_MIN_PX, CONFIG.REREAD_MAX_PX);
    window.scrollBy({ top: -scrollBackPx, behavior: 'smooth' });

    const duration = randInt(CONFIG.REREAD_MIN_MS, CONFIG.REREAD_MAX_MS);
    state.stateTimer = setTimeout(() => {
      if (state.engineState === STATES.RE_READING && !state.bossActive) {
        enterReading();
      }
    }, duration);
  }

  function triggerManualOverride() {
    if (state.bossActive || state.engineState === STATES.FROZEN) return;

    clearScrollTimers();
    if (state.engineState !== STATES.MANUAL_OVERRIDE) {
      setEngineState(STATES.MANUAL_OVERRIDE);
    }

    if (state.manualResumeTimer !== null) {
      clearTimeout(state.manualResumeTimer);
    }

    state.manualResumeTimer = setTimeout(() => {
      state.manualResumeTimer = null;
      if (state.engineState === STATES.MANUAL_OVERRIDE && !state.bossActive) {
        enterReading();
      }
    }, CONFIG.MANUAL_RESUME_MS);
  }

  function enterFrozen() {
    clearScrollTimers();
    if (state.manualResumeTimer !== null) {
      clearTimeout(state.manualResumeTimer);
      state.manualResumeTimer = null;
    }
    setEngineState(STATES.FROZEN);
  }

  function toggleFreeze() {
    if (state.bossActive) return;
    if (state.engineState === STATES.FROZEN) {
      enterReading();
    } else {
      enterFrozen();
    }
  }

  // --------------------------------------------------------------------------
  // Screen Wake Lock API (with visibilitychange auto-recovery)
  // --------------------------------------------------------------------------
  async function requestWakeLock() {
    if (state.bossActive || state.engineState === STATES.FROZEN) return;
    if (document.visibilityState !== 'visible') return;
    if (!('wakeLock' in navigator)) {
      state.wakeLockStatus = '不支援';
      updateTelemetry();
      return;
    }
    if (state.wakeLockSentinel) return;

    try {
      const sentinel = await navigator.wakeLock.request('screen');
      state.wakeLockSentinel = sentinel;
      state.wakeLockStatus = '已鎖定常亮';
      sentinel.addEventListener('release', () => {
        state.wakeLockSentinel = null;
        if (state.engineState === STATES.FROZEN || state.bossActive) {
          state.wakeLockStatus = '已釋放';
        } else {
          state.wakeLockStatus = '待重新鎖定';
        }
        updateTelemetry();
      });
      updateTelemetry();
    } catch {
      state.wakeLockStatus = '待互動啟用';
      updateTelemetry();
    }
  }

  async function releaseWakeLock() {
    if (!state.wakeLockSentinel) return;
    try {
      await state.wakeLockSentinel.release();
    } catch {
      // Ignore release race conditions
    }
    state.wakeLockSentinel = null;
    state.wakeLockStatus = '已釋放';
    updateTelemetry();
  }

  document.addEventListener('visibilitychange', () => {
    if (
      document.visibilityState === 'visible' &&
      !state.bossActive &&
      state.engineState !== STATES.FROZEN
    ) {
      requestWakeLock();
    }
  });

  // --------------------------------------------------------------------------
  // Theme & Mode Switching
  // --------------------------------------------------------------------------
  function applyModeChrome(modeKey) {
    const meta = THEME_META[modeKey] || THEME_META.architecture;
    dom.html.setAttribute('data-theme', meta.htmlTheme);

    if (!state.bossActive) {
      document.title =
        modeKey === 'custom' && state.customFileName
          ? `${state.customFileName} - 內部文件`
          : meta.pageTitle;
    }

    const crumbs =
      modeKey === 'custom' && state.customFileName
        ? ['Workspace', 'Documents', state.customFileName]
        : meta.breadcrumbs;

    dom.topbarBreadcrumb.innerHTML =
      `<span class="crumb-space">${escapeHtml(crumbs[0])}</span>` +
      `<span class="crumb-sep">/</span>` +
      `<span class="crumb-space">${escapeHtml(crumbs[1])}</span>` +
      `<span class="crumb-sep">/</span>` +
      `<span class="crumb-current">${escapeHtml(crumbs[2])}</span>`;

    dom.topbarBadge.textContent = meta.badge;
    dom.topbarUpdated.textContent = meta.updated;
    dom.tocLabel.textContent = meta.tocLabel;
    dom.docHeroEyebrow.textContent = meta.eyebrow;
    dom.docHeroTitle.textContent =
      modeKey === 'custom' && state.customFileName ? state.customFileName : meta.heroTitle;

    dom.docHeroMeta.innerHTML = meta.heroMeta
      .map((item) => `<span>${escapeHtml(item)}</span>`)
      .join('');

    // Update theme card active highlight
    dom.themeGrid.querySelectorAll('.theme-card').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mode === modeKey);
    });
  }

  function switchMode(modeKey) {
    if (modeKey === 'custom' && !state.customChunks.length) {
      openDrawer();
      dom.customFeedback.textContent = '請先貼上文字或拖曳 .txt / .md 檔案再切換至此模式。';
      dom.customTextInput.focus();
      return;
    }

    state.mode = modeKey;
    applyModeChrome(modeKey);
    resetDocumentStream();

    if (!state.bossActive && state.engineState !== STATES.FROZEN) {
      enterReading();
    }
  }

  // --------------------------------------------------------------------------
  // Custom Text Loading & Persistence
  // --------------------------------------------------------------------------
  function loadCustomText(rawText, fileName = '') {
    const trimmed = (rawText || '').trim();
    if (!trimmed) {
      dom.customFeedback.textContent = '內容為空，請貼上文字或選擇有效的 .txt / .md 檔案。';
      return false;
    }

    const t0 = performance.now();
    const chunks = parseCustomTextToChunks(trimmed, fileName);
    const elapsed = Math.max(1, Math.round(performance.now() - t0));

    if (!chunks.length) {
      dom.customFeedback.textContent = '無法解析有效段落，請檢查檔案內容。';
      return false;
    }

    state.customRawText = trimmed;
    state.customFileName = fileName || '自訂研讀文件';
    state.customChunks = chunks;
    state.customCursor = 0;

    const kb = (new Blob([trimmed]).size / 1024).toFixed(1);
    dom.customModeSub.textContent = `${state.customFileName} (${chunks.length} 區塊)`;
    dom.customFeedback.textContent = `已載入 ${state.customFileName}（${kb} KB，切分為 ${chunks.length} 個循環區塊，解析耗時 ${elapsed}ms）`;

    if (state.persistCustom) {
      saveCustomToStorage();
    }

    switchMode('custom');
    return true;
  }

  function clearCustomText() {
    state.customRawText = '';
    state.customFileName = '';
    state.customChunks = [];
    state.customCursor = 0;
    dom.customTextInput.value = '';
    dom.customFileInput.value = '';
    dom.customModeSub.textContent = '尚未載入文件';
    dom.customFeedback.textContent = '已清除自訂文本。';
    clearCustomStorage();

    if (state.mode === 'custom') {
      switchMode('architecture');
    }
  }

  function saveCustomToStorage() {
    try {
      localStorage.setItem(CONFIG.STORAGE_KEY_PERSIST, '1');
      if (state.customRawText) {
        localStorage.setItem(CONFIG.STORAGE_KEY_CUSTOM_TEXT, state.customRawText);
        localStorage.setItem(CONFIG.STORAGE_KEY_CUSTOM_NAME, state.customFileName);
      }
    } catch {
      dom.customFeedback.textContent = '檔案容量超過瀏覽器 localStorage 上限，本次僅保留於記憶體中。';
    }
  }

  function clearCustomStorage() {
    try {
      localStorage.removeItem(CONFIG.STORAGE_KEY_PERSIST);
      localStorage.removeItem(CONFIG.STORAGE_KEY_CUSTOM_TEXT);
      localStorage.removeItem(CONFIG.STORAGE_KEY_CUSTOM_NAME);
    } catch {
      // Ignore storage errors in private mode
    }
  }

  function restoreCustomFromStorage() {
    try {
      const enabled = localStorage.getItem(CONFIG.STORAGE_KEY_PERSIST) === '1';
      if (!enabled) return;
      state.persistCustom = true;
      dom.persistCustomToggle.checked = true;
      const savedText = localStorage.getItem(CONFIG.STORAGE_KEY_CUSTOM_TEXT);
      const savedName = localStorage.getItem(CONFIG.STORAGE_KEY_CUSTOM_NAME) || '已記憶本機文件';
      if (savedText) {
        dom.customTextInput.value = savedText;
        const chunks = parseCustomTextToChunks(savedText, savedName);
        if (chunks.length) {
          state.customRawText = savedText;
          state.customFileName = savedName;
          state.customChunks = chunks;
          dom.customModeSub.textContent = `${savedName} (${chunks.length} 區塊)`;
        }
      }
    } catch {
      // Ignore storage errors
    }
  }

  function handleFileImport(file) {
    if (!file) return;
    if (!/\.(txt|md)$/i.test(file.name) && file.type && !file.type.startsWith('text/')) {
      dom.customFeedback.textContent = '僅支援 .txt 或 .md 純文字檔案。';
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      dom.customTextInput.value = content.length > 40000 ? content.slice(0, 40000) + '\n\n...[預覽截斷，完整內容已載入引擎]' : content;
      loadCustomText(content, file.name);
      closeDrawer();
    };
    reader.onerror = () => {
      dom.customFeedback.textContent = '讀取檔案失敗，請重試。';
    };
    reader.readAsText(file, 'utf-8');
  }

  // --------------------------------------------------------------------------
  // Stealth HUD, Settings Panel, Developer Info & Boss Key
  // --------------------------------------------------------------------------
  function renderDeveloperInfo() {
    dom.devProjectName.textContent = DEVELOPER_INFO.projectName;
    dom.devVersion.textContent = DEVELOPER_INFO.version;
    dom.devSubtitle.textContent = DEVELOPER_INFO.subtitle;
    dom.devAuthor.textContent = DEVELOPER_INFO.author;
    dom.devLink.textContent = DEVELOPER_INFO.websiteLabel;
    dom.devLink.href = DEVELOPER_INFO.websiteUrl;
  }

  function updateStatusIndicators() {
    const dot = dom.stealthDot;
    const pill = dom.drawerStatePill;
    dot.classList.remove('state-reading', 'state-manual', 'state-frozen');
    pill.classList.remove('is-manual', 'is-frozen');

    const isAutoScrollEnabled = state.engineState !== STATES.FROZEN;
    dom.autoScrollToggle.checked = isAutoScrollEnabled;

    if (state.engineState === STATES.FROZEN) {
      dot.classList.add('state-frozen');
      pill.classList.add('is-frozen');
      pill.textContent = '已停止';
      dom.autoScrollDesc.textContent = '目前為靜止狀態 · 可按 Space 鍵快速啟動';
      dom.stealthDotIndicator.setAttribute('aria-label', '自動捲動已停止');
    } else if (state.engineState === STATES.MANUAL_OVERRIDE) {
      dot.classList.add('state-manual');
      pill.classList.add('is-manual');
      pill.textContent = '手動暫停 (3.5s後恢復)';
      dom.autoScrollDesc.textContent = '偵測到手動捲動，3.5 秒無操作後自動恢復';
      dom.stealthDotIndicator.setAttribute('aria-label', '手動介入暫停中');
    } else if (state.engineState === STATES.PAUSED_THINKING) {
      dot.classList.add('state-reading');
      pill.textContent = '巡航中 · 停頓思考';
      dom.autoScrollDesc.textContent = '自動捲動啟用中 · 模擬停頓思考';
      dom.stealthDotIndicator.setAttribute('aria-label', '自動捲動巡航中');
    } else if (state.engineState === STATES.RE_READING) {
      dot.classList.add('state-reading');
      pill.textContent = '巡航中 · 回溯重看';
      dom.autoScrollDesc.textContent = '自動捲動啟用中 · 模擬回溯重看';
      dom.stealthDotIndicator.setAttribute('aria-label', '自動捲動巡航中');
    } else {
      dot.classList.add('state-reading');
      pill.textContent = '巡航中';
      dom.autoScrollDesc.textContent = '自動捲動啟用中 · 按 Space 鍵可即時停止';
      dom.stealthDotIndicator.setAttribute('aria-label', '自動捲動巡航中');
    }
  }

  function updateTelemetry() {
    dom.drawerWakeLockStatus.textContent = `防休眠：${state.wakeLockStatus}`;
    dom.drawerDomCount.textContent = `區塊：${dom.docContent.children.length}/${CONFIG.MAX_SECTIONS}`;
  }

  function openDrawer() {
    state.drawerOpen = true;
    dom.drawerBackdrop.classList.add('open');
    dom.settingsDrawer.classList.add('open');
    dom.drawerBackdrop.setAttribute('aria-hidden', 'false');
    dom.settingsDrawer.setAttribute('aria-hidden', 'false');
    dom.settingsTriggerBtn.setAttribute('aria-expanded', 'true');
    updateTelemetry();
  }

  function closeDrawer() {
    state.drawerOpen = false;
    dom.drawerBackdrop.classList.remove('open');
    dom.settingsDrawer.classList.remove('open');
    dom.drawerBackdrop.setAttribute('aria-hidden', 'true');
    dom.settingsDrawer.setAttribute('aria-hidden', 'true');
    dom.settingsTriggerBtn.setAttribute('aria-expanded', 'false');
  }

  function toggleDrawer() {
    if (state.bossActive) return;
    if (state.drawerOpen) {
      closeDrawer();
    } else {
      openDrawer();
    }
  }

  function setBossStyle(styleKey) {
    state.bossStyle = styleKey;
    dom.bossStyle503.classList.toggle('active', styleKey === 'maintenance');
    dom.bossStyleMemo.classList.toggle('active', styleKey === 'memo');
    dom.bossScreenMaint.hidden = styleKey !== 'maintenance';
    dom.bossScreenMemo.hidden = styleKey !== 'memo';
  }

  function toggleBossKey() {
    if (!state.bossActive) {
      // Activate Boss Key: force auto-scroll OFF, freeze all timers, release Wake Lock & disguise tab
      state.bossActive = true;
      enterFrozen();
      closeDrawer();

      // Refresh realistic maintenance metadata
      dom.bossReqId.textContent = `req_${randHex(12)}`;
      dom.bossTimestamp.textContent = new Date().toISOString();
      dom.bossRetryMsg.textContent = '';
      dom.bossMemoDate.textContent = new Date().toISOString().slice(0, 10).replace(/-/g, '/');

      setBossStyle(state.bossStyle);
      dom.bossOverlay.classList.add('active');
      dom.bossOverlay.setAttribute('aria-hidden', 'false');
      document.title =
        state.bossStyle === 'maintenance'
          ? '503 Service Temporarily Unavailable'
          : '未命名會議備忘錄';
    } else {
      // Deactivate Boss Key: stay safely frozen until user explicitly re-enables auto-scroll
      state.bossActive = false;
      dom.bossOverlay.classList.remove('active');
      dom.bossOverlay.setAttribute('aria-hidden', 'true');
      applyModeChrome(state.mode);
      enterFrozen();
    }
  }

  // --------------------------------------------------------------------------
  // Event Listeners
  // --------------------------------------------------------------------------
  function bindEvents() {
    // 1. Top-left settings trigger & Drawer controls
    dom.settingsTriggerBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleDrawer();
    });
    dom.drawerCloseBtn.addEventListener('click', closeDrawer);
    dom.drawerBackdrop.addEventListener('click', closeDrawer);

    // Master Auto-Scroll Toggle (bidirectionally synced with Space key)
    dom.autoScrollToggle.addEventListener('change', () => {
      if (state.bossActive) {
        dom.autoScrollToggle.checked = false;
        return;
      }
      if (dom.autoScrollToggle.checked) {
        enterReading();
      } else {
        enterFrozen();
      }
    });

    dom.speedSlider.addEventListener('input', () => {
      state.speed = parseFloat(dom.speedSlider.value) || 1.0;
      dom.speedReadout.textContent = `${state.speed.toFixed(1)}x`;
    });

    dom.triggerBossBtn.addEventListener('click', toggleBossKey);

    // Theme switching cards
    dom.themeGrid.addEventListener('click', (e) => {
      const btn = e.target.closest('.theme-card');
      if (!btn) return;
      switchMode(btn.dataset.mode);
    });

    // Custom text controls
    dom.applyCustomBtn.addEventListener('click', () => {
      const text = dom.customTextInput.value;
      if (loadCustomText(text, '貼上文本')) {
        closeDrawer();
      }
    });

    dom.customFileInput.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (file) handleFileImport(file);
    });

    dom.clearCustomBtn.addEventListener('click', clearCustomText);

    dom.persistCustomToggle.addEventListener('change', () => {
      state.persistCustom = dom.persistCustomToggle.checked;
      if (state.persistCustom) {
        saveCustomToStorage();
        dom.customFeedback.textContent = '已啟用本機暫存。';
      } else {
        clearCustomStorage();
        dom.customFeedback.textContent = '已關閉並清除本機暫存。';
      }
    });

    dom.highlightToggle.addEventListener('change', () => {
      state.autoHighlight = dom.highlightToggle.checked;
    });

    dom.bossStyle503.addEventListener('click', () => setBossStyle('maintenance'));
    dom.bossStyleMemo.addEventListener('click', () => setBossStyle('memo'));

    dom.bossFakeRetry.addEventListener('click', () => {
      dom.bossRetryMsg.textContent = '節點仍在同步中，請稍後再試...';
      dom.bossTimestamp.textContent = new Date().toISOString();
    });

    // 2. Manual scroll intervention (never fight user wheel or touch!)
    const isInsideOverlay = (target) =>
      Boolean(
        target &&
          (dom.settingsDrawer.contains(target) || dom.bossOverlay.contains(target))
      );

    window.addEventListener(
      'wheel',
      (e) => {
        if (isInsideOverlay(e.target)) return;
        triggerManualOverride();
      },
      { passive: true }
    );

    window.addEventListener(
      'touchstart',
      (e) => {
        if (isInsideOverlay(e.target)) return;
        triggerManualOverride();
      },
      { passive: true }
    );

    window.addEventListener(
      'touchmove',
      (e) => {
        if (isInsideOverlay(e.target)) return;
        triggerManualOverride();
      },
      { passive: true }
    );

    // Sync TOC & ensure content runway during manual scrolling (both MANUAL_OVERRIDE and FROZEN)
    window.addEventListener(
      'scroll',
      () => {
        if (state.bossActive) return;
        scheduleTocUpdate();
        if (
          state.engineState === STATES.MANUAL_OVERRIDE ||
          state.engineState === STATES.FROZEN
        ) {
          ensureEnoughContent();
        }
      },
      { passive: true }
    );

    // Retry Wake Lock on user interaction only when auto-scroll is active
    const retryWakeLockOnGesture = () => {
      if (!state.wakeLockSentinel && !state.bossActive && state.engineState !== STATES.FROZEN) {
        requestWakeLock();
      }
    };
    window.addEventListener('pointerdown', retryWakeLockOnGesture, { passive: true });

    // 3. Keyboard Shortcuts
    window.addEventListener('keydown', (e) => {
      // Allow Esc to always toggle Boss Key instantly (even when drawer or memo pad is open)
      if (e.key === 'Escape') {
        e.preventDefault();
        toggleBossKey();
        return;
      }

      // Never hijack typing inside inputs, textareas, or memo pad
      if (isEditableTarget(document.activeElement)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const key = e.key;

      if (key === 'b' || key === 'B') {
        e.preventDefault();
        toggleBossKey();
        return;
      }

      if (state.bossActive) return;

      if (key === ' ' || e.code === 'Space') {
        e.preventDefault();
        toggleFreeze();
        return;
      }

      if (key === 's' || key === 'S') {
        e.preventDefault();
        toggleDrawer();
        return;
      }

      if (key === '1') {
        e.preventDefault();
        switchMode('architecture');
        return;
      }
      if (key === '2') {
        e.preventDefault();
        switchMode('bi');
        return;
      }
      if (key === '3') {
        e.preventDefault();
        switchMode('logs');
        return;
      }
      if (key === '4') {
        e.preventDefault();
        switchMode('custom');
        return;
      }

      if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'].includes(key)) {
        triggerManualOverride();
      }
    });

    // 4. Full-Window Drag & Drop (.txt / .md)
    let dragDepth = 0;

    window.addEventListener('dragenter', (e) => {
      if (!e.dataTransfer || !Array.from(e.dataTransfer.types || []).includes('Files')) return;
      e.preventDefault();
      dragDepth += 1;
      dom.dropOverlay.classList.add('active');
      dom.dropOverlay.setAttribute('aria-hidden', 'false');
    });

    window.addEventListener('dragover', (e) => {
      if (!e.dataTransfer || !Array.from(e.dataTransfer.types || []).includes('Files')) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    });

    window.addEventListener('dragleave', (e) => {
      if (dragDepth <= 0) return;
      e.preventDefault();
      dragDepth -= 1;
      if (dragDepth === 0) {
        dom.dropOverlay.classList.remove('active');
        dom.dropOverlay.setAttribute('aria-hidden', 'true');
      }
    });

    window.addEventListener('drop', (e) => {
      e.preventDefault();
      dragDepth = 0;
      dom.dropOverlay.classList.remove('active');
      dom.dropOverlay.setAttribute('aria-hidden', 'true');

      const files = e.dataTransfer && e.dataTransfer.files;
      if (files && files.length > 0) {
        handleFileImport(files[0]);
      }
    });
  }

  // --------------------------------------------------------------------------
  // PWA Service Worker Registration
  // --------------------------------------------------------------------------
  function registerServiceWorker() {
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch(() => {
          // Non-fatal in restricted/file:// environments
        });
      });
    }
  }

  // --------------------------------------------------------------------------
  // Bootstrap (Starts in FROZEN state by default per specification)
  // --------------------------------------------------------------------------
  function init() {
    renderDeveloperInfo();
    restoreCustomFromStorage();
    applyModeChrome('architecture');
    resetDocumentStream();
    bindEvents();
    registerServiceWorker();
    enterFrozen();
  }

  init();
})();
