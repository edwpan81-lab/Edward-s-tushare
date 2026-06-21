# -*- coding:utf-8 -*-
"""
股票数据 Web 交互 UI - 后端
基于 tushare 提供的接口查询相关股票数据
"""
import os
import sys
import traceback
from datetime import datetime, timedelta

from flask import Flask, jsonify, request, render_template

# 确保 tushare 包可以从 /workspace 导入
sys.path.insert(0, '/workspace')

# 先做 tushare 兼容补丁，使其能在新版 Python/pandas 下运行
try:
    import _tushare_compat  # noqa: F401
except Exception:
    pass

try:
    import tushare as ts
except Exception as _e:
    ts = None
    _TS_IMPORT_ERROR = str(_e)
else:
    _TS_IMPORT_ERROR = None


app = Flask(__name__, static_folder='static', template_folder='templates')


def _safe_call(fn, *args, **kwargs):
    """统一的异常处理包装器"""
    try:
        result = fn(*args, **kwargs)
        if result is None:
            return None, "无数据返回"
        return result, None
    except Exception as e:
        return None, "%s: %s" % (type(e).__name__, str(e))


def _df_to_json(df, limit=None):
    """将 DataFrame 转为 JSON 可序列化结构"""
    if df is None or df.empty:
        return []
    # 处理索引
    data = df.copy()
    if data.index.name is not None:
        data = data.reset_index()
    # 限制条数
    if limit and limit > 0:
        data = data.head(limit)
    # 将 NaN 替换为 null, 时间转字符串
    data = data.where(data.notna(), None)
    records = []
    for _, row in data.iterrows():
        rec = {}
        for col in data.columns:
            val = row[col]
            # numpy/pandas 类型转 python 原生类型
            try:
                if hasattr(val, 'item'):
                    val = val.item()
                elif hasattr(val, 'isoformat'):
                    val = val.isoformat()
            except Exception:
                pass
            if isinstance(val, float):
                # NaN / Inf -> None
                import math
                if math.isnan(val) or math.isinf(val):
                    val = None
            rec[str(col)] = val
        records.append(rec)
    return records


@app.route('/')
def index():
    return render_template('index.html')


@app.route('/api/health')
def health():
    return jsonify({
        'tushare_import_ok': ts is not None,
        'tushare_error': _TS_IMPORT_ERROR,
        'tushare_version': ts.__version__ if ts else None,
        'token_set': bool(ts and ts.get_token()) if ts else False,
    })


# ======================== tushare Pro 接口 ========================

@app.route('/api/pro/token', methods=['POST'])
def set_pro_token():
    """设置 tushare pro token（临时生效于当前进程）"""
    if ts is None:
        return jsonify({'ok': False, 'msg': 'tushare 未成功导入: ' + str(_TS_IMPORT_ERROR)}), 500
    data = request.get_json(silent=True) or request.form
    token = (data.get('token') or '').strip()
    if not token:
        return jsonify({'ok': False, 'msg': 'token 不能为空'}), 400
    try:
        ts.set_token(token)
        return jsonify({'ok': True, 'msg': 'token 已设置', 'token_set': bool(ts.get_token())})
    except Exception as e:
        return jsonify({'ok': False, 'msg': str(e)}), 500


@app.route('/api/pro/stock_basics')
def pro_stock_basics():
    """获取股票基础信息列表"""
    if ts is None:
        return jsonify({'ok': False, 'msg': 'tushare 未导入', 'data': []}), 500
    try:
        pro = ts.pro_api()
    except Exception as e:
        return jsonify({'ok': False, 'msg': 'pro_api 初始化失败: %s. 请先设置 token.' % str(e), 'data': []}), 400

    df, err = _safe_call(pro.stock_basics)
    if err:
        return jsonify({'ok': False, 'msg': err, 'data': []}), 500
    records = _df_to_json(df, limit=500)
    return jsonify({'ok': True, 'count': len(records), 'data': records})


