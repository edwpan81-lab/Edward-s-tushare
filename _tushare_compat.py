# -*- coding:utf-8 -*-
"""tushare 运行时兼容性补丁
- 使老版本 tushare 在新版 Python/pandas 下也能导入并工作。
"""
import sys
import types
import importlib

# 1) 模拟缺失的可选依赖模块（不要 mock pandas 相关，会与 pandas 内部冲突
_PYTDX_SUBMODS = ['pytdx', 'pytdx.hq', 'pytdx.exhq', 'pytdx.params',
                  'pytdx.util', 'pytdx.config']

for modname in _PYTDX_SUBMODS:
    if modname not in sys.modules:
        m = types.ModuleType(modname)
        m.TdxHq_API = type('TdxHq_API', (), {})
        m.TdxExHq_API = type('TdxExHq_API', (), {})
        m.__getattr__ = lambda name: None
        sys.modules.setdefault(modname, m)


# 2) 修复 pandas.util.testing 被移除的问题 - 已直接在 tushare/stock/classifying.py 修复
# 这里不再做模块级 mock，以免与 pandas 内部冲突

# 3) pandas 旧版本的 StringIO - 在 tushare 某些文件里仍会使用 pandas.compat.StringIO
try:
    import pandas as _pd
    # 确保 pandas.compat.StringIO 存在
    if not hasattr(_pd.compat, 'StringIO'):
        from io import StringIO as _SIO
        _pd.compat.StringIO = _SIO
except Exception:
    pass

# 4) 恢复 DataFrame.append - pandas 2.0+ 已移除
try:
    import pandas as _pd
    if not hasattr(_pd.DataFrame, 'append'):
        def _df_append(self, other, ignore_index=False, verify_integrity=False, sort=None):
            import pandas as _pd2
            if isinstance(other, (list, tuple)):
                _frames = [self] + list(other)
            else:
                _frames = [self, other]
            _frames = [f for f in _frames if f is not None]
            if len(_frames) == 1:
                return _frames[0].copy()
            # pandas 2.x concat 的 sort 参数只接受 bool, None 需转 False
            _sort = False if sort is None else bool(sort)
            return _pd2.concat(_frames, ignore_index=ignore_index,
                               verify_integrity=verify_integrity, sort=_sort)
        _pd.DataFrame.append = _df_append
        _pd.Series.append = lambda self, other, **kw: _pd.concat([self, other], **{k: v for k, v in kw.items() if k != 'sort'})
except Exception:
    pass
