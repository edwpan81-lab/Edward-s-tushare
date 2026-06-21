/* =========================================================
 * 股票数据 Web UI - 前端逻辑
 * ========================================================= */

const API = {
  get(url, params) {
    const qs = new URLSearchParams();
    Object.entries(params || {}).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') qs.append(k, v);
    });
    const full = qs.toString() ? url + '?' + qs.toString() : url;
    return fetch(full).then(r => r.json());
  },
  post(url, data) {
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data || {})
    }).then(r => r.json());
  }
};

/* --------- Tabs ---------- */
document.querySelectorAll('.tab').forEach(btn => {
  btn.addEventListener('click', () => {
    const tab = btn.dataset.tab;
    document.querySelectorAll('.tab').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
    document.getElementById('tab-' + tab).classList.add('active');
  });
});

/* --------- Utilities ---------- */
function setStatus(sel, text, type) {
  const el = document.querySelector(sel);
  if (!el) return;
  el.className = 'status' + (type ? ' ' + type : '');
  el.textContent = text;
}

function fmtNum(v, digits) {
  if (v === null || v === undefined || v === '' || isNaN(Number(v))) return '-';
  const n = Number(v);
  if (digits !== undefined) return n.toFixed(digits);
  return n.toString();
}

function pctClass(v) {
  const n = Number(v);
  if (isNaN(n) || n === 0) return 'flat';
  return n > 0 ? 'up' : 'down';
}

function renderTable(container, records, columns) {
  const el = typeof container === 'string' ? document.querySelector(container) : container;
  if (!records || records.length === 0) {
    el.innerHTML = '<div class="empty">暂无数据</div>';
    return;
  }
  const cols = columns && columns.length ? columns : Object.keys(records[0]);
  let html = '<table><thead><tr>';
  cols.forEach(c => html += '<th>' + c + '</th>');
  html += '</tr></thead><tbody>';
  records.forEach(row => {
    html += '<tr>';
    cols.forEach(c => {
      const v = row[c];
      let text = (v === null || v === undefined) ? '-' : String(v);
      // 数值列的颜色
      if (typeof v === 'number' || (typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v))) {
        const cls = pctClass(v);
        html += '<td class="' + cls + '">' + text + '</td>';
      } else {
        html += '<td>' + text + '</td>';
      }
    });
    html += '</tr>';
  });
  html += '</tbody></table>';
  el.innerHTML = html;
}

function filterRecords(records, keyword, fields) {
  if (!keyword) return records;
  const kw = keyword.trim().toLowerCase();
  if (!kw) return records;
  return records.filter(r => fields.some(f => String(r[f] || '').toLowerCase().includes(kw)));
}

/* --------- Token ---------- */
document.getElementById('tokenBtn').addEventListener('click', async () => {
  const token = document.getElementById('tokenInput').value.trim();
  setStatus('#tokenStatus', '设置中...', 'loading');
  try {
    const r = await API.post('/api/pro/token', { token });
    if (r.ok) setStatus('#tokenStatus', '✓ Token 已设置', 'ok');
    else setStatus('#tokenStatus', '✗ ' + r.msg, 'err');
  } catch (e) {
    setStatus('#tokenStatus', '✗ ' + e.message, 'err');
  }
});

/* =========================================================
 * K线图
 * ========================================================= */