@app.route('/api/pro/daily')
def pro_daily():
    """日线行情"""
    if ts is None:
        return jsonify({'ok': False, 'msg': 'tushare 未导入', 'data': []}), 500
    ts_code = (request.args.get('ts_code') or '').strip().upper()
    start_date = (request.args.get('start_date') or '').strip()
    end_date = (request.args.get('end_date') or '').strip()
    if not ts_code:
        return jsonify({'ok': False, 'msg': 'ts_code 不能为空', 'data': []}), 400

    try:
        pro = ts.pro_api()
    except Exception as e:
        return jsonify({'ok': False, 'msg': 'pro_api 初始化失败: %s' % str(e), 'data': []}), 400

    params = {'ts_code': ts_code}
    if start_date:
        params['start_date'] = start_date
    if end_date:
        params['end_date'] = end_date

    df, err = _safe_call(pro.daily, **params)
    if err:
        return jsonify({'ok': False, 'msg': err, 'data': []}), 500
    records = _df_to_json(df)
    return jsonify({'ok': True, 'count': len(records), 'ts_code': ts_code, 'data': records})


@app.route('/api/pro/daily_basic')
def pro_daily_basic():
    """每日指标（市盈率、市净率等）"""
    if ts is None:
        return jsonify({'ok': False, 'msg': 'tushare 未导入', 'data': []}), 500
    ts_code = (request.args.get('ts_code') or '').strip().upper()
    start_date = (request.args.get('start_date') or '').strip()
    end_date = (request.args.get('end_date') or '').strip()
    if not ts_code:
        return jsonify({'ok': False, 'msg': 'ts_code 不能为空', 'data': []}), 400

    try:
        pro = ts.pro_api()
    except Exception as e:
        return jsonify({'ok': False, 'msg': 'pro_api 初始化失败: %s' % str(e), 'data': []}), 400

    params = {'ts_code': ts_code}
    if start_date:
        params['start_date'] = start_date
    if end_date:
        params['end_date'] = end_date

    df, err = _safe_call(pro.daily_basic, **params)
    if err:
        return jsonify({'ok': False, 'msg': err, 'data': []}), 500
    records = _df_to_json(df)
    return jsonify({'ok': True, 'count': len(records), 'ts_code': ts_code, 'data': records})


# ======================== tushare 旧版接口（无需 token） ========================

@app.route('/api/realtime_quotes')
def realtime_quotes():
    """实时行情快照（新浪数据源）
    参数: code=600000,600036 (逗号分隔)
    """
    if ts is None:
        return jsonify({'ok': False, 'msg': 'tushare 未导入', 'data': []}), 500
    codes = (request.args.get('code') or '').strip()
    if not codes:
        return jsonify({'ok': False, 'msg': 'code 不能为空', 'data': []}), 400
    code_list = [c.strip() for c in codes.split(',') if c.strip()]

    try:
        df = ts.get_realtime_quotes(code_list)
        records = _df_to_json(df)
        return jsonify({'ok': True, 'count': len(records), 'data': records})
    except Exception as e:
        return jsonify({'ok': False, 'msg': '%s: %s' % (type(e).__name__, str(e)), 'data': []}), 500


@app.route('/api/index')
def get_index():
    """大盘指数行情（新浪数据源）"""
    if ts is None:
        return jsonify({'ok': False, 'msg': 'tushare 未导入', 'data': []}), 500
    try:
        df = ts.get_index()
        records = _df_to_json(df)
        return jsonify({'ok': True, 'count': len(records), 'data': records})
    except Exception as e:
        return jsonify({'ok': False, 'msg': '%s: %s' % (type(e).__name__, str(e)), 'data': []}), 500


@app.route('/api/kline')
def kline():
    """历史 K 线数据（新浪/腾讯 数据源，无需 token）
    参数: code=600000, start=2024-01-01, end=2025-01-01, ktype=D, autype=qfq
    """
    if ts is None:
        return jsonify({'ok': False, 'msg': 'tushare 未导入', 'data': []}), 500

    code = (request.args.get('code') or '').strip()
    start = (request.args.get('start') or '').strip()
    end = (request.args.get('end') or '').strip()
    ktype = (request.args.get('ktype') or 'D').strip().upper()
    autype = (request.args.get('autype') or 'qfq').strip()

    if not code:
        return jsonify({'ok': False, 'msg': 'code 不能为空', 'data': []}), 400

    if ktype not in ('D', 'W', 'M', '5', '15', '30', '60'):
        ktype = 'D'
    if autype not in ('qfq', 'hfq', ''):
        autype = 'qfq'

    try:
        df = ts.get_k_data(code=code, start=start or None, end=end or None,
                           ktype=ktype, autype=autype or None)
        records = _df_to_json(df)
        return jsonify({
            'ok': True,
            'count': len(records),
            'code': code,
            'ktype': ktype,
            'autype': autype,
            'data': records
        })
    except Exception as e:
        return jsonify({'ok': False, 'msg': '%s: %s' % (type(e).__name__, str(e)), 'data': []}), 500


@app.route('/api/stock_basics')
def stock_basics():
    """获取股票列表（旧版接口）"""
    if ts is None:
        return jsonify({'ok': False, 'msg': 'tushare 未导入', 'data': []}), 500
    try:
        df = ts.get_stock_basics()
        records = _df_to_json(df, limit=1000)
        return jsonify({'ok': True, 'count': len(records), 'data': records})
    except Exception as e:
        return jsonify({'ok': False, 'msg': '%s: %s' % (type(e).__name__, str(e)), 'data': []}), 500


@app.route('/api/industry_classified')
def industry_classified():
    """行业分类"""
    if ts is None:
        return jsonify({'ok': False, 'msg': 'tushare 未导入', 'data': []}), 500
    try:
        df = ts.get_industry_classified()
        records = _df_to_json(df)
        return jsonify({'ok': True, 'count': len(records), 'data': records})
    except Exception as e:
        return jsonify({'ok': False, 'msg': '%s: %s' % (type(e).__name__, str(e)), 'data': []}), 500


@app.route('/api/concept_classified')
def concept_classified():
    """概念分类"""
    if ts is None:
        return jsonify({'ok': False, 'msg': 'tushare 未导入', 'data': []}), 500
    try:
        df = ts.get_concept_classified()
        records = _df_to_json(df)
        return jsonify({'ok': True, 'count': len(records), 'data': records})
    except Exception as e:
        return jsonify({'ok': False, 'msg': '%s: %s' % (type(e).__name__, str(e)), 'data': []}), 500


@app.route('/api/today_all')
def today_all():
    """一次性获取最近交易日所有股票交易数据"""
    if ts is None:
        return jsonify({'ok': False, 'msg': 'tushare 未导入', 'data': []}), 500
    try:
        df = ts.get_today_all()
        records = _df_to_json(df, limit=2000)
        return jsonify({'ok': True, 'count': len(records), 'data': records})
    except Exception as e:
        return jsonify({'ok': False, 'msg': '%s: %s' % (type(e).__name__, str(e)), 'data': []}), 500


@app.route('/api/news')
def latest_news():
    """获取最新财经新闻"""
    if ts is None:
        return jsonify({'ok': False, 'msg': 'tushare 未导入', 'data': []}), 500
    try:
        df = ts.get_latest_news()
        records = _df_to_json(df)
        return jsonify({'ok': True, 'count': len(records), 'data': records})
    except Exception as e:
        return jsonify({'ok': False, 'msg': '%s: %s' % (type(e).__name__, str(e)), 'data': []}), 500


@app.errorhandler(500)
def internal_error(e):
    return jsonify({'ok': False, 'msg': '服务器内部错误: %s' % str(e)}), 500


if __name__ == '__main__':
    host = os.environ.get('HOST', '0.0.0.0')
    port = int(os.environ.get('PORT', '5000'))
    debug = os.environ.get('DEBUG', '1') in ('1', 'true', 'True')
    print("=" * 60)
    print("  股票数据 Web UI - 基于 tushare")
    print("  tushare 导入: %s" % ('OK' if ts else '失败: ' + str(_TS_IMPORT_ERROR)))
    if ts:
        print("  tushare 版本: %s" % ts.__version__)
    print("  服务地址: http://%s:%d" % (host, port))
    print("  Pro token 设置: 请在页面中输入, 或使用环境变量 TUSHARE_TOKEN")
    print("=" * 60)
    # 若通过环境变量传入 token, 则自动设置
    env_token = os.environ.get('TUSHARE_TOKEN', '').strip()
    if ts and env_token:
        try:
            ts.set_token(env_token)
            print("  [OK] 已从环境变量 TUSHARE_TOKEN 设置 token")
        except Exception as e:
            print("  [WARN] 环境变量 token 设置失败: %s" % e)
    app.run(host=host, port=port, debug=debug)