(function () {
  // 初始化日期默认值
  const today = new Date();
  const fmt = d => d.toISOString().slice(0, 10);
  const start = new Date(today.getFullYear() - 1, today.getMonth(), today.getDate());
  document.getElementById('klineStart').value = fmt(start);
  document.getElementById('klineEnd').value = fmt(today);

  let chart = null;
  function initChart() {
    if (!chart) chart = echarts.init(document.getElementById('klineChart'));
    return chart;
  }

  window.addEventListener('resize', () => chart && chart.resize());

  async function query() {
    const code = document.getElementById('klineCode').value.trim();
    const start = document.getElementById('klineStart').value;
    const end = document.getElementById('klineEnd').value;
    const ktype = document.getElementById('klineKtype').value;
    const autype = document.getElementById('klineAutype').value;

    if (!code) {
      alert('请输入股票代码');
      return;
    }
    setStatus('#klineStatus', '加载中...', 'loading');

    try {
      const r = await API.get('/api/kline', { code, start, end, ktype, autype });
      if (!r.ok) {
        setStatus('#klineStatus', '✗ ' + r.msg, 'err');
        document.getElementById('klineTable').innerHTML = '';
        const c = initChart();
        c.clear();
        return;
      }
      const data = r.data || [];
      if (data.length === 0) {
        setStatus('#klineStatus', '无数据返回 (接口可能需要 token 或代码格式错误)', 'err');
        document.getElementById('klineTable').innerHTML = '';
        initChart().clear();
        return;
      }

      setStatus('#klineStatus', '✓ 成功加载 ' + data.length + ' 条', 'ok');

      // 绘制 K 线
      // data 字段: date, open, close, high, low, volume, amount, code
      // 按日期升序
      data.sort((a, b) => String(a.date).localeCompare(String(b.date)));

      const dates = data.map(d => d.date);
      const kvalues = data.map(d => [
        Number(d.open), Number(d.close), Number(d.low), Number(d.high)
      ]);
      const volumes = data.map((d, i) => [i, Number(d.volume), Number(d.close) >= Number(d.open) ? 1 : -1]);

      const c = initChart();
      c.setOption({
        title: { text: code + '  ' + (ktype || 'D') + '线', left: 'left', textStyle: { fontSize: 14 } },
        tooltip: { trigger: 'axis', axisPointer: { type: 'cross' } },
        legend: { data: ['K线', 'MA5', 'MA10', 'MA20', '成交量'], bottom: 0 },
        grid: [
          { left: 60, right: 20, top: 40, height: '58%' },
          { left: 60, right: 20, top: '72%', height: '18%' }
        ],
        xAxis: [
          { type: 'category', data: dates, scale: true, boundaryGap: false, axisLabel: { fontSize: 10 } },
          { type: 'category', gridIndex: 1, data: dates, scale: true, boundaryGap: false, axisLabel: { show: false } }
        ],
        yAxis: [
          { scale: true, splitLine: { show: true } },
          { gridIndex: 1, splitNumber: 2, axisLabel: { show: false } }
        ],
        dataZoom: [
          { type: 'inside', xAxisIndex: [0, 1], start: Math.max(0, 100 - 2000 / Math.max(data.length, 1)), end: 100 },
          { type: 'slider', xAxisIndex: [0, 1], bottom: 30, height: 20, start: 0, end: 100 }
        ],
        series: [
          {
            name: 'K线', type: 'candlestick', data: kvalues,
            itemStyle: {
              color: '#d0342c', color0: '#2e7d32',
              borderColor: '#d0342c', borderColor0: '#2e7d32'
            }
          },
          { name: 'MA5', type: 'line', data: calcMA(5, kvalues), smooth: true, showSymbol: false, lineStyle: { width: 1 } },
          { name: 'MA10', type: 'line', data: calcMA(10, kvalues), smooth: true, showSymbol: false, lineStyle: { width: 1 } },
          { name: 'MA20', type: 'line', data: calcMA(20, kvalues), smooth: true, showSymbol: false, lineStyle: { width: 1 } },
          {
            name: '成交量', type: 'bar', xAxisIndex: 1, yAxisIndex: 1,
            data: volumes.map(v => ({
              value: v[1],
              itemStyle: { color: v[2] >= 0 ? '#d0342c' : '#2e7d32' }
            }))
          }
        ]
      });

      // 表格 - 按日期降序显示最近 100 条
      const show = [...data].reverse().slice(0, 100);
      renderTable('#klineTable', show.map(d => ({
        日期: d.date, 开盘: fmtNum(d.open, 2), 收盘: fmtNum(d.close, 2),
        最高: fmtNum(d.high, 2), 最低: fmtNum(d.low, 2),
        成交量: fmtNum(d.volume, 0), 成交额: fmtNum(d.amount, 0)
      })));
    } catch (e) {
      setStatus('#klineStatus', '✗ ' + e.message, 'err');
    }
  }

  function calcMA(n, values) {
    const out = [];
    for (let i = 0; i < values.length; i++) {
      if (i < n - 1) { out.push('-'); continue; }
      let sum = 0;
      for (let j = 0; j < n; j++) sum += values[i - j][1]; // close 是第 2 个元素
      out.push(Number((sum / n).toFixed(3)));
    }
    return out;
  }

  document.getElementById('klineBtn').addEventListener('click', query);
  // 默认加载一次
  setTimeout(query, 200);
})();


/* =========================================================
 * 实时行情
 * ========================================================= */
(function () {
  let timer = null;

  async function query() {
    const codes = document.getElementById('rtCodes').value.trim();
    if (!codes) return;
    const list = codes.split(/[,\s，]+/).map(s => s.trim()).filter(Boolean).join(',');
    setStatus('#rtStatus', '加载中...', 'loading');
    try {
      const r = await API.get('/api/realtime_quotes', { code: list });
      if (!r.ok) { setStatus('#rtStatus', '✗ ' + r.msg, 'err'); return; }
      const data = r.data || [];
      setStatus('#rtStatus', '✓ ' + data.length + ' 只, ' + new Date().toLocaleTimeString(), 'ok');
      renderTable('#rtTable', data.map(d => ({
        名称: d.name, 代码: d.code, 现价: fmtNum(d.price, 2),
        开盘: fmtNum(d.open, 2), 昨收: fmtNum(d.pre_close, 2),
        最高: fmtNum(d.high, 2), 最低: fmtNum(d.low, 2),
        成交量: fmtNum(d.volume, 0), 成交额: fmtNum(d.amount, 0),
        买一价: fmtNum(d.b1_p, 2), 买一量: fmtNum(d.b1_v, 0),
        卖一价: fmtNum(d.a1_p, 2), 卖一量: fmtNum(d.a1_v, 0),
        时间: (d.date || '') + ' ' + (d.time || '')
      })));
    } catch (e) {
      setStatus('#rtStatus', '✗ ' + e.message, 'err');
    }
  }

  document.getElementById('rtBtn').addEventListener('click', query);
  document.getElementById('rtRefreshBtn').addEventListener('click', function () {
    if (timer) {
      clearInterval(timer); timer = null;
      this.textContent = '🔄 自动刷新 3 秒';
      return;
    }
    this.textContent = '⏹ 停止刷新';
    query();
    timer = setInterval(query, 3000);
  });

  setTimeout(query, 400);
})();


/* =========================================================
 * 大盘指数
 * ========================================================= */
(function () {
  async function query() {
    setStatus('#idxStatus', '加载中...', 'loading');
    try {
      const r = await API.get('/api/index');
      if (!r.ok) { setStatus('#idxStatus', '✗ ' + r.msg, 'err'); return; }
      const data = r.data || [];
      setStatus('#idxStatus', '✓ 已加载 ' + data.length + ' 条指数', 'ok');

      const cards = document.getElementById('idxCards');
      cards.innerHTML = data.slice(0, 8).map(d => `
        <div class="card">
          <div class="name">${d.name || '-'}</div>
          <div class="code">${d.code || '-'}</div>
          <div class="price ${pctClass(d.change)}">${fmtNum(d.close, 2)}</div>
          <div class="change ${pctClass(d.change)}">
            ${Number(d.change) >= 0 ? '+' : ''}${fmtNum(d.change, 2)}
            (${Number(d.change) >= 0 ? '+' : ''}${fmtNum((Number(d.change) / (Number(d.close) - Number(d.change)) * 100), 2)}%)
          </div>
        </div>
      `).join('');

      renderTable('#idxTable', data.map(d => ({
        代码: d.code, 名称: d.name, 开盘: fmtNum(d.open, 2),
        昨收: fmtNum(d.preclose, 2), 收盘: fmtNum(d.close, 2),
        最高: fmtNum(d.high, 2), 最低: fmtNum(d.low, 2),
        涨跌: fmtNum(d.change, 2), 成交量: fmtNum(d.volume, 0),
        成交额: fmtNum(d.amount, 2)
      })));
    } catch (e) {
      setStatus('#idxStatus', '✗ ' + e.message, 'err');
    }
  }
  document.getElementById('idxBtn').addEventListener('click', query);
  setTimeout(query, 300);
})();


/* =========================================================
 * 今日行情一览
 * ========================================================= */
(function () {
  let cache = [];

  async function query() {
    setStatus('#todayStatus', '加载中（可能较慢）...', 'loading');
    try {
      const r = await API.get('/api/today_all');
      if (!r.ok) { setStatus('#todayStatus', '✗ ' + r.msg, 'err'); return; }
      cache = r.data || [];
      setStatus('#todayStatus', '✓ 已加载 ' + cache.length + ' 只', 'ok');
      render();
    } catch (e) {
      setStatus('#todayStatus', '✗ ' + e.message, 'err');
    }
  }

  function render() {
    const kw = document.getElementById('todayFilter').value.trim();
    const list = filterRecords(cache, kw, ['code', 'name']);
    const shown = list.slice(0, 500);
    renderTable('#todayTable', shown.map(d => ({
      代码: d.code, 名称: d.name, 现价: fmtNum(d.price, 2),
      涨跌幅: fmtNum(d.changepercent, 2) + '%',
      涨跌额: fmtNum(d.change, 2), 今开: fmtNum(d.open, 2),
      最高: fmtNum(d.high, 2), 最低: fmtNum(d.low, 2),
      昨收: fmtNum(d.pre_close, 2), 振幅: fmtNum(d.amplitude, 2) + '%',
      成交量: fmtNum(d.volume, 0), 成交额: fmtNum(d.amount, 0),
      市盈率: fmtNum(d.pe, 2), 市净率: fmtNum(d.pb, 2),
      总市值: fmtNum(d.mktcap, 0), 流通市值: fmtNum(d.nmc, 0)
    })));
  }

  document.getElementById('todayBtn').addEventListener('click', query);
  document.getElementById('todayFilter').addEventListener('input', render);
})();


/* =========================================================
 * 股票列表
 * ========================================================= */
(function () {
  let cache = [];
  async function query() {
    setStatus('#slStatus', '加载中...', 'loading');
    try {
      const r = await API.get('/api/stock_basics');
      if (!r.ok) { setStatus('#slStatus', '✗ ' + r.msg, 'err'); return; }
      cache = r.data || [];
      setStatus('#slStatus', '✓ 已加载 ' + cache.length + ' 只', 'ok');
      render();
    } catch (e) {
      setStatus('#slStatus', '✗ ' + e.message, 'err');
    }
  }
  function render() {
    const kw = document.getElementById('slFilter').value.trim();
    const list = filterRecords(cache, kw, ['code', 'name', 'industry', 'area']);
    const shown = list.slice(0, 500);
    renderTable('#slTable', shown.map(d => ({
      代码: d.code, 名称: d.name, 行业: d.industry, 地区: d.area,
      市盈率: fmtNum(d.pe, 2), 市净率: fmtNum(d.pb, 2),
      流通股本: fmtNum(d.outstanding, 2), 总股本: fmtNum(d.totals, 2),
      总资产: fmtNum(d.assets, 2), 上市日期: d.timeToMarket
    })));
  }
  document.getElementById('slBtn').addEventListener('click', query);
  document.getElementById('slFilter').addEventListener('input', render);
})();


/* =========================================================
 * 行业 / 概念分类
 * ========================================================= */
(function () {
  let cache = [];
  async function query(kind) {
    setStatus('#cStatus', '加载中...', 'loading');
    const url = kind === 'industry' ? '/api/industry_classified' : '/api/concept_classified';
    try {
      const r = await API.get(url);
      if (!r.ok) { setStatus('#cStatus', '✗ ' + r.msg, 'err'); return; }
      cache = r.data || [];
      setStatus('#cStatus', '✓ ' + (kind === 'industry' ? '行业' : '概念') + ' ' + cache.length + ' 条', 'ok');
      render();
    } catch (e) {
      setStatus('#cStatus', '✗ ' + e.message, 'err');
    }
  }
  function render() {
    const kw = document.getElementById('cFilter').value.trim();
    const list = filterRecords(cache, kw, ['c_name', 'code', 'name']);
    renderTable('#cTable', list.map(d => ({ 分类: d.c_name, 代码: d.code, 名称: d.name })), ['分类', '代码', '名称']);
  }
  document.getElementById('cBtnInd').addEventListener('click', () => query('industry'));
  document.getElementById('cBtnCon').addEventListener('click', () => query('concept'));
  document.getElementById('cFilter').addEventListener('input', render);
})();


/* =========================================================
 * 财经新闻
 * ========================================================= */
(function () {
  async function query() {
    setStatus('#newsStatus', '加载中...', 'loading');
    try {
      const r = await API.get('/api/news');
      if (!r.ok) { setStatus('#newsStatus', '✗ ' + r.msg, 'err'); return; }
      const data = r.data || [];
      setStatus('#newsStatus', '✓ 已加载 ' + data.length + ' 条', 'ok');
      document.getElementById('newsList').innerHTML = data.map(d => `
        <div class="news-item">
          <div class="news-title">${d.title || ''}</div>
          <div class="news-meta">${d.time || ''} · ${d.classify || ''} · 来源: ${d.src || '-'}</div>
        </div>
      `).join('') || '<div class="empty">暂无新闻</div>';
    } catch (e) {
      setStatus('#newsStatus', '✗ ' + e.message, 'err');
    }
  }
  document.getElementById('newsBtn').addEventListener('click', query);
})();
